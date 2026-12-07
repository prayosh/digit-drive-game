import React, {useEffect, useState} from 'react';

export interface TouchState {
  usingTouch: boolean;
}

export type LaneGesture =
  | {kind: 'step'; dir: -1 | 1; at: number}
  | {kind: 'lane'; logicalX: number; at: number};

// Primary pointer only: never add maxTouchPoints, 'ontouchstart', or width checks.
const isCoarsePointer = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(pointer: coarse)').matches ?? false);

export const createTouchState = (
  usingTouch = isCoarsePointer(),
): TouchState => ({
  usingTouch,
});

/**
 * Tracks active input mode (touch/pen vs mouse/keyboard) without ever shifting
 * modal layouts during clicks or taps.
 */
export function useTouchMode(
  touch: React.MutableRefObject<TouchState>,
): boolean {
  const [showTouchControls, setShowTouchControls] = useState(isCoarsePointer);

  useEffect(() => {
    touch.current.usingTouch = isCoarsePointer();
    let deferredTouch: boolean | null = null;
    let flushTimer = 0;

    const clearDeferred = () => {
      deferredTouch = null;
      if (flushTimer) {
        window.clearTimeout(flushTimer);
        flushTimer = 0;
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
      touch.current.usingTouch = isTouch;
      const inModal = (e.target as Element | null)?.closest?.(
        '[data-playground-modal="true"], [data-overlay-container], dialog, [role="dialog"]',
      );
      if (inModal) {
        if (flushTimer) {
          window.clearTimeout(flushTimer);
          flushTimer = 0;
        }
        deferredTouch = isTouch;
        return;
      }
      clearDeferred();
      setShowTouchControls(isTouch);
    };

    const flushNow = () => {
      if (deferredTouch === null) return;
      const next = deferredTouch;
      clearDeferred();
      setShowTouchControls(next);
    };

    const scheduleFallbackFlush = () => {
      if (deferredTouch === null) return;
      if (flushTimer) window.clearTimeout(flushTimer);
      flushTimer = window.setTimeout(flushNow, 120);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (
        e.isComposing ||
        e.keyCode === 229 ||
        el?.isContentEditable ||
        el?.closest?.('input, textarea, select')
      ) {
        return;
      }
      if (
        e.key === 'Unidentified' ||
        e.key.startsWith('AudioVolume') ||
        e.key.startsWith('Media')
      ) {
        return;
      }
      clearDeferred();
      touch.current.usingTouch = false;
      setShowTouchControls(false);
    };

    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('click', flushNow, false);
    window.addEventListener('pointerup', scheduleFallbackFlush, true);
    window.addEventListener('pointercancel', scheduleFallbackFlush, true);
    window.addEventListener('blur', flushNow);
    window.addEventListener('keydown', onKeyDown, true);

    return () => {
      clearDeferred();
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('click', flushNow, false);
      window.removeEventListener('pointerup', scheduleFallbackFlush, true);
      window.removeEventListener('pointercancel', scheduleFallbackFlush, true);
      window.removeEventListener('blur', flushNow);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [touch]);

  return showTouchControls;
}

/**
 * Resets transient touch gesture buffers on state transitions, pause, or tab hide.
 */
export function useTouchReset(
  gestureRef: React.MutableRefObject<LaneGesture | null>,
  resetKey?: unknown,
  showTouchControls?: boolean,
  isGameMenuOpen?: boolean,
) {
  useEffect(() => {
    gestureRef.current = null;
  }, [gestureRef, resetKey, isGameMenuOpen]);

  useEffect(() => {
    if (showTouchControls === false) {
      gestureRef.current = null;
    }
  }, [gestureRef, showTouchControls]);

  useEffect(() => {
    const clear = () => {
      gestureRef.current = null;
    };
    const onVisibility = () => {
      if (document.hidden) clear();
    };
    window.addEventListener('blur', clear);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', clear);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [gestureRef]);
}

/**
 * Direct play-surface swipe and tap lane controller (zero virtual pads/arrows).
 * - Swiping left/right anywhere fires immediately on pointermove (>= thresholdPx).
 * - Tapping on the play surface (without dragging) selects the tapped lane or steps L/R.
 * - Ignores interactions inside HUD headers, buttons, or modal overlays.
 */
export function useLaneSwipesAndTaps(
  canvasRef: React.RefObject<HTMLCanvasElement>,
  gestureRef: React.MutableRefObject<LaneGesture | null>,
  logicalWidth: number,
  thresholdPx: number,
  enabled: boolean,
) {
  useEffect(() => {
    if (!enabled) return;

    let activeId: number | null = null;
    let swiped = false;
    let x0 = 0;
    let y0 = 0;

    const isBlockedTarget = (target: EventTarget | null): boolean => {
      const el = target as Element | null;
      if (!el) return false;
      return Boolean(
        el.closest(
          'button, header, [data-playground-modal="true"], [data-overlay-container], dialog, [role="dialog"]',
        ),
      );
    };

    const isInsideCanvasBounds = (
      e: PointerEvent,
      padPx = 12,
    ): DOMRect | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      if (
        e.clientX < rect.left - padPx ||
        e.clientX > rect.right + padPx ||
        e.clientY < rect.top - padPx ||
        e.clientY > rect.bottom + padPx
      ) {
        return null;
      }
      return rect;
    };

    const onDown = (e: PointerEvent) => {
      if (isBlockedTarget(e.target)) return;
      if (!isInsideCanvasBounds(e, 12)) return;
      if (activeId !== null && !e.isPrimary) return;
      activeId = e.pointerId;
      swiped = false;
      x0 = e.clientX;
      y0 = e.clientY;
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== activeId || swiped) return;
      const dx = e.clientX - x0;
      const dy = e.clientY - y0;
      if (Math.abs(dx) >= thresholdPx && Math.abs(dx) >= Math.abs(dy) * 0.85) {
        swiped = true;
        gestureRef.current = {
          kind: 'step',
          dir: dx > 0 ? 1 : -1,
          at: performance.now(),
        };
      }
    };

    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== activeId) return;
      activeId = null;
      if (swiped) return;
      if (isBlockedTarget(e.target)) return;

      const rect = isInsideCanvasBounds(e, 12);
      if (!rect) return;

      const clampedX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const logicalX = (clampedX / rect.width) * logicalWidth;
      gestureRef.current = {
        kind: 'lane',
        logicalX,
        at: performance.now(),
      };
    };

    const onCancel = (e: PointerEvent) => {
      if (e.pointerId === activeId) {
        activeId = null;
      }
    };

    window.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);

    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  }, [canvasRef, gestureRef, logicalWidth, thresholdPx, enabled]);
}
