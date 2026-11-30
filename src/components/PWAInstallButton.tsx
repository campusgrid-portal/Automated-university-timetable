import React, { useState } from 'react';
import { Download, Loader2, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'hero';
}

function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent || '');
}

function shouldLaunchInAndroidChrome(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (!/Android/i.test(ua)) return false;
  return /; wv\)|GSA\/|FBAN|FBAV|Instagram|WhatsApp|Telegram|Snapchat|Line\/|MicroMessenger|BytedanceWebview|TikTok|MiuiBrowser|UCBrowser/i.test(
    ua
  );
}

function getAndroidChromeIntentUrl(): string {
  if (typeof window === 'undefined') return '#';
  const target = window.location.href.replace(/^https?:\/\//i, '');
  return `intent://${target}#Intent;scheme=https;package=com.android.chrome;end`;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, waitForPromptAndInstall } = usePWAInstall();
  const [isPreparing, setIsPreparing] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const isInIframe =
    typeof window !== 'undefined' &&
    (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();

  const handleDirectClick = async () => {
    if (isPreparing) return;

    const activePrompt =
      typeof window !== 'undefined'
        ? ((window.deferredPrompt || window.__cgDeferredPrompt) as
            | { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
            | null
            | undefined)
        : null;

    if (activePrompt) {
      setIsPreparing(true);
      try {
        await waitForPromptAndInstall(0, () => setIsPreparing(false));
      } finally {
        setIsPreparing(false);
      }
      return;
    }

    if (isIOS) {
      setShowInstallGuide(true);
      return;
    }

    if (shouldLaunchInAndroidChrome() && typeof window !== 'undefined') {
      window.location.href = getAndroidChromeIntentUrl();
      return;
    }

    setShowInstallGuide(true);
  };

  const buttonClasses =
    variant === 'hero'
      ? 'inline-flex min-h-[44px] sm:min-h-[50px] items-center justify-center gap-2 sm:gap-2.5 rounded-xl sm:rounded-2xl border-2 border-[#2563EB]/30 bg-white px-4 sm:px-6 py-2.5 sm:py-3 text-xs sm:text-sm font-extrabold tracking-wide text-[#1E1B4B] shadow-lg shadow-indigo-900/10 transition-all hover:-translate-y-0.5 hover:border-[#2563EB] hover:bg-indigo-50/70 whitespace-nowrap cursor-pointer'
      : 'inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#D97706] border border-amber-400/40 px-2.5 sm:px-3 py-1.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#B45309] whitespace-nowrap shrink-0 cursor-pointer';

  const label = isPreparing
    ? 'Opening...'
    : variant === 'hero'
    ? 'Install Mobile App'
    : 'Install App';

  return (
    <>
      {isInIframe && typeof window !== 'undefined' ? (
        <a
          href={window.location.href}
          target="_blank"
          rel="noopener noreferrer"
          title="Open in Browser to Install Mobile App"
          className={buttonClasses}
        >
          {variant === 'hero' && <Smartphone className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />}
          {variant === 'header' && <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
          <span>{label}</span>
          {variant === 'hero' && <Download className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />}
        </a>
      ) : (
        <button
          type="button"
          onClick={handleDirectClick}
          disabled={isPreparing}
          title={
            isInstallable
              ? 'Install Mobile & Desktop App'
              : 'Install Offline Mobile & Desktop App'
          }
          className={buttonClasses}
        >
          {isPreparing ? (
            <Loader2
              className={`h-4 w-4 animate-spin ${variant === 'hero' ? 'text-[#2563EB]' : 'text-white'}`}
              aria-hidden="true"
            />
          ) : (
            <>
              {variant === 'hero' && (
                <Smartphone className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
              )}
              {variant === 'header' && (
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
            </>
          )}
          <span>{label}</span>
          {variant === 'hero' && !isPreparing && (
            <Download className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
          )}
        </button>
      )}

      {showInstallGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl shadow-slate-900/20 text-left">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0F294A] text-white shrink-0">
                  <Smartphone className="h-4 w-4" aria-hidden="true" />
                </span>
                <h3
                  id="pwa-install-title"
                  className="font-display text-lg font-extrabold text-[#0F294A]"
                >
                  {isIOS ? 'Install on iPhone / iPad' : 'Install as App'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#0F294A] cursor-pointer"
                aria-label="Close install instructions"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <p className="mt-4 text-sm leading-relaxed text-slate-600">
                1. Open this link in <strong className="font-bold text-[#0F294A]">Safari</strong>.
                <br />
                2. Tap the <strong className="font-bold text-[#0F294A]">Share</strong> icon and select{' '}
                <strong className="font-bold text-[#0F294A]">Add to Home Screen</strong>.
              </p>
            ) : (
              <div className="mt-4 space-y-2.5 text-sm leading-relaxed text-slate-600">
                <p>
                  <strong className="font-bold text-[#0F294A]">Android (Chrome):</strong> Tap the{' '}
                  <strong className="font-bold text-[#0F294A]">⋮ menu</strong> in the top-right and choose{' '}
                  <strong className="font-bold text-[#0F294A]">Install app</strong> or{' '}
                  <strong className="font-bold text-[#0F294A]">Add to Home screen</strong>.
                </p>
                <p>
                  <strong className="font-bold text-[#0F294A]">Desktop (Chrome / Edge):</strong> Click the install icon in the browser address bar to run offline as a standalone app.
                </p>
              </div>
            )}

            <div className="mt-5 flex flex-col gap-2">
              {!isIOS && isAndroidDevice() && (
                <a
                  href={getAndroidChromeIntentUrl()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#1E40AF]"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Open in Chrome to Install</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                className="w-full rounded-xl bg-[#0F294A] py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#1D4ED8] cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
