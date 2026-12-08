// tslint:disable
/* eslint-disable */
import {
  Heart,
  HelpCircle,
  Home,
  Menu,
  Play,
  RotateCw,
  Settings,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  ASSETS_MANIFEST,
  BACKGROUND_MUSIC_URL,
  DEFAULT_SETTINGS,
  DigitSize,
  GameSettings,
  getConfig,
  LaneCount,
  OperationMode,
  SpeedPreset,
  STORAGE_KEYS,
  TermCount,
  THEME,
  VehicleId,
  VEHICLES,
} from './constants';
import {
  generateMathWave,
  getComplexitySpeedFactor,
  MathWave,
} from './mathEngine';
import {
  createTouchState,
  LaneGesture,
  useLaneSwipesAndTaps,
  useTouchMode,
  useTouchReset,
} from './TouchControls';
import BackgroundMusic from './utils/BackgroundMusic';
import {
  clamp,
  createFixedStepper,
  drawAsset,
  gameAudio,
  GameState,
  MenuOverlay,
  prepareCanvas,
  useAssets,
  useInput,
} from './utils/helper';
import {OfflineIndicator, PWAInstallButton} from './PWAComponents';
import {
  usePlayground,
  usePlaygroundGameLifecycle,
  usePlaygroundResume,
  useRpc,
} from './utils/usePlayground';

interface CustomWindow extends Window {
  canHandleBackKey?: boolean;
}

interface TreeProp {
  id: number;
  side: 'left' | 'right';
  x: number;
  y: number;
  kind: 'prop_tree_round' | 'prop_pine_tree';
  scale: number;
  rotation: number;
}

interface GateEntity {
  wave: MathWave;
  y: number;
  resolved: boolean;
  hitLane: number | null;
  wasCorrect: boolean;
  flashTimer: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  shape: 'circle' | 'rect';
  rotation: number;
  vRot: number;
}

interface SpeedLine {
  x: number;
  y: number;
  len: number;
  speed: number;
  alpha: number;
}

interface FloatingCallout {
  text: string;
  subtext?: string;
  x: number;
  y: number;
  vy: number;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

interface RunStats {
  solved: number;
  attempts: number;
  streak: number;
  longestStreak: number;
  newBest: boolean;
}

interface SimState {
  playerLane: number;
  playerX: number;
  playerYaw: number;
  scrollY: number;
  speed: number;
  lives: number;
  score: number;
  level: number;
  solved: number;
  tierBaseSolved: number;
  attempts: number;
  streak: number;
  longestStreak: number;
  waveSeq: number;
  recentCorrectLanes: number[];
  gates: GateEntity[];
  trees: TreeProp[];
  particles: Particle[];
  speedLines: SpeedLine[];
  callouts: FloatingCallout[];
  shakeTimer: number;
  screenFlashColor: string;
  screenFlashAlpha: number;
  lowLifePulse: number;
  launchTimer: number;
  launchElapsed: number;
  goBannerTimer: number;
  hintTimer: number;
  prevLeft: boolean;
  prevRight: boolean;
  hasInteractedSinceLaunch: boolean;
}

function loadSavedSettings(): GameSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.settings);
    if (!raw) return {...DEFAULT_SETTINGS};
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    const validVehicles = new Set<VehicleId>(VEHICLES.map((v) => v.id));
    return {
      operationMode:
        parsed.operationMode === 'add' ||
        parsed.operationMode === 'sub' ||
        parsed.operationMode === 'mixed'
          ? parsed.operationMode
          : DEFAULT_SETTINGS.operationMode,
      digitSize:
        parsed.digitSize === 1 ||
        parsed.digitSize === 2 ||
        parsed.digitSize === 3
          ? parsed.digitSize
          : DEFAULT_SETTINGS.digitSize,
      termCount:
        parsed.termCount === 2 ||
        parsed.termCount === 3 ||
        parsed.termCount === 4
          ? parsed.termCount
          : DEFAULT_SETTINGS.termCount,
      nonNegative:
        typeof parsed.nonNegative === 'boolean'
          ? parsed.nonNegative
          : DEFAULT_SETTINGS.nonNegative,
      laneCount:
        parsed.laneCount === 2 || parsed.laneCount === 3
          ? parsed.laneCount
          : DEFAULT_SETTINGS.laneCount,
      speedPreset:
        parsed.speedPreset === 'relaxed' ||
        parsed.speedPreset === 'normal' ||
        parsed.speedPreset === 'fast'
          ? parsed.speedPreset
          : DEFAULT_SETTINGS.speedPreset,
      vehicleId:
        parsed.vehicleId && validVehicles.has(parsed.vehicleId)
          ? parsed.vehicleId
          : DEFAULT_SETTINGS.vehicleId,
    };
  } catch {
    return {...DEFAULT_SETTINGS};
  }
}

function loadBestScore(): number {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.bestScore);
    const val = raw ? Number(raw) : 0;
    return Number.isFinite(val) && val > 0 ? Math.floor(val) : 0;
  } catch {
    return 0;
  }
}

function saveSettings(settings: GameSettings) {
  try {
    window.localStorage.setItem(
      STORAGE_KEYS.settings,
      JSON.stringify(settings),
    );
  } catch {
    // Ignore storage quota errors
  }
}

function saveBestScore(score: number) {
  try {
    window.localStorage.setItem(STORAGE_KEYS.bestScore, String(score));
  } catch {
    // Ignore storage quota errors
  }
}

function getRoadMetrics(
  canvasWidth: number,
  laneCount: LaneCount,
): {laneW: number; roadW: number; roadX: number} {
  const laneW =
    laneCount === 2
      ? (getConfig('laneWidthTwoLanes') as number)
      : (getConfig('laneWidthThreeLanes') as number);
  const roadW = laneW * laneCount;
  const roadX = (canvasWidth - roadW) / 2;
  return {laneW, roadW, roadX};
}

function getLaneCenterX(
  lane: number,
  canvasWidth: number,
  laneCount: LaneCount,
): number {
  const {laneW, roadX} = getRoadMetrics(canvasWidth, laneCount);
  return roadX + lane * laneW + laneW / 2;
}

function getPresetBaseSpeed(preset: SpeedPreset): number {
  if (preset === 'relaxed') return getConfig('relaxedBaseSpeed') as number;
  if (preset === 'fast') return getConfig('fastBaseSpeed') as number;
  return getConfig('normalBaseSpeed') as number;
}

function detectMobileLandscape(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (w <= h) return false;
  const ua =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent,
    );
  const isIpadOs =
    /Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
  const coarsePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const hasTouch =
    (navigator.maxTouchPoints ?? 0) > 0 || 'ontouchstart' in window;
  const smallTouchLandscape = hasTouch && h <= 540 && w <= 1024;
  return ua || isIpadOs || coarsePointer || smallTouchLandscape;
}

function useMobileLandscape(): boolean {
  const [isMobileLandscape, setIsMobileLandscape] = useState<boolean>(
    detectMobileLandscape,
  );

  useEffect(() => {
    const sync = () => setIsMobileLandscape(detectMobileLandscape());
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', sync);
    const mql =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(pointer: coarse)')
        : null;
    mql?.addEventListener?.('change', sync);
    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
      mql?.removeEventListener?.('change', sync);
    };
  }, []);

  return isMobileLandscape;
}

function buildInitialTrees(
  canvasWidth: number,
  canvasHeight: number,
  laneCount: LaneCount,
): TreeProp[] {
  const {roadX, roadW} = getRoadMetrics(canvasWidth, laneCount);
  const roadRight = roadX + roadW;
  const trees: TreeProp[] = [];
  const rows = Math.max(7, Math.round((canvasHeight + 220) / 118));
  const spacing = (canvasHeight + 220) / rows;
  let id = 1;

  for (let i = 0; i < rows; i++) {
    const baseY = -110 + i * spacing;
    // Left portrait verge framing outside the highway curb
    if (roadX > 28) {
      const maxLeftX = Math.max(6, roadX - 46);
      trees.push({
        id: id++,
        side: 'left',
        x: clamp(4 + Math.random() * Math.max(6, maxLeftX - 4), 4, maxLeftX),
        y: baseY + (Math.random() * 40 - 20),
        kind: Math.random() < 0.55 ? 'prop_tree_round' : 'prop_pine_tree',
        scale: 0.56 + Math.random() * 0.24,
        rotation: Math.random() * Math.PI * 2,
      });
    }
    // Right portrait verge framing outside the highway curb
    const rightAvailable = canvasWidth - roadRight;
    if (rightAvailable > 28) {
      const minRightX = Math.min(canvasWidth - 6, roadRight + 46);
      trees.push({
        id: id++,
        side: 'right',
        x: clamp(
          minRightX + Math.random() * Math.max(6, canvasWidth - 4 - minRightX),
          minRightX,
          canvasWidth - 4,
        ),
        y: baseY + spacing * 0.48 + (Math.random() * 40 - 20),
        kind: Math.random() < 0.55 ? 'prop_tree_round' : 'prop_pine_tree',
        scale: 0.56 + Math.random() * 0.24,
        rotation: Math.random() * Math.PI * 2,
      });
    }
  }
  return trees;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawFallbackVehicle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  accent: string,
) {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 14);
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#0F172A';
  ctx.stroke();

  // Windshield
  drawRoundedRect(ctx, x + w * 0.16, y + h * 0.24, w * 0.68, h * 0.22, 6);
  ctx.fillStyle = '#1E293B';
  ctx.fill();

  // Headlights
  ctx.fillStyle = '#FEF08A';
  ctx.fillRect(x + w * 0.15, y + 4, w * 0.2, 7);
  ctx.fillRect(x + w * 0.65, y + 4, w * 0.2, 7);
  ctx.restore();
}

function drawFallbackTree(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  isPine: boolean,
) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const r = Math.max(0, Math.min(w, h) * 0.44);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = isPine ? '#15803D' : '#22C55E';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#14532D';
  ctx.stroke();
  ctx.restore();
}

function formatSettingsSummary(settings: GameSettings): string {
  const opLabel =
    settings.operationMode === 'add'
      ? '+'
      : settings.operationMode === 'sub'
        ? '−'
        : '+/−';
  const paceLabel =
    settings.speedPreset === 'relaxed'
      ? 'Relaxed'
      : settings.speedPreset === 'fast'
        ? 'Fast'
        : 'Normal';
  return `${opLabel} · ${settings.digitSize}D · ${settings.termCount} Terms · ${settings.laneCount} Lanes · ${paceLabel}`;
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const canvasWrapperRef = useRef<HTMLDivElement>(null);
  const stepperRef = useRef<ReturnType<typeof createFixedStepper>>();

  // --- PLAYGROUND SDK INTEGRATION ---
  const {sdk, isReady} = usePlayground();
  const [exitChat] = useRpc<Record<string, unknown>, void>('ExitChat');

  // --- ASSETS ---
  const {assets, isReady: assetsReady} = useAssets(ASSETS_MANIFEST);

  const canvasWidth = getConfig('baseCanvasWidth') as number;
  const defaultCanvasHeight = getConfig('baseCanvasHeight') as number;
  const canvasHeightRef = useRef<number>(defaultCanvasHeight);

  // Mobile/touch landscape detection (desktop wide viewports stay immediately playable)
  const isMobileLandscape = useMobileLandscape();
  const isMobileLandscapeRef = useRef(isMobileLandscape);
  isMobileLandscapeRef.current = isMobileLandscape;

  if (!stepperRef.current) {
    const stepMs = getConfig('stepMs') as number;
    const maxSubSteps = getConfig('maxSubSteps') as number;
    stepperRef.current = createFixedStepper(stepMs, maxSubSteps);
  }

  // Load Google Fonts (Fredoka + Space Grotesk) once for distinctive flat-cartoon highway numerals
  useEffect(() => {
    const id = 'digit-drive-google-fonts';
    if (!document.getElementById(id)) {
      const link = document.createElement('link');
      link.id = id;
      link.rel = 'stylesheet';
      link.href =
        'https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Space+Grotesk:wght@600;700&display=swap';
      document.head.appendChild(link);
    }
    gameAudio.setVolume(getConfig('defaultSfxVolume') as number);
  }, []);

  // Persistent settings & personal best
  const [settings, setSettings] = useState<GameSettings>(loadSavedSettings);
  const settingsRef = useRef<GameSettings>(settings);
  settingsRef.current = settings;

  const [bestScore, setBestScore] = useState<number>(loadBestScore);
  const bestScoreRef = useRef<number>(bestScore);
  bestScoreRef.current = bestScore;

  // Overlay & Audio states
  const [isGameMenuOpen, setIsGameMenuOpen] = useState(false);
  const isGameMenuOpenRef = useRef(false);
  isGameMenuOpenRef.current = isGameMenuOpen;

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const isSettingsOpenRef = useRef(false);
  isSettingsOpenRef.current = isSettingsOpen;

  const [isHowToPlayOpen, setIsHowToPlayOpen] = useState(false);
  const isHowToPlayOpenRef = useRef(false);
  isHowToPlayOpenRef.current = isHowToPlayOpen;

  const [sfxMuted, setSfxMuted] = useState(false);
  const [isMusicMuted, setIsMusicMuted] = useState(false);

  // Single-player outcome assist toggle (OFF by default, Game Menu only)
  const [assistOn, setAssistOn] = useState(false);
  const assistOnRef = useRef(false);
  assistOnRef.current = assistOn;

  // HUD synced display state (updated only on discrete game events, never per frame)
  const [hudExpression, setHudExpression] = useState<string>('');
  const [hudStreak, setHudStreak] = useState<number>(0);
  const [launchCountdownText, setLaunchCountdownText] = useState<string | null>(
    null,
  );
  const [showSwipeHint, setShowSwipeHint] = useState<boolean>(false);
  const [runStats, setRunStats] = useState<RunStats>({
    solved: 0,
    attempts: 0,
    streak: 0,
    longestStreak: 0,
    newBest: false,
  });

  // Touch input state & swipe/tap gesture ref (no virtual pad!)
  const touchRef = useRef(createTouchState());
  const showTouchControls = useTouchMode(touchRef);
  const gestureRef = useRef<LaneGesture | null>(null);

  // Do not remove: Playground save/resume
  const {initialLevel, initialScore, persistenceEnabled, autoStartPending} =
    usePlaygroundResume({
      isReady,
      assetsReady,
      onAutoStart: () => {
        if (gameStateRef.current.status === 'START') {
          initGame();
        }
      },
    });

  const startLevel = initialLevel;
  const startScore = initialScore;

  const levelStartScoreRef = useRef(startScore);
  const prevLevelRef = useRef(startLevel);
  const runWonRef = useRef(false);

  const [gameState, setGameState] = useState<GameState>({
    status: 'START',
    score: startScore,
    level: startLevel,
    lives: getConfig('startingLives') as number,
  });

  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;

  // Must be placed AFTER gameState and isGameMenuOpen declarations
  useTouchReset(gestureRef, gameState.status, showTouchControls, isGameMenuOpen);

  useEffect(() => {
    if (gameState.level !== prevLevelRef.current) {
      prevLevelRef.current = gameState.level;
      levelStartScoreRef.current = gameStateRef.current.score;
    }
  }, [gameState.level]);

  useEffect(() => {
    if (gameState.status === 'VICTORY') {
      runWonRef.current = true;
    }
  }, [gameState.status]);

  // Win/Loss audio stingers
  useEffect(() => {
    if (gameState.status === 'GAME_OVER') {
      gameAudio.playDefeatMotif();
    }
  }, [gameState.status]);

  useEffect(() => {
    const canHandleBackKey =
      gameState.status !== 'START' ||
      isSettingsOpen ||
      isHowToPlayOpen ||
      isGameMenuOpen;
    (window as CustomWindow).canHandleBackKey = canHandleBackKey;
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'PLAYGROUND_CAN_HANDLE_BACK_KEY',
          value: canHandleBackKey,
        },
        '*',
      );
    }
  }, [gameState.status, isSettingsOpen, isHowToPlayOpen, isGameMenuOpen]);

  // Automatically pause active gameplay if a mobile/touch device rotates into landscape
  useEffect(() => {
    if (isMobileLandscape) {
      gestureRef.current = null;
      if (
        gameStateRef.current.status === 'PLAYING' &&
        !isGameMenuOpenRef.current
      ) {
        setIsGameMenuOpen(true);
      }
    }
  }, [isMobileLandscape]);

  const inputRef = useInput(canvasRef, true, {
    width: canvasWidth,
    height: defaultCanvasHeight,
  });

  useLaneSwipesAndTaps(
    canvasRef,
    gestureRef,
    canvasWidth,
    getConfig('swipeThresholdPx') as number,
    gameState.status === 'PLAYING' &&
      !isGameMenuOpen &&
      !isSettingsOpen &&
      !isHowToPlayOpen &&
      !isMobileLandscape,
  );

  // High-frequency simulation state stored in ref (zero 60 FPS React re-renders)
  const initialMenuLane = settings.laneCount === 3 ? 1 : 0;
  const simRef = useRef<SimState>({
    playerLane: initialMenuLane,
    playerX: getLaneCenterX(initialMenuLane, canvasWidth, settings.laneCount),
    playerYaw: 0,
    scrollY: 0,
    speed: getPresetBaseSpeed(settings.speedPreset),
    lives: getConfig('startingLives') as number,
    score: 0,
    level: 1,
    solved: 0,
    tierBaseSolved: 0,
    attempts: 0,
    streak: 0,
    longestStreak: 0,
    waveSeq: 1,
    recentCorrectLanes: [],
    gates: [],
    trees: buildInitialTrees(
      canvasWidth,
      defaultCanvasHeight,
      settings.laneCount,
    ),
    particles: [],
    speedLines: [],
    callouts: [],
    shakeTimer: 0,
    screenFlashColor: '#10B981',
    screenFlashAlpha: 0,
    lowLifePulse: 0,
    launchTimer: 0,
    launchElapsed: 0,
    goBannerTimer: 0,
    hintTimer: 0,
    prevLeft: false,
    prevRight: false,
    hasInteractedSinceLaunch: false,
  });

  // Dynamically match logical canvas height to the centered portrait container's aspect ratio
  useEffect(() => {
    const wrapper = canvasWrapperRef.current;
    if (!wrapper) return;

    const syncPortraitHeight = () => {
      const rect = wrapper.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nextH = clamp(
        Math.round((canvasWidth * rect.height) / rect.width),
        600,
        1280,
      );
      if (Math.abs(nextH - canvasHeightRef.current) > 1) {
        canvasHeightRef.current = nextH;
        simRef.current.trees = buildInitialTrees(
          canvasWidth,
          nextH,
          settingsRef.current.laneCount,
        );
      }
    };

    syncPortraitHeight();
    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(syncPortraitHeight)
        : null;
    observer?.observe(wrapper);
    window.addEventListener('resize', syncPortraitHeight);
    window.addEventListener('orientationchange', syncPortraitHeight);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', syncPortraitHeight);
      window.removeEventListener('orientationchange', syncPortraitHeight);
    };
  }, [canvasWidth, assetsReady]);

  const updateSetting = useCallback(
    <K extends keyof GameSettings>(key: K, value: GameSettings[K]) => {
      gameAudio.playCrispClick();
      setSettings((prev) => {
        const next = {...prev, [key]: value};
        saveSettings(next);
        // Update decorative menu road immediately when laneCount changes
        if (key === 'laneCount') {
          const newLanes = value as LaneCount;
          const midLane = newLanes === 3 ? 1 : 0;
          simRef.current.playerLane = midLane;
          simRef.current.playerX = getLaneCenterX(
            midLane,
            canvasWidth,
            newLanes,
          );
          simRef.current.trees = buildInitialTrees(
            canvasWidth,
            canvasHeightRef.current,
            newLanes,
          );
        }
        return next;
      });
    },
    [canvasWidth],
  );

  const computeCurrentRoadSpeed = useCallback(
    (
      solved: number,
      currentSettings: GameSettings,
      assistEnabled: boolean,
      logicalH: number,
    ) => {
      const base = getPresetBaseSpeed(currentSettings.speedPreset);
      const step = getConfig('speedStepPerSolved') as number;
      const cap = getConfig('maxSpeedCap') as number;
      const complexity = getComplexitySpeedFactor(currentSettings);
      const assistFactor = assistEnabled
        ? (getConfig('assistSpeedMultiplier') as number)
        : 1.0;
      // Preserve consistent mental-math sightline timing across short & tall portrait viewports
      const heightScale = clamp(logicalH / 720, 0.9, 1.32);
      const raw =
        (base + solved * step) * complexity * assistFactor * heightScale;
      return clamp(
        raw,
        85 * heightScale,
        cap * complexity * (assistEnabled ? 0.88 : 1) * heightScale,
      );
    },
    [],
  );

  const spawnNextWave = useCallback((sim: SimState, curSettings: GameSettings) => {
    const wave = generateMathWave(
      sim.waveSeq++,
      curSettings,
      sim.recentCorrectLanes,
    );
    sim.recentCorrectLanes.push(wave.correctLane);
    if (sim.recentCorrectLanes.length > 4) {
      sim.recentCorrectLanes.shift();
    }
    sim.gates.push({
      wave,
      y: getConfig('gateSpawnY') as number,
      resolved: false,
      hitLane: null,
      wasCorrect: false,
      flashTimer: 0,
    });
    setHudExpression(`${wave.expression} = ?`);
  }, []);

  // Centralized reset & run initializer
  const startRun = useCallback(
    (level: number, score: number) => {
      const curSettings = settingsRef.current;
      const startLives = getConfig('startingLives') as number;
      const midLane = curSettings.laneCount === 3 ? 1 : 0;
      const curCanvasHeight = canvasHeightRef.current;
      const startX = getLaneCenterX(midLane, canvasWidth, curSettings.laneCount);
      const initialSpeed = computeCurrentRoadSpeed(
        0,
        curSettings,
        assistOnRef.current,
        curCanvasHeight,
      );

      levelStartScoreRef.current = score;
      prevLevelRef.current = level;
      runWonRef.current = false;
      gestureRef.current = null;

      const sim = simRef.current;
      sim.playerLane = midLane;
      sim.playerX = startX;
      sim.playerYaw = 0;
      sim.scrollY = 0;
      sim.speed = initialSpeed;
      sim.lives = startLives;
      const stageInterval = getConfig('stageSolvedInterval') as number;
      sim.score = score;
      sim.level = level;
      sim.solved = 0;
      sim.tierBaseSolved = Math.max(0, level - 1) * stageInterval;
      sim.attempts = 0;
      sim.streak = 0;
      sim.longestStreak = 0;
      sim.waveSeq = 1;
      sim.recentCorrectLanes = [];
      sim.gates = [];
      sim.trees = buildInitialTrees(
        canvasWidth,
        curCanvasHeight,
        curSettings.laneCount,
      );
      sim.particles = [];
      sim.speedLines = [];
      sim.callouts = [];
      sim.shakeTimer = 0;
      sim.screenFlashAlpha = 0;
      sim.lowLifePulse = 0;
      sim.launchTimer = getConfig('launchCountdownSec') as number;
      sim.launchElapsed = 0;
      sim.goBannerTimer = 0;
      sim.hintTimer = 4.2;
      sim.prevLeft = false;
      sim.prevRight = false;
      sim.hasInteractedSinceLaunch = false;

      spawnNextWave(sim, curSettings);

      setIsGameMenuOpen(false);
      setIsSettingsOpen(false);
      setIsHowToPlayOpen(false);
      setHudStreak(0);
      setLaunchCountdownText('3');
      setShowSwipeHint(true);
      setRunStats({
        solved: 0,
        attempts: 0,
        streak: 0,
        longestStreak: 0,
        newBest: false,
      });

      setGameState((prev) => ({
        ...prev,
        status: 'PLAYING',
        level,
        score,
        lives: startLives,
      }));

      console.log('GAME_STARTED');
      gameAudio.playConfirmSelect();

      if (sdk) {
        sdk.startGame();
      }
    },
    [sdk, canvasWidth, computeCurrentRoadSpeed, spawnNextWave],
  );

  // START and TRY AGAIN
  const initGame = useCallback(() => {
    if (persistenceEnabled && !runWonRef.current) {
      startRun(gameStateRef.current.level, levelStartScoreRef.current);
    } else {
      startRun(1, 0);
    }
  }, [startRun, persistenceEnabled]);

  // PLAY AGAIN fresh from Level 1
  const resetGame = useCallback(() => {
    startRun(1, 0);
  }, [startRun]);

  // --- PLAYGROUND SDK SCORE & LIFECYCLE REPORTING ---
  usePlaygroundGameLifecycle(gameState, sdk);

  // Auto-start when ?autoplay is in the URL
  const hasAutoplayed = useRef(false);
  useEffect(() => {
    if (
      !hasAutoplayed.current &&
      assetsReady &&
      new URLSearchParams(window.location.search).has('autoplay')
    ) {
      hasAutoplayed.current = true;
      initGame();
    }
  }, [initGame, assetsReady]);

  // Global keyboard shortcuts: Escape / P (pause/menu), M (mute toggle), 1/2/3 (direct lane pick)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || isMobileLandscapeRef.current) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.isContentEditable ||
        target?.closest?.('input, textarea, select')
      ) {
        return;
      }

      if (e.key === 'Escape' || e.code === 'Escape') {
        e.preventDefault();
        if (isHowToPlayOpenRef.current) {
          setIsHowToPlayOpen(false);
          return;
        }
        if (isSettingsOpenRef.current) {
          setIsSettingsOpen(false);
          return;
        }
        const status = gameStateRef.current.status;
        if (status === 'PLAYING') {
          setIsGameMenuOpen((prev) => !prev);
        } else if (status === 'START') {
          exitChat({}).catch(() => {});
        } else if (['GAME_OVER', 'VICTORY', 'LEVEL_COMPLETE'].includes(status)) {
          setGameState((prev) => ({...prev, status: 'START'}));
        }
        return;
      }

      if (e.key === 'p' || e.key === 'P') {
        if (
          gameStateRef.current.status === 'PLAYING' &&
          !isHowToPlayOpenRef.current
        ) {
          e.preventDefault();
          setIsGameMenuOpen((prev) => !prev);
        }
        return;
      }

      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        const nextMuted = gameAudio.toggleMute();
        setSfxMuted(nextMuted);
        setIsMusicMuted(nextMuted);
        return;
      }

      // Direct number lane selection (1, 2, 3) during active gameplay
      if (
        gameStateRef.current.status === 'PLAYING' &&
        !isGameMenuOpenRef.current &&
        !isHowToPlayOpenRef.current
      ) {
        const lanes = settingsRef.current.laneCount;
        if (e.key === '1') {
          simRef.current.playerLane = 0;
          simRef.current.hasInteractedSinceLaunch = true;
          gameAudio.playHoverMicroTone();
        } else if (e.key === '2' && lanes >= 2) {
          simRef.current.playerLane = 1;
          simRef.current.hasInteractedSinceLaunch = true;
          gameAudio.playHoverMicroTone();
        } else if (e.key === '3' && lanes >= 3) {
          simRef.current.playerLane = 2;
          simRef.current.hasInteractedSinceLaunch = true;
          gameAudio.playHoverMicroTone();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [exitChat]);

  const spawnTirePuffs = (sim: SimState, x: number, y: number, dir: number) => {
    for (let i = 0; i < 6; i++) {
      sim.particles.push({
        x: x + (Math.random() * 24 - 12),
        y: y + 36 + Math.random() * 14,
        vx: -dir * (35 + Math.random() * 55) + (Math.random() * 24 - 12),
        vy: 55 + Math.random() * 65,
        size: 5 + Math.random() * 6,
        color: '#E2E8F0',
        alpha: 0.75,
        life: 0,
        maxLife: 0.28 + Math.random() * 0.14,
        shape: 'circle',
        rotation: 0,
        vRot: 0,
      });
    }
  };

  const spawnCelebrationBurst = (
    sim: SimState,
    x: number,
    y: number,
    bigMilestone: boolean,
  ) => {
    const colors = bigMilestone
      ? ['#10B981', '#FDE047', '#38BDF8', '#F59E0B', '#FFFFFF']
      : ['#10B981', '#34D399', '#FDE047', '#FFFFFF'];
    const count = bigMilestone ? 34 : 22;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() * 0.4 - 0.2);
      const speed = 110 + Math.random() * (bigMilestone ? 260 : 190);
      sim.particles.push({
        x: x + (Math.random() * 40 - 20),
        y: y + (Math.random() * 18 - 9),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 40,
        size: 5 + Math.random() * 6,
        color: colors[i % colors.length],
        alpha: 1,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.35,
        shape: i % 2 === 0 ? 'rect' : 'circle',
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 10,
      });
    }
  };

  const spawnWrongBurst = (sim: SimState, x: number, y: number) => {
    const colors = ['#EF4444', '#FCA5A5', '#F97316'];
    for (let i = 0; i < 16; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 80 + Math.random() * 170;
      sim.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 5 + Math.random() * 5,
        color: colors[i % colors.length],
        alpha: 0.95,
        life: 0,
        maxLife: 0.4 + Math.random() * 0.2,
        shape: 'rect',
        rotation: Math.random() * Math.PI,
        vRot: (Math.random() - 0.5) * 8,
      });
    }
  };

  // --- Frame Update ---
  const update = (dt: number) => {
    const sim = simRef.current;
    const curSettings = settingsRef.current;
    const status = gameStateRef.current.status;
    const currentCanvasHeight = canvasHeightRef.current;

    // Freeze everything while the mobile landscape portrait-only prompt is showing
    if (isMobileLandscapeRef.current) {
      return;
    }

    // Gentle ambient scrolling road on the Main Menu background
    if (status === 'START') {
      sim.shakeTimer = 0;
      const menuSpeed = 95;
      sim.scrollY = (sim.scrollY + menuSpeed * dt) % 10000;
      for (let i = 0; i < sim.trees.length; i++) {
        const tree = sim.trees[i];
        tree.y += menuSpeed * dt;
        if (tree.y > currentCanvasHeight + 110) {
          tree.y = -110 - Math.random() * 60;
        }
      }
      const targetX = getLaneCenterX(
        sim.playerLane,
        canvasWidth,
        curSettings.laneCount,
      );
      sim.playerX += (targetX - sim.playerX) * Math.min(1, 10 * dt);
      sim.playerYaw *= Math.exp(-10 * dt);
      return;
    }

    // Freeze simulation whenever paused, in menu, or game over
    if (
      status !== 'PLAYING' ||
      isGameMenuOpenRef.current ||
      isHowToPlayOpenRef.current ||
      isSettingsOpenRef.current
    ) {
      sim.shakeTimer = 0;
      return;
    }

    const input = inputRef.current;
    const laneCount = curSettings.laneCount;
    const {roadX, laneW} = getRoadMetrics(canvasWidth, laneCount);
    const vehicleY =
      currentCanvasHeight * (getConfig('vehicleAnchorRatio') as number);

    // 1. Process lane-switch inputs (keyboard edge-triggered + touch swipe/tap)
    const leftHeld = input.actions.left;
    const rightHeld = input.actions.right;
    let laneChangedDir = 0;

    if (leftHeld && !sim.prevLeft) {
      if (sim.playerLane > 0) {
        sim.playerLane -= 1;
        laneChangedDir = -1;
      }
      sim.hasInteractedSinceLaunch = true;
    } else if (rightHeld && !sim.prevRight) {
      if (sim.playerLane < laneCount - 1) {
        sim.playerLane += 1;
        laneChangedDir = 1;
      }
      sim.hasInteractedSinceLaunch = true;
    }
    sim.prevLeft = leftHeld;
    sim.prevRight = rightHeld;

    // Process direct play-surface swipe or tap gesture
    const gesture = gestureRef.current;
    if (gesture) {
      const ageMs = performance.now() - gesture.at;
      const bufferMs = getConfig('swipeBufferMs') as number;
      gestureRef.current = null;
      if (ageMs <= bufferMs) {
        sim.hasInteractedSinceLaunch = true;
        if (gesture.kind === 'step') {
          const nextLane = clamp(sim.playerLane + gesture.dir, 0, laneCount - 1);
          if (nextLane !== sim.playerLane) {
            laneChangedDir = gesture.dir;
            sim.playerLane = nextLane;
          }
        } else {
          // Direct lane tap on the road, or left/right step when tapping the grass verges
          const roadRight = roadX + laneW * laneCount;
          if (gesture.logicalX >= roadX && gesture.logicalX <= roadRight) {
            const tappedLane = clamp(
              Math.floor((gesture.logicalX - roadX) / laneW),
              0,
              laneCount - 1,
            );
            if (tappedLane !== sim.playerLane) {
              laneChangedDir = tappedLane > sim.playerLane ? 1 : -1;
              sim.playerLane = tappedLane;
            }
          } else {
            const dir = gesture.logicalX < sim.playerX ? -1 : 1;
            const nextLane = clamp(sim.playerLane + dir, 0, laneCount - 1);
            if (nextLane !== sim.playerLane) {
              laneChangedDir = dir;
              sim.playerLane = nextLane;
            }
          }
        }
      }
    }

    if (laneChangedDir !== 0) {
      gameAudio.playHoverMicroTone();
      spawnTirePuffs(sim, sim.playerX, vehicleY, laneChangedDir);
    }

    // Smooth spring-damped lateral lane interpolation + subtle steering yaw
    const targetX = getLaneCenterX(sim.playerLane, canvasWidth, laneCount);
    const baseLaneRate = getConfig('laneSwitchRate') as number;
    const effectiveLaneRate = touchRef.current.usingTouch
      ? baseLaneRate * (getConfig('touchLaneRateBonus') as number)
      : baseLaneRate;
    const prevX = sim.playerX;
    sim.playerX +=
      (targetX - sim.playerX) * (1 - Math.exp(-effectiveLaneRate * dt));
    const lateralVel = (sim.playerX - prevX) / Math.max(dt, 0.001);
    const maxYawRad =
      ((getConfig('maxYawDegrees') as number) * Math.PI) / 180;
    const targetYaw = clamp(lateralVel / 1450, -1, 1) * maxYawRad;
    sim.playerYaw += (targetYaw - sim.playerYaw) * (1 - Math.exp(-18 * dt));

    // Hint auto-dismiss timer
    if (sim.hintTimer > 0) {
      sim.hintTimer = Math.max(0, sim.hintTimer - dt);
      if (sim.hintTimer === 0) {
        setShowSwipeHint(false);
      }
    }

    // 2. Post-start Launch Countdown Beat (freezes oncoming gate descent until GO or early steer after 0.5s)
    if (sim.launchTimer > 0) {
      sim.launchElapsed += dt;
      sim.launchTimer = Math.max(0, sim.launchTimer - dt);

      // Gentle idle engine scroll so road feels alive
      sim.scrollY = (sim.scrollY + 55 * dt) % 10000;

      if (sim.hasInteractedSinceLaunch && sim.launchElapsed >= 0.5) {
        sim.launchTimer = 0;
      }

      if (sim.launchTimer > 0) {
        const secLeft = Math.ceil(sim.launchTimer * 2);
        const label = secLeft >= 3 ? '3' : secLeft === 2 ? '2' : '1';
        setLaunchCountdownText((prev) => (prev === label ? prev : label));
      } else {
        sim.goBannerTimer = 0.55;
        setLaunchCountdownText('GO!');
        gameAudio.playConfirmSelect();
      }
      return;
    }

    if (sim.goBannerTimer > 0) {
      sim.goBannerTimer = Math.max(0, sim.goBannerTimer - dt);
      if (sim.goBannerTimer === 0) {
        setLaunchCountdownText(null);
      }
    }

    // 3. Road speed & world scrolling
    const targetRoadSpeed = computeCurrentRoadSpeed(
      sim.solved,
      curSettings,
      assistOnRef.current,
      currentCanvasHeight,
    );
    sim.speed += (targetRoadSpeed - sim.speed) * (1 - Math.exp(-4 * dt));
    sim.scrollY = (sim.scrollY + sim.speed * dt) % 10000;

    // Roadside scenic trees scroll at road speed
    for (let i = 0; i < sim.trees.length; i++) {
      const tree = sim.trees[i];
      tree.y += sim.speed * dt;
      if (tree.y > currentCanvasHeight + 115) {
        tree.y = -115 - Math.random() * 70;
        tree.kind = Math.random() < 0.55 ? 'prop_tree_round' : 'prop_pine_tree';
        tree.scale = 0.56 + Math.random() * 0.24;
      }
    }

    // Speed lines along portrait shoulders when moving briskly or on a streak
    const speedLineChance =
      sim.speed > 210 || sim.streak >= 3 ? 0.35 : 0.12;
    if (Math.random() < speedLineChance) {
      const onLeft = Math.random() < 0.5;
      const roadRightEdge = roadX + laneW * laneCount;
      const xPos = onLeft
        ? clamp(8 + Math.random() * Math.max(8, roadX - 24), 8, Math.max(8, roadX - 16))
        : clamp(
            roadRightEdge + 16 + Math.random() * Math.max(8, canvasWidth - roadRightEdge - 24),
            Math.min(canvasWidth - 8, roadRightEdge + 16),
            canvasWidth - 8,
          );
      sim.speedLines.push({
        x: xPos,
        y: -30,
        len: 26 + Math.random() * 44,
        speed: sim.speed * 1.85 + 90,
        alpha: 0.22 + Math.random() * 0.2,
      });
    }
    for (let i = sim.speedLines.length - 1; i >= 0; i--) {
      const line = sim.speedLines[i];
      line.y += line.speed * dt;
      if (line.y > currentCanvasHeight + 60) {
        sim.speedLines.splice(i, 1);
      }
    }

    // 4. Advance Answer Gates & AABB single-resolution collision check
    const gateH = getConfig('gateHeightPx') as number;
    const carHitTop = vehicleY - 46;
    const carHitBottom = vehicleY + 42;
    let shouldGameOver = false;

    for (let i = sim.gates.length - 1; i >= 0; i--) {
      const gate = sim.gates[i];
      gate.y += sim.speed * dt;
      if (gate.flashTimer > 0) {
        gate.flashTimer = Math.max(0, gate.flashTimer - dt);
      }

      if (!gate.resolved) {
        const gateTop = gate.y;
        const gateBottom = gate.y + gateH;
        // Clean AABB overlap between vehicle hitbox and gate trigger band
        if (gateBottom >= carHitTop && gateTop <= carHitBottom) {
          gate.resolved = true;
          const actualLane = clamp(
            Math.floor((sim.playerX - roadX) / laneW),
            0,
            laneCount - 1,
          );
          gate.hitLane = actualLane;
          gate.flashTimer = 0.65;
          sim.attempts += 1;

          const laneCenterX = getLaneCenterX(
            actualLane,
            canvasWidth,
            laneCount,
          );

          if (actualLane === gate.wave.correctLane) {
            gate.wasCorrect = true;
            sim.solved += 1;
            sim.streak += 1;
            if (sim.streak > sim.longestStreak) {
              sim.longestStreak = sim.streak;
            }

            const maxMult = getConfig('maxStreakMultiplier') as number;
            const stepMult = getConfig('streakBonusStep') as number;
            const mult = Math.min(
              maxMult,
              1 + Math.floor(sim.streak / 2) * stepMult,
            );
            const pts = Math.round(
              (getConfig('basePointsPerGate') as number) * mult,
            );
            sim.score += pts;

            const stageInterval = getConfig('stageSolvedInterval') as number;
            const nextLevel = Math.max(
              sim.level,
              1 + Math.floor((sim.tierBaseSolved + sim.solved) / stageInterval),
            );
            const leveledUp = nextLevel > sim.level;
            sim.level = nextLevel;

            const isMilestone =
              sim.streak === 3 ||
              sim.streak === 5 ||
              sim.streak === 10 ||
              (sim.streak > 10 && sim.streak % 5 === 0);

            if (isMilestone) {
              gameAudio.playPowerupChime();
            } else if (leveledUp) {
              gameAudio.playLevelUpStinger();
            } else {
              gameAudio.playCoinPickup();
            }

            spawnCelebrationBurst(sim, laneCenterX, gate.y + gateH / 2, isMilestone);

            sim.callouts.push({
              text: `+${pts}`,
              subtext: isMilestone
                ? `STREAK ${sim.streak}x!`
                : mult > 1
                  ? `${mult.toFixed(1).replace('.0', '')}x COMBO`
                  : undefined,
              x: laneCenterX,
              y: gate.y,
              vy: -95,
              color: isMilestone ? THEME.gold : THEME.emerald,
              life: 0,
              maxLife: 0.95,
              scale: isMilestone ? 1.25 : 1.0,
            });

            sim.screenFlashColor = THEME.emerald;
            sim.screenFlashAlpha = 0.16;

            let beatBest = false;
            if (sim.score > bestScoreRef.current) {
              bestScoreRef.current = sim.score;
              setBestScore(sim.score);
              saveBestScore(sim.score);
              beatBest = true;
            }

            console.log('SCORE_UPDATED', sim.score);
            setHudStreak(sim.streak);
            setRunStats((prev) => ({
              solved: sim.solved,
              attempts: sim.attempts,
              streak: sim.streak,
              longestStreak: sim.longestStreak,
              newBest: prev.newBest || beatBest,
            }));
            setGameState((prev) => ({
              ...prev,
              score: sim.score,
              level: sim.level,
              lives: sim.lives,
            }));

            spawnNextWave(sim, curSettings);
          } else {
            gate.wasCorrect = false;
            sim.streak = 0;
            sim.lives = Math.max(0, sim.lives - 1);
            sim.shakeTimer = getConfig('shakeDurationSec') as number;
            sim.screenFlashColor = THEME.crimson;
            sim.screenFlashAlpha = 0.34;

            gameAudio.playErrorBuzz();
            spawnWrongBurst(sim, laneCenterX, gate.y + gateH / 2);

            const correctCenterX = getLaneCenterX(
              gate.wave.correctLane,
              canvasWidth,
              laneCount,
            );
            sim.callouts.push({
              text: 'WRONG',
              subtext: `Ans: ${gate.wave.correctAnswer}`,
              x: laneCenterX,
              y: gate.y,
              vy: -75,
              color: THEME.crimson,
              life: 0,
              maxLife: 1.15,
              scale: 1.05,
            });
            sim.callouts.push({
              text: `${gate.wave.correctAnswer}`,
              x: correctCenterX,
              y: gate.y - 12,
              vy: -60,
              color: THEME.emerald,
              life: 0,
              maxLife: 1.0,
              scale: 0.95,
            });

            setHudStreak(0);
            setRunStats((prev) => ({
              ...prev,
              solved: sim.solved,
              attempts: sim.attempts,
              streak: 0,
              longestStreak: sim.longestStreak,
            }));

            if (sim.lives <= 0) {
              sim.shakeTimer = 0;
              shouldGameOver = true;
              setGameState((prev) => ({
                ...prev,
                lives: 0,
                status: 'GAME_OVER',
              }));
            } else {
              setGameState((prev) => ({
                ...prev,
                lives: sim.lives,
              }));
              spawnNextWave(sim, curSettings);
            }
          }
        }
      }

      if (gate.y > currentCanvasHeight + 120) {
        sim.gates.splice(i, 1);
      }
    }

    if (shouldGameOver) return;

    // 5. Update particles, callouts, shake, screen flash, low-life pulse
    for (let i = sim.particles.length - 1; i >= 0; i--) {
      const p = sim.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        sim.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 180 * dt;
      p.rotation += p.vRot * dt;
      p.alpha = Math.max(0, 1 - p.life / p.maxLife);
    }

    for (let i = sim.callouts.length - 1; i >= 0; i--) {
      const c = sim.callouts[i];
      c.life += dt;
      if (c.life >= c.maxLife) {
        sim.callouts.splice(i, 1);
        continue;
      }
      c.y += c.vy * dt;
      c.vy *= Math.exp(-2.2 * dt);
    }

    if (sim.shakeTimer > 0) {
      sim.shakeTimer = Math.max(0, sim.shakeTimer - dt);
    }
    if (sim.screenFlashAlpha > 0) {
      sim.screenFlashAlpha = Math.max(0, sim.screenFlashAlpha - dt * 1.4);
    }
    if (sim.lives === 1) {
      sim.lowLifePulse += dt * 4.5;
    } else {
      sim.lowLifePulse = 0;
    }
  };

  // --- Frame Render ---
  const draw = (ctx: CanvasRenderingContext2D) => {
    const currentCanvasHeight = canvasHeightRef.current;
    prepareCanvas(ctx, canvasWidth, currentCanvasHeight);
    ctx.clearRect(0, 0, canvasWidth, currentCanvasHeight);

    const sim = simRef.current;
    const curSettings = settingsRef.current;
    const laneCount = curSettings.laneCount;
    const {laneW, roadW, roadX} = getRoadMetrics(canvasWidth, laneCount);
    const roadRight = roadX + roadW;
    const gateH = getConfig('gateHeightPx') as number;
    const vehicleY =
      currentCanvasHeight * (getConfig('vehicleAnchorRatio') as number);

    ctx.save();

    // Camera shake on wrong gate hit (only during active unpaused gameplay)
    if (
      sim.shakeTimer > 0 &&
      gameStateRef.current.status === 'PLAYING' &&
      !isGameMenuOpenRef.current &&
      !isHowToPlayOpenRef.current &&
      !isSettingsOpenRef.current
    ) {
      const maxDur = Math.max(0.01, getConfig('shakeDurationSec') as number);
      const mag =
        (getConfig('shakeMagnitudePx') as number) * (sim.shakeTimer / maxDur);
      const ox = (Math.random() * 2 - 1) * mag;
      const oy = (Math.random() * 2 - 1) * mag;
      ctx.translate(ox, oy);
    }

    // 1. Sunlit flat-cartoon meadow grass verges with subtle scrolling mowing bands
    ctx.fillStyle = THEME.grassPrimary;
    ctx.fillRect(0, 0, canvasWidth, currentCanvasHeight);

    const bandH = 90;
    const bandOffset = sim.scrollY % (bandH * 2);
    ctx.fillStyle = THEME.grassStripe;
    for (
      let y = -bandH * 2 + bandOffset;
      y < currentCanvasHeight + bandH;
      y += bandH * 2
    ) {
      ctx.fillRect(0, y, canvasWidth, bandH);
    }

    // Subtle decorative grass tufts scrolling on verges
    ctx.fillStyle = THEME.grassDetail;
    const tuftSpacing = 140;
    const tuftOffset = sim.scrollY % tuftSpacing;
    for (
      let y = -tuftSpacing + tuftOffset;
      y < currentCanvasHeight + tuftSpacing;
      y += tuftSpacing
    ) {
      if (roadX > 36) {
        ctx.beginPath();
        ctx.ellipse(roadX * 0.36, y, 9, 4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      if (canvasWidth - roadRight > 36) {
        ctx.beginPath();
        ctx.ellipse(
          roadRight + (canvasWidth - roadRight) * 0.64,
          y + 55,
          9,
          4,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }

    // 2. Highway shoulders, curbs, and deep matte slate asphalt
    // Soft curb shadow on grass
    ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.fillRect(roadX - 20, 0, roadW + 40, currentCanvasHeight);

    // Outer asphalt shoulder
    ctx.fillStyle = THEME.shoulderSlate;
    ctx.fillRect(roadX - 15, 0, roadW + 30, currentCanvasHeight);

    // Alternating red/white flat-cartoon curb blocks
    const curbBlockH = 38;
    const curbOffset = sim.scrollY % (curbBlockH * 2);
    for (
      let y = -curbBlockH * 2 + curbOffset;
      y < currentCanvasHeight + curbBlockH;
      y += curbBlockH
    ) {
      const idx = Math.floor((y - curbOffset) / curbBlockH);
      ctx.fillStyle = idx % 2 === 0 ? THEME.curbRed : THEME.curbWhite;
      ctx.fillRect(roadX - 12, y, 9, curbBlockH);
      ctx.fillRect(roadRight + 3, y, 9, curbBlockH);
    }

    // Main tarmac road
    ctx.fillStyle = THEME.tarmac;
    ctx.fillRect(roadX, 0, roadW, currentCanvasHeight);

    // Subtle center tire-wear strips per lane
    ctx.fillStyle = THEME.tarmacTrackSheen;
    for (let l = 0; l < laneCount; l++) {
      const lx = roadX + l * laneW;
      ctx.fillRect(lx + laneW * 0.16, 0, laneW * 0.68, currentCanvasHeight);
    }

    // Active target lane subtle highlight (gives instant spatial confidence)
    if (gameStateRef.current.status === 'PLAYING') {
      const activeX = roadX + sim.playerLane * laneW;
      ctx.fillStyle = THEME.activeLaneGlow;
      ctx.fillRect(activeX + 3, 0, laneW - 6, currentCanvasHeight);

      // Soft bottom chevron beacon in active lane
      const chevronY = vehicleY - 76;
      ctx.strokeStyle = THEME.activeLaneBorder;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(activeX + laneW * 0.36, chevronY + 11);
      ctx.lineTo(activeX + laneW * 0.5, chevronY);
      ctx.lineTo(activeX + laneW * 0.64, chevronY + 11);
      ctx.stroke();
    }

    // Crisp solid amber/gold edge stripes inside curbs
    ctx.fillStyle = THEME.edgeStripe;
    ctx.fillRect(roadX + 4, 0, 5, currentCanvasHeight);
    ctx.fillRect(roadRight - 9, 0, 5, currentCanvasHeight);

    // Crisp scrolling white dashed lane dividers
    ctx.save();
    ctx.strokeStyle = THEME.laneDash;
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.setLineDash([32, 32]);
    ctx.lineDashOffset = -(sim.scrollY % 64);
    for (let l = 1; l < laneCount; l++) {
      const x = roadX + l * laneW;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, currentCanvasHeight);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();

    // 3. Speed lines along edges
    if (sim.speedLines.length > 0) {
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 0; i < sim.speedLines.length; i++) {
        const line = sim.speedLines[i];
        ctx.strokeStyle = `rgba(255, 255, 255, ${line.alpha.toFixed(2)})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(line.x, line.y);
        ctx.lineTo(line.x, line.y + line.len);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4. Roadside decorative trees (non-colliding, strict aspect ratios from constants.ts)
    for (let i = 0; i < sim.trees.length; i++) {
      const tree = sim.trees[i];
      const baseW =
        tree.kind === 'prop_tree_round'
          ? (getConfig('assetTreeRoundWidth') as number)
          : (getConfig('assetTreePineWidth') as number);
      const baseH =
        tree.kind === 'prop_tree_round'
          ? (getConfig('assetTreeRoundHeight') as number)
          : (getConfig('assetTreePineHeight') as number);
      const w = baseW * tree.scale;
      const h = baseH * tree.scale;

      ctx.save();
      ctx.translate(tree.x, tree.y);

      // Soft ground shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.beginPath();
      ctx.ellipse(6, 10, Math.max(0, w * 0.42), Math.max(0, h * 0.42), 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(tree.rotation);
      drawAsset(ctx, assets[tree.kind], -w / 2, -h / 2, w, h, (c) =>
        drawFallbackTree(
          c,
          -w / 2,
          -h / 2,
          w,
          h,
          tree.kind === 'prop_pine_tree',
        ),
      );
      ctx.restore();
    }

    // 5. Answer Gate Rows (lane-spanning overhead highway signboard tiles)
    for (let gIdx = 0; gIdx < sim.gates.length; gIdx++) {
      const gate = sim.gates[gIdx];
      const gy = gate.y;

      // Crossbar truss connecting the signboard row across the highway
      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
      ctx.fillRect(roadX - 24, gy + gateH * 0.5 + 8, roadW + 48, 12);

      ctx.fillStyle = THEME.gantryBar;
      ctx.fillRect(roadX - 26, gy + gateH * 0.5 - 6, roadW + 52, 12);
      ctx.strokeStyle = THEME.gantryDark;
      ctx.lineWidth = 3;
      ctx.strokeRect(roadX - 26, gy + gateH * 0.5 - 6, roadW + 52, 12);

      // Side gantry pylon caps
      ctx.fillStyle = '#64748B';
      ctx.fillRect(roadX - 34, gy + gateH * 0.5 - 12, 14, 24);
      ctx.strokeRect(roadX - 34, gy + gateH * 0.5 - 12, 14, 24);
      ctx.fillRect(roadRight + 20, gy + gateH * 0.5 - 12, 14, 24);
      ctx.strokeRect(roadRight + 20, gy + gateH * 0.5 - 12, 14, 24);

      const tilePadX = laneCount === 3 ? 8 : 14;
      const tileW = laneW - tilePadX * 2;
      const numDigitsMax = Math.max(
        ...gate.wave.options.map((n) => String(n).length),
      );
      const fontSize =
        numDigitsMax >= 5
          ? 24
          : numDigitsMax === 4
            ? 28
            : numDigitsMax === 3
              ? 34
              : 42;

      for (let lane = 0; lane < laneCount; lane++) {
        const tx = roadX + lane * laneW + tilePadX;
        const val = gate.wave.options[lane];
        const isCorrectLane = lane === gate.wave.correctLane;
        const isHitLane = gate.hitLane === lane;
        const isPlayerTargeted =
          !gate.resolved &&
          gameStateRef.current.status === 'PLAYING' &&
          sim.playerLane === lane;

        let fillColor = THEME.signCream;
        let headerColor = isPlayerTargeted ? THEME.amber : THEME.signHeader;
        let borderColor = isPlayerTargeted ? THEME.amber : THEME.signNavy;
        let textColor = THEME.signNavy;

        if (gate.resolved) {
          if (isHitLane && gate.wasCorrect) {
            fillColor = THEME.emerald;
            headerColor = THEME.emeraldDark;
            borderColor = '#FFFFFF';
            textColor = '#FFFFFF';
          } else if (isHitLane && !gate.wasCorrect) {
            fillColor = THEME.crimson;
            headerColor = THEME.crimsonDark;
            borderColor = '#FFFFFF';
            textColor = '#FFFFFF';
          } else if (!gate.wasCorrect && isCorrectLane) {
            // Show the correct answer clearly in emerald so the player learns immediately
            fillColor = '#D1FAE5';
            headerColor = THEME.emerald;
            borderColor = THEME.emerald;
            textColor = '#065F46';
          } else {
            ctx.globalAlpha = 0.55;
          }
        }

        // Tile drop shadow
        drawRoundedRect(ctx, tx + 3, gy + 6, tileW, gateH, 16);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
        ctx.fill();

        // Tile body
        drawRoundedRect(ctx, tx, gy, tileW, gateH, 16);
        ctx.fillStyle = fillColor;
        ctx.fill();

        // Top colored signboard accent bar
        ctx.save();
        drawRoundedRect(ctx, tx, gy, tileW, gateH, 16);
        ctx.clip();
        ctx.fillStyle = headerColor;
        ctx.fillRect(tx, gy, tileW, 13);
        ctx.restore();

        // Crisp dark cartoon outline (highlighted when targeted)
        drawRoundedRect(ctx, tx, gy, tileW, gateH, 16);
        ctx.lineWidth = isPlayerTargeted ? 5 : 4;
        ctx.strokeStyle = borderColor;
        ctx.stroke();

        // Bold high-contrast numeral
        ctx.fillStyle = textColor;
        ctx.font = `700 ${fontSize}px ${THEME.numeralFont}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(val), tx + tileW / 2, gy + gateH * 0.57, tileW - 14);

        // Non-color outcome badge (checkmark vs X) for accessibility
        if (gate.resolved && isHitLane) {
          const badgeR = 14;
          const bx = tx + tileW - 18;
          const by = gy + 18;
          ctx.beginPath();
          ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.fillStyle = gate.wasCorrect ? THEME.emeraldDark : THEME.crimsonDark;
          ctx.font = `700 18px ${THEME.fontFamily}`;
          ctx.fillText(gate.wasCorrect ? '✓' : '✕', bx, by + 1);
        }

        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }

    // 6. Particles (tire puffs & gate celebration confetti)
    for (let i = 0; i < sim.particles.length; i++) {
      const p = sim.particles[i];
      ctx.save();
      ctx.globalAlpha = clamp(p.alpha, 0, 1);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;
      if (p.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(0, p.size / 2), 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.72);
      }
      ctx.restore();
    }

    // 7. Player Vehicle (selected from 5 Garage vehicles, strict aspect ratio from constants.ts)
    const vehicleMeta =
      VEHICLES.find((v) => v.id === curSettings.vehicleId) ?? VEHICLES[0];
    const vehW = getConfig(vehicleMeta.widthKey) as number;
    const vehH = getConfig(vehicleMeta.heightKey) as number;

    ctx.save();
    ctx.translate(sim.playerX, vehicleY);
    ctx.rotate(sim.playerYaw);

    // Subtle soft ground drop shadow beneath vehicle
    ctx.fillStyle = 'rgba(15, 23, 42, 0.36)';
    ctx.beginPath();
    ctx.ellipse(
      4,
      8,
      Math.max(0, vehW * 0.48),
      Math.max(0, vehH * 0.46),
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    // Subtle golden aura ring around vehicle when on a hot streak (>= 3)
    if (sim.streak >= 3 && gameStateRef.current.status === 'PLAYING') {
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.55)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(
        0,
        0,
        Math.max(0, vehW * 0.64),
        Math.max(0, vehH * 0.56),
        0,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
    }

    drawAsset(
      ctx,
      assets[vehicleMeta.id],
      -vehW / 2,
      -vehH / 2,
      vehW,
      vehH,
      (c) =>
        drawFallbackVehicle(
          c,
          -vehW / 2,
          -vehH / 2,
          vehW,
          vehH,
          vehicleMeta.accentColor,
        ),
    );
    ctx.restore();

    // 8. Floating outcome callouts (+100, STREAK, Ans: 42)
    for (let i = 0; i < sim.callouts.length; i++) {
      const c = sim.callouts[i];
      const progress = c.life / c.maxLife;
      const alpha = progress < 0.7 ? 1 : Math.max(0, 1 - (progress - 0.7) / 0.3);
      const clampedX = clamp(c.x, 76, canvasWidth - 76);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(clampedX, c.y);
      ctx.scale(c.scale, c.scale);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.font = `700 30px ${THEME.fontFamily}`;
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#0F172A';
      ctx.strokeText(c.text, 0, 0);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, 0, 0);

      if (c.subtext) {
        ctx.font = `700 17px ${THEME.fontFamily}`;
        ctx.lineWidth = 4;
        ctx.strokeText(c.subtext, 0, 26);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(c.subtext, 0, 26);
      }
      ctx.restore();
    }

    // 9. Overhead Highway Equation Gantry Sign (top of portrait canvas — gates emerge smoothly underneath!)
    if (gameStateRef.current.status === 'PLAYING') {
      const activeGate = sim.gates.find((g) => !g.resolved);
      const exprText = activeGate ? `${activeGate.wave.expression} = ?` : '';
      if (exprText) {
        const signW = Math.min(roadW + 32, canvasWidth - 24);
        const signH = 62;
        const signX = (canvasWidth - signW) / 2;
        const signY = 10;

        ctx.save();
        // Gantry support beam across portrait highway
        ctx.fillStyle = '#334155';
        ctx.fillRect(roadX - 24, signY + 23, roadW + 48, 16);
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 3;
        ctx.strokeRect(roadX - 24, signY + 23, roadW + 48, 16);

        // Signboard drop shadow
        drawRoundedRect(ctx, signX + 3, signY + 5, signW, signH, 16);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
        ctx.fill();

        // Deep highway navy electronic board
        drawRoundedRect(ctx, signX, signY, signW, signH, 16);
        ctx.fillStyle = '#0F172A';
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = sim.streak >= 3 ? THEME.gold : '#38BDF8';
        ctx.stroke();

        // Inner crisp border
        drawRoundedRect(ctx, signX + 6, signY + 6, signW - 12, signH - 12, 11);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.stroke();

        // Bold glanceable equation text (auto-scales cleanly for 4-term 3-digit equations)
        const eqFontSize =
          exprText.length > 22
            ? 22
            : exprText.length > 17
              ? 26
              : exprText.length > 13
                ? 30
                : 34;
        ctx.font = `700 ${eqFontSize}px ${THEME.numeralFont}`;
        ctx.fillStyle = '#FFFBEB';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(exprText, canvasWidth / 2, signY + signH / 2 + 1, signW - 24);
        ctx.restore();
      }
    }

    ctx.restore();

    // 10. Brief emerald/crimson outcome flash overlay
    if (sim.screenFlashAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = sim.screenFlashAlpha;
      ctx.fillStyle = sim.screenFlashColor;
      ctx.fillRect(0, 0, canvasWidth, currentCanvasHeight);
      ctx.restore();
    }

    // 11. Subtle crimson edge vignette pulse when down to 1 life
    if (sim.lives === 1 && gameStateRef.current.status === 'PLAYING') {
      const pulse = 0.14 + 0.12 * (0.5 + 0.5 * Math.sin(sim.lowLifePulse));
      const grad = ctx.createRadialGradient(
        canvasWidth / 2,
        currentCanvasHeight / 2,
        Math.min(canvasWidth, currentCanvasHeight) * 0.32,
        canvasWidth / 2,
        currentCanvasHeight / 2,
        Math.max(canvasWidth, currentCanvasHeight) * 0.62,
      );
      grad.addColorStop(0, 'rgba(239, 68, 68, 0)');
      grad.addColorStop(1, `rgba(239, 68, 68, ${pulse.toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvasWidth, currentCanvasHeight);
    }
  };

  // --- Ref-Cached 60 FPS Game Loop ---
  const updateRef = useRef(update);
  const drawRef = useRef(draw);
  updateRef.current = update;
  drawRef.current = draw;

  useEffect(() => {
    let raf = 0;
    const loop = (time: number) => {
      stepperRef.current?.(time, (dt) => updateRef.current(dt));
      const ctx = canvasRef.current?.getContext('2d');
      if (ctx) drawRef.current(ctx);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const isMusicPlaying =
    gameState.status === 'PLAYING' &&
    !isGameMenuOpen &&
    !isHowToPlayOpen &&
    !isMobileLandscape;

  const accuracyPct =
    runStats.attempts > 0
      ? Math.round((runStats.solved / runStats.attempts) * 100)
      : 0;

  const maxLives = getConfig('startingLives') as number;
  const activeLives =
    typeof gameState.lives === 'number' ? gameState.lives : maxLives;
  const isAllMuted = sfxMuted && isMusicMuted;

  return (
    <div
      className="fixed inset-0 overflow-hidden touch-none flex items-center justify-center text-white select-none"
      style={{
        fontFamily: THEME.fontFamily,
        background:
          'radial-gradient(circle at 50% 30%, #1E293B 0%, #0F172A 58%, #070B14 100%)',
      }}>
      <BackgroundMusic
        url={BACKGROUND_MUSIC_URL}
        isPlaying={isMusicPlaying}
        isMuted={isMusicMuted}
        volume={getConfig('defaultMusicVolume') as number}
      />

      {/* Centered Portrait Game Frame (9:16 on desktop/wide viewports, 100% fill on mobile portrait) */}
      <div
        className="relative h-full flex flex-col overflow-hidden bg-[#2B3E2E] sm:border-x-2 sm:border-slate-700/80 sm:shadow-[0_0_64px_rgba(0,0,0,0.75)]"
        style={{
          width: 'min(100%, calc(100dvh * 9 / 16))',
          maxWidth: '520px',
        }}>
        {!assetsReady && (
          <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-slate-950 text-white">
            <div className="text-lg font-bold tracking-wide text-amber-300">
              Loading Highway...
            </div>
          </div>
        )}

        {/* Screen-reader live math announcement */}
        {gameState.status === 'PLAYING' && hudExpression && (
          <span className="sr-only" aria-live="polite">
            {hudExpression}
          </span>
        )}

        {/* Dedicated Compact Portrait Top HUD Header (0px overflow at 360px, single compact row) */}
        <header className="w-full max-w-full overflow-x-hidden flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1 px-2 sm:px-3 py-1.5 bg-slate-900/95 border-b-2 border-slate-700/90 z-10 shrink-0">
          <div className="flex flex-wrap items-center gap-1 min-w-0">
            {/* Score Pill */}
            <div className="px-2 py-0.5 rounded-full bg-slate-800 border border-amber-400/50 text-[10px] sm:text-xs font-bold whitespace-nowrap text-amber-300">
              Score: {gameState.score}
            </div>

            {/* Streak Pill */}
            <div
              className={`px-1.5 py-0.5 rounded-full border text-[10px] sm:text-xs font-bold whitespace-nowrap flex items-center gap-0.5 transition-colors ${
                hudStreak >= 3
                  ? 'bg-amber-500/25 border-amber-300 text-amber-200'
                  : 'bg-slate-800 border-slate-600 text-slate-200'
              }`}>
              <Zap
                size={11}
                className={hudStreak >= 3 ? 'text-amber-300' : 'text-slate-400'}
              />
              <span>{hudStreak}x</span>
            </div>

            {/* Lives Indicator */}
            <div
              className="px-1.5 py-0.5 rounded-full bg-slate-800 border border-slate-600 flex items-center gap-0.5 whitespace-nowrap"
              aria-label={`Lives: ${activeLives}`}>
              {Array.from({length: maxLives}, (_, idx) => (
                <Heart
                  key={idx}
                  size={11}
                  className={
                    idx < activeLives
                      ? 'text-rose-500 fill-rose-500'
                      : 'text-slate-600'
                  }
                />
              ))}
            </div>

            {/* Tier Badge (shown on >= 400px portrait widths) */}
            <div className="max-[400px]:hidden px-1.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-[10px] sm:text-xs font-semibold whitespace-nowrap text-slate-300">
              T{gameState.level}
            </div>
          </div>

          {/* Compact Mute + Pause/Menu Buttons */}
          <div className="flex flex-wrap items-center gap-1 shrink-0 min-w-0">
            <button
              type="button"
              onClick={() => {
                const nextMuted = !isAllMuted;
                gameAudio.setMuted(nextMuted);
                setSfxMuted(nextMuted);
                setIsMusicMuted(nextMuted);
                if (!nextMuted) gameAudio.playCrispClick();
              }}
              aria-label={isAllMuted ? 'Unmute Sound' : 'Mute Sound'}
              className="shrink-0 w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-slate-800 hover:bg-slate-700 active:bg-slate-600 border border-slate-600 text-white flex items-center justify-center transition-colors cursor-pointer">
              {isAllMuted ? (
                <VolumeX size={14} className="text-rose-400" />
              ) : (
                <Volume2 size={14} className="text-sky-300" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                gameAudio.playCrispClick();
                if (gameState.status === 'PLAYING') {
                  setIsGameMenuOpen((prev) => !prev);
                } else {
                  setIsSettingsOpen(true);
                }
              }}
              aria-label="Menu"
              className="shrink-0 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 active:bg-slate-600 border border-slate-500 text-white text-[11px] sm:text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer">
              <Menu size={14} />
              <span>Menu</span>
            </button>
          </div>
        </header>

        {/* Portrait Game Canvas Container (fills 100% of remaining portrait frame height) */}
        <div
          ref={canvasWrapperRef}
          className="flex-1 w-full min-h-0 relative overflow-hidden bg-[#4E9A46]">
          <canvas ref={canvasRef} className="block w-full h-full" />

          {/* Standalone Post-Start Launch Countdown Badge */}
          {assetsReady &&
            gameState.status === 'PLAYING' &&
            !isGameMenuOpen &&
            !isMobileLandscape &&
            launchCountdownText && (
              <div className="absolute inset-0 z-20 pointer-events-none flex items-center justify-center">
                <div className="px-7 py-3 rounded-2xl bg-slate-950/85 border-4 border-amber-400 shadow-2xl flex flex-col items-center">
                  <span className="text-[11px] font-bold uppercase tracking-widest text-sky-300">
                    {launchCountdownText === 'GO!'
                      ? 'Solve & Steer'
                      : 'Get Ready'}
                  </span>
                  <span className="text-4xl sm:text-5xl font-black text-amber-300 leading-none">
                    {launchCountdownText}
                  </span>
                </div>
              </div>
            )}

          {/* Brief Auto-Fading Play-Surface Hint (compact for 360px portrait width) */}
          {assetsReady &&
            gameState.status === 'PLAYING' &&
            !isGameMenuOpen &&
            !isMobileLandscape &&
            showSwipeHint &&
            !launchCountdownText && (
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 pointer-events-none px-3 py-1 rounded-full bg-slate-950/80 border border-white/20 text-[11px] font-semibold text-slate-100 whitespace-nowrap shadow-md">
                Tap lane · Swipe L/R · A / D
              </div>
            )}
        </div>

        {/* MAIN MENU OVERLAY (Confined inside Centered Portrait Game Frame) */}
        {gameState.status === 'START' && !autoStartPending && assetsReady && (
          <MenuOverlay tone="neutral" zIndex={40}>
            <div className="w-full max-w-sm max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-slate-900 border-2 border-amber-400/80 rounded-2xl p-4 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
              {/* Title & Hook */}
              <div className="w-full flex flex-col items-center text-center">
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <h1 className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl leading-tight font-black tracking-tight text-amber-300 drop-shadow">
                    DIGIT DRIVE
                  </h1>
                  {bestScore > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/60 text-amber-200 text-xs font-bold flex items-center gap-1">
                      <Trophy size={12} />
                      {bestScore}
                    </span>
                  )}
                </div>
                <p className="text-xs sm:text-sm text-slate-300 line-clamp-2 [@media(max-height:450px)]:hidden">
                  Solve fast and steer smart through oncoming highway math gates.
                </p>
              </div>

              {/* Primary CTA placed prominently above Garage & Secondary Buttons */}
              <button
                type="button"
                onClick={initGame}
                autoFocus
                data-testid="start-button"
                className="w-full min-h-[48px] px-5 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-gradient-to-b from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 active:scale-[0.99] text-slate-950 font-black text-base sm:text-lg [@media(max-height:450px)]:text-sm tracking-wide shadow-lg border-b-4 border-amber-700 flex items-center justify-center gap-2 transition-all cursor-pointer">
                <Play size={20} className="fill-slate-950" />
                START DRIVE
              </button>

              {/* Interactive 5-Vehicle Garage Selector */}
              <div className="w-full flex flex-col gap-1">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <span>Garage</span>
                  <span className="text-sky-300">
                    {VEHICLES.find((v) => v.id === settings.vehicleId)?.name}
                  </span>
                </div>
                <div className="w-full grid grid-cols-5 gap-1.5">
                  {VEHICLES.map((v) => {
                    const selected = settings.vehicleId === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => updateSetting('vehicleId', v.id)}
                        aria-label={`Select ${v.name}`}
                        className={`min-h-[54px] [@media(max-height:450px)]:min-h-[48px] p-1 rounded-xl border-2 flex flex-col items-center justify-center transition-all cursor-pointer ${
                          selected
                            ? 'bg-slate-800 border-amber-400 shadow-md scale-[1.03]'
                            : 'bg-slate-950/70 border-slate-700 hover:border-slate-500 opacity-85 hover:opacity-100'
                        }`}>
                        <img
                          src={v.assetPath}
                          alt={v.name}
                          className="h-9 [@media(max-height:450px)]:h-8 w-auto object-contain pointer-events-none"
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Secondary Actions Grid */}
              <div className="w-full grid grid-cols-2 gap-2 [@media(max-height:450px)]:gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsSettingsOpen(true);
                  }}
                  className="min-h-[48px] px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold text-xs sm:text-sm whitespace-nowrap flex items-center justify-center gap-1.5 transition-colors cursor-pointer">
                  <Settings size={15} className="text-sky-300 shrink-0" />
                  Settings
                </button>
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsHowToPlayOpen(true);
                  }}
                  className="min-h-[48px] px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold text-xs sm:text-sm whitespace-nowrap flex items-center justify-center gap-1.5 transition-colors cursor-pointer">
                  <HelpCircle size={15} className="text-emerald-300 shrink-0" />
                  How to Play
                </button>
              </div>

              {/* In-App PWA Install Button (hidden when installed) */}
              <PWAInstallButton />

              {/* Active Mode Summary Pill */}
              <div className="w-full px-2.5 py-1 rounded-lg bg-slate-950/80 border border-slate-800 text-[11px] font-semibold text-slate-300 text-center [@media(max-height:450px)]:hidden">
                {formatSettingsSummary(settings)}
              </div>
            </div>
          </MenuOverlay>
        )}

        {/* SETTINGS MODAL */}
        {isSettingsOpen && (
          <MenuOverlay tone="neutral" zIndex={50}>
            <div className="w-full max-w-sm max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col bg-slate-900 border-2 border-sky-400/80 rounded-2xl p-4 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-2 shadow-2xl">
              <div className="w-full flex items-center justify-between gap-2">
                <h2 className="text-lg sm:text-xl font-black text-sky-300">
                  Settings
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsSettingsOpen(false);
                  }}
                  aria-label="Close Settings"
                  className="min-w-[40px] min-h-[40px] shrink-0 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white flex items-center justify-center cursor-pointer">
                  <X size={18} />
                </button>
              </div>

              {/* Operation Mode */}
              <div className="w-full flex flex-col gap-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Operations
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      ['add', 'Add (+)'],
                      ['sub', 'Sub (−)'],
                      ['mixed', 'Mixed'],
                    ] as [OperationMode, string][]
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => updateSetting('operationMode', mode)}
                      className={`min-h-[42px] px-1.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                        settings.operationMode === mode
                          ? 'bg-sky-500 text-slate-950 border-sky-300'
                          : 'bg-slate-800 text-slate-200 border-slate-700 hover:border-slate-500'
                      }`}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Digit Size & Terms */}
              <div className="w-full grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Digit Size
                  </span>
                  <div className="grid grid-cols-3 gap-1">
                    {([1, 2, 3] as DigitSize[]).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => updateSetting('digitSize', d)}
                        className={`min-h-[42px] rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                          settings.digitSize === d
                            ? 'bg-amber-400 text-slate-950 border-amber-200'
                            : 'bg-slate-800 text-slate-200 border-slate-700 hover:border-slate-500'
                        }`}>
                        {d}D
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Terms
                  </span>
                  <div className="grid grid-cols-3 gap-1">
                    {([2, 3, 4] as TermCount[]).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => updateSetting('termCount', t)}
                        className={`min-h-[42px] rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                          settings.termCount === t
                            ? 'bg-amber-400 text-slate-950 border-amber-200'
                            : 'bg-slate-800 text-slate-200 border-slate-700 hover:border-slate-500'
                        }`}>
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Road Lanes & Non-Negative Guard */}
              <div className="w-full grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Highway Lanes
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    {([2, 3] as LaneCount[]).map((lanes) => (
                      <button
                        key={lanes}
                        type="button"
                        onClick={() => updateSetting('laneCount', lanes)}
                        className={`min-h-[42px] px-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                          settings.laneCount === lanes
                            ? 'bg-emerald-400 text-slate-950 border-emerald-200'
                            : 'bg-slate-800 text-slate-200 border-slate-700 hover:border-slate-500'
                        }`}>
                        {lanes} Lanes
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    No Negatives
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateSetting('nonNegative', !settings.nonNegative)
                    }
                    className={`min-h-[42px] px-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                      settings.nonNegative
                        ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                        : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-slate-500'
                    }`}>
                    {settings.nonNegative ? 'ON (≥ 0)' : 'OFF (±)'}
                  </button>
                </div>
              </div>

              {/* Speed Preset */}
              <div className="w-full flex flex-col gap-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Road Pace
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      ['relaxed', 'Relaxed'],
                      ['normal', 'Normal'],
                      ['fast', 'Fast'],
                    ] as [SpeedPreset, string][]
                  ).map(([preset, label]) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => updateSetting('speedPreset', preset)}
                      className={`min-h-[42px] px-2 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                        settings.speedPreset === preset
                          ? 'bg-amber-400 text-slate-950 border-amber-200'
                          : 'bg-slate-800 text-slate-200 border-slate-700 hover:border-slate-500'
                      }`}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <PWAInstallButton />

              <button
                type="button"
                autoFocus
                onClick={() => {
                  gameAudio.playConfirmSelect();
                  setIsSettingsOpen(false);
                }}
                className="w-full min-h-[48px] rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-black text-base tracking-wide cursor-pointer">
                DONE
              </button>
            </div>
          </MenuOverlay>
        )}

        {/* GAME MENU / PAUSE OVERLAY (Primary gameState stays 'PLAYING' underneath) */}
        {gameState.status === 'PLAYING' && isGameMenuOpen && (
          <MenuOverlay tone="neutral" zIndex={50}>
            <div className="w-full max-w-sm max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-slate-900 border-2 border-amber-400/80 rounded-2xl p-4 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
              <div className="w-full flex flex-col items-center text-center">
                <h2 className="text-2xl sm:text-3xl [@media(max-height:450px)]:text-xl leading-tight font-black text-amber-300">
                  Game Menu
                </h2>
                <div className="text-[11px] font-semibold text-slate-400 [@media(max-height:450px)]:hidden">
                  {formatSettingsSummary(settings)}
                </div>
              </div>

              {/* Only Resume is full-width; all secondary buttons sit in a compact 2-col grid */}
              <button
                type="button"
                autoFocus
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsGameMenuOpen(false);
                }}
                className="w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-500 hover:from-emerald-300 hover:to-emerald-400 text-slate-950 font-black text-base sm:text-lg [@media(max-height:450px)]:text-sm border-b-4 border-emerald-700 flex items-center justify-center gap-2 cursor-pointer">
                <Play size={18} className="fill-slate-950" />
                Resume
              </button>

              <div className="w-full grid grid-cols-2 gap-2 [@media(max-height:450px)]:gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsGameMenuOpen(false);
                    startRun(
                      gameStateRef.current.level,
                      levelStartScoreRef.current,
                    );
                  }}
                  className="min-h-[48px] px-2 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap">
                  <RotateCw size={14} className="text-amber-300 shrink-0" />
                  Try Again
                </button>

                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsGameMenuOpen(false);
                    setIsHowToPlayOpen(false);
                    setIsSettingsOpen(false);
                    setGameState((prev) => ({...prev, status: 'START'}));
                  }}
                  className="min-h-[48px] px-2 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap">
                  <Home size={14} className="text-rose-300 shrink-0" />
                  Quit to Menu
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const nextMuted = gameAudio.toggleMute();
                    setSfxMuted(nextMuted);
                    if (!nextMuted) gameAudio.playCrispClick();
                  }}
                  className="min-h-[48px] px-2 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap">
                  {sfxMuted ? (
                    <VolumeX size={14} className="text-rose-400 shrink-0" />
                  ) : (
                    <Volume2 size={14} className="text-emerald-400 shrink-0" />
                  )}
                  SFX: {sfxMuted ? 'Off' : 'On'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsMusicMuted((prev) => !prev);
                  }}
                  className="min-h-[48px] px-2 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap">
                  {isMusicMuted ? (
                    <VolumeX size={14} className="text-rose-400 shrink-0" />
                  ) : (
                    <Volume2 size={14} className="text-sky-400 shrink-0" />
                  )}
                  Music: {isMusicMuted ? 'Off' : 'On'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setAssistOn((prev) => !prev);
                  }}
                  className={`min-h-[48px] px-2 py-2 rounded-xl border font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    assistOn
                      ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                      : 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-white'
                  }`}>
                  <Sparkles
                    size={14}
                    className={
                      assistOn
                        ? 'text-sky-300 shrink-0'
                        : 'text-slate-400 shrink-0'
                    }
                  />
                  Assist: {assistOn ? 'On' : 'Off'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsHowToPlayOpen(true);
                  }}
                  className="min-h-[48px] px-2 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap">
                  <HelpCircle size={14} className="text-amber-300 shrink-0" />
                  How to Play
                </button>
              </div>
            </div>
          </MenuOverlay>
        )}

        {/* HOW TO PLAY MODAL (Renders above Start Menu or Game Menu at zIndex 60) */}
        {isHowToPlayOpen && (
          <MenuOverlay tone="neutral" zIndex={60}>
            <div className="w-full max-w-sm max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col bg-slate-900 border-2 border-emerald-400/80 rounded-2xl p-4 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-2 shadow-2xl">
              <h2 className="text-2xl [@media(max-height:450px)]:text-xl font-black text-emerald-300 text-center">
                How to Play
              </h2>

              <div className="flex flex-col gap-2 text-xs sm:text-sm text-slate-200 leading-relaxed">
                <div className="p-2.5 rounded-xl bg-slate-950/90 border border-slate-800">
                  <span className="font-bold text-amber-300">Goal: </span>
                  Read the equation on the overhead highway sign, calculate the
                  answer, and steer into the matching Answer Gate lane before
                  passing through.
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950/90 border border-slate-800">
                  <span className="font-bold text-sky-300">Controls: </span>
                  Tap any lane or swipe left/right anywhere on the road. On
                  keyboard or D-Pad, press A / D or Left / Right Arrows (or keys
                  1–3). Press P or Esc to pause, M to mute.
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950/90 border border-slate-800">
                  <span className="font-bold text-emerald-300">
                    Streaks & Lives:{' '}
                  </span>
                  Consecutive correct gates boost your combo multiplier and
                  speed! Wrong gates cost 1 of {maxLives} lives and reveal the
                  right answer.
                </div>
              </div>

              <button
                type="button"
                autoFocus
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsHowToPlayOpen(false);
                }}
                className="w-full min-h-[48px] rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-base cursor-pointer">
                Close
              </button>
            </div>
          </MenuOverlay>
        )}

        {/* GAME OVER OVERLAY */}
        {gameState.status === 'GAME_OVER' && (
          <MenuOverlay tone="danger" zIndex={40}>
            <div className="w-full max-w-sm max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-slate-900 border-2 border-rose-500/80 rounded-2xl p-4 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
              <div className="flex flex-col items-center text-center">
                <h1 className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl leading-tight font-black text-rose-400">
                  GAME OVER
                </h1>
                {runStats.newBest && gameState.score > 0 && (
                  <span className="mt-1 px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300 text-amber-300 text-xs font-black tracking-wide">
                    NEW PERSONAL BEST!
                  </span>
                )}
              </div>

              {/* Run Summary Grid */}
              <div className="w-full grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl bg-slate-950/90 border border-slate-800 flex flex-col items-center">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                    Final Score
                  </span>
                  <span className="text-lg sm:text-xl font-black text-amber-300">
                    {gameState.score}
                  </span>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-950/90 border border-slate-800 flex flex-col items-center">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                    Best Score
                  </span>
                  <span className="text-lg sm:text-xl font-black text-sky-300">
                    {bestScore}
                  </span>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-950/90 border border-slate-800 flex flex-col items-center">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                    Accuracy
                  </span>
                  <span className="text-lg sm:text-xl font-black text-emerald-300">
                    {accuracyPct}%
                  </span>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-950/90 border border-slate-800 flex flex-col items-center">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                    Solved / Streak
                  </span>
                  <span className="text-lg sm:text-xl font-black text-white">
                    {runStats.solved} / {runStats.longestStreak}x
                  </span>
                </div>
              </div>

              <div className="w-full grid grid-cols-1 gap-2">
                <button
                  type="button"
                  autoFocus
                  data-testid="start-button"
                  onClick={initGame}
                  className="w-full min-h-[48px] px-5 py-2.5 rounded-xl bg-gradient-to-b from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-black text-base border-b-4 border-amber-700 flex items-center justify-center gap-2 cursor-pointer">
                  <RotateCw size={18} />
                  PLAY AGAIN
                </button>

                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setGameState((prev) => ({...prev, status: 'START'}));
                  }}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold text-sm sm:text-base flex items-center justify-center gap-2 cursor-pointer">
                  <Home size={18} />
                  Main Menu
                </button>
              </div>
            </div>
          </MenuOverlay>
        )}

        {/* VICTORY OVERLAY (Preserved for lifecycle completeness) */}
        {gameState.status === 'VICTORY' && (
          <MenuOverlay tone="victory" zIndex={40}>
            <div className="w-full max-w-sm max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-slate-900 border-2 border-emerald-400 rounded-2xl p-4 [@media(max-height:450px)]:p-3 gap-3 shadow-2xl">
              <h1 className="text-3xl font-black text-emerald-300">VICTORY!</h1>
              <p className="text-lg font-bold text-white">
                Final Score: {gameState.score}
              </p>
              <button
                type="button"
                autoFocus
                data-testid="start-button"
                onClick={resetGame}
                className="w-full min-h-[48px] px-5 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-base flex items-center justify-center gap-2 cursor-pointer">
                <RotateCw size={18} />
                PLAY AGAIN
              </button>
            </div>
          </MenuOverlay>
        )}
      </div>

      {/* MOBILE LANDSCAPE PORTRAIT-ONLY BLOCKER (Touch/Mobile devices in landscape only — never shown on desktop) */}
      {isMobileLandscape && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Portrait Mode Only"
          className="fixed inset-0 z-[80] bg-slate-950/95 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border-2 border-amber-400/80 p-5 flex flex-col items-center text-center gap-3 shadow-2xl">
            <div className="w-14 h-14 rounded-2xl bg-amber-400/15 border border-amber-400/50 flex items-center justify-center text-amber-300">
              <svg
                width="34"
                height="34"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true">
                <rect x="6" y="2" width="12" height="20" rx="2.5" />
                <line x1="10" y1="18" x2="14" y2="18" />
              </svg>
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-amber-300 leading-tight">
              Portrait Mode Only
            </h2>
            <p className="text-sm text-slate-200 max-w-xs leading-snug">
              Please rotate your device vertically to continue playing Digit
              Drive.
            </p>
          </div>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
