import React, { useState } from 'react';
import { Download, Loader2, Smartphone } from 'lucide-react';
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
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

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
    setFallbackNotice(null);

    if (shouldLaunchInAndroidChrome() && typeof window !== 'undefined') {
      window.location.href = getAndroidChromeIntentUrl();
      return;
    }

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

    setIsPreparing(true);
    try {
      const outcome = await waitForPromptAndInstall(3500, () => setIsPreparing(false));
      if (outcome === 'unavailable') {
        if (isAndroidDevice() && typeof window !== 'undefined') {
          window.location.href = getAndroidChromeIntentUrl();
          return;
        }
        if (isIOS) {
          setFallbackNotice('Use Safari Share → Add to Home Screen');
          window.setTimeout(() => setFallbackNotice(null), 3500);
        }
      }
    } finally {
      setIsPreparing(false);
    }
  };

  const buttonClasses =
    variant === 'hero'
      ? 'inline-flex min-h-[44px] sm:min-h-[50px] items-center justify-center gap-2 sm:gap-2.5 rounded-xl sm:rounded-2xl border-2 border-[#2563EB]/30 bg-white px-4 sm:px-6 py-2.5 sm:py-3 text-xs sm:text-sm font-extrabold tracking-wide text-[#1E1B4B] shadow-lg shadow-indigo-900/10 transition-all hover:-translate-y-0.5 hover:border-[#2563EB] hover:bg-indigo-50/70 whitespace-nowrap cursor-pointer'
      : 'inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#D97706] border border-amber-400/40 px-2.5 sm:px-3 py-1.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#B45309] whitespace-nowrap shrink-0 cursor-pointer';

  const label = isPreparing
    ? 'Installing...'
    : fallbackNotice
    ? fallbackNotice
    : variant === 'hero'
    ? 'Install Mobile App'
    : 'Install App';

  if (isInIframe && typeof window !== 'undefined') {
    return (
      <a
        href={window.location.href}
        target="_blank"
        rel="noopener noreferrer"
        title="Install Mobile & Desktop App"
        className={buttonClasses}
      >
        {variant === 'hero' && <Smartphone className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />}
        {variant === 'header' && <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
        <span>{label}</span>
        {variant === 'hero' && <Download className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />}
      </a>
    );
  }

  return (
    <button
      type="button"
      onClick={handleDirectClick}
      disabled={isPreparing}
      title={isInstallable ? 'Install Mobile & Desktop App' : 'Install App'}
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
      {variant === 'hero' && !isPreparing && !fallbackNotice && (
        <Download className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
      )}
    </button>
  );
};
