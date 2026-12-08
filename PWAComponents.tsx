import {Download, Share, WifiOff, X} from 'lucide-react';
import React, {useState} from 'react';
import {useOnlineStatus, usePWAInstall} from './usePWAInstall';
import {gameAudio} from './utils/helper';

export const PWAInstallButton: React.FC<{className?: string}> = ({
  className = '',
}) => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          gameAudio.playCrispClick();
          void install();
        }}
        className={`w-full min-h-[44px] px-3 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/70 text-sky-200 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer ${className}`}>
        <Download size={16} className="text-sky-300 shrink-0" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => {
            gameAudio.playCrispClick();
            setShowIOSGuide(true);
          }}
          className={`w-full min-h-[44px] px-3 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/70 text-sky-200 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer ${className}`}>
          <Download size={16} className="text-sky-300 shrink-0" />
          <span>Install on iOS</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Install Digit Drive on iOS"
            data-playground-modal="true"
            className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl bg-slate-900 border-2 border-sky-400/80 p-5 shadow-2xl flex flex-col gap-3 text-left">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg font-black text-sky-300">
                  Install Digit Drive
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setShowIOSGuide(false);
                  }}
                  aria-label="Close Install Guide"
                  className="min-w-[36px] min-h-[36px] rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white flex items-center justify-center cursor-pointer">
                  <X size={16} />
                </button>
              </div>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                1. Tap the{' '}
                <span className="inline-flex items-center gap-1 font-bold text-sky-300">
                  <Share size={14} /> Share
                </span>{' '}
                button in Safari&apos;s toolbar.
                <br />
                2. Scroll down and tap{' '}
                <strong className="text-amber-300">Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setShowIOSGuide(false);
                }}
                className="w-full min-h-[44px] rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-black text-sm cursor-pointer">
                Got It
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-3 left-3 z-[65] pointer-events-none flex items-center gap-2 rounded-full bg-amber-500/95 border border-amber-200/80 px-3 py-1.5 text-xs font-bold text-slate-950 shadow-lg">
      <WifiOff size={13} className="shrink-0" />
      <span>Offline Mode — Playing from cache</span>
    </div>
  );
};
