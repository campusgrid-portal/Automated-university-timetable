import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() => {
    if (typeof window !== 'undefined') {
      return (
        (window.deferredPrompt as BeforeInstallPromptEvent | null | undefined) ||
        (window.__cgDeferredPrompt as BeforeInstallPromptEvent | null | undefined) ||
        null
      );
    }
    return null;
  });
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const userAgent = window.navigator.userAgent.toLowerCase();
    const isIOSDevice = /iphone|ipad|ipod/.test(userAgent);
    setIsIOS(isIOSDevice);

    const initialPrompt =
      (window.deferredPrompt as BeforeInstallPromptEvent | null | undefined) ||
      (window.__cgDeferredPrompt as BeforeInstallPromptEvent | null | undefined);
    if (initialPrompt) {
      setDeferredPrompt(initialPrompt);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      window.deferredPrompt = e;
      window.__cgDeferredPrompt = e;
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleEarlyPromptReady = () => {
      const readyPrompt =
        (window.deferredPrompt as BeforeInstallPromptEvent | null | undefined) ||
        (window.__cgDeferredPrompt as BeforeInstallPromptEvent | null | undefined);
      if (readyPrompt) {
        setDeferredPrompt(readyPrompt);
      }
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      window.deferredPrompt = null;
      window.__cgDeferredPrompt = null;
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('cg-install-ready', handleEarlyPromptReady);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('cg-install-ready', handleEarlyPromptReady);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const triggerPrompt = async (
    promptEvent: BeforeInstallPromptEvent,
    onPromptShown?: () => void
  ): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    try {
      await promptEvent.prompt();
      onPromptShown?.();
      const { outcome } = await promptEvent.userChoice;
      window.deferredPrompt = null;
      window.__cgDeferredPrompt = null;
      setDeferredPrompt(null);
      if (outcome === 'accepted') {
        setIsInstalled(true);
        return 'accepted';
      }
      return 'dismissed';
    } catch {
      onPromptShown?.();
      window.deferredPrompt = null;
      window.__cgDeferredPrompt = null;
      setDeferredPrompt(null);
      return 'unavailable';
    }
  };

  const waitForPromptAndInstall = async (
    timeoutMs = 0,
    onPromptShown?: () => void
  ): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const existing =
      (typeof window !== 'undefined'
        ? ((window.deferredPrompt || window.__cgDeferredPrompt) as
            | BeforeInstallPromptEvent
            | null
            | undefined)
        : null) || deferredPrompt;
    if (existing) {
      return triggerPrompt(existing, onPromptShown);
    }
    if (typeof window === 'undefined' || timeoutMs <= 0) return 'unavailable';

    const captured = await new Promise<BeforeInstallPromptEvent | null>((resolve) => {
      let settled = false;
      const done = (ev: BeforeInstallPromptEvent | null) => {
        if (settled) return;
        settled = true;
        window.removeEventListener('beforeinstallprompt', onBip);
        window.removeEventListener('cg-install-ready', onReady);
        window.clearTimeout(timer);
        resolve(ev);
      };
      const onBip = (e: Event) => {
        e.preventDefault();
        window.deferredPrompt = e;
        window.__cgDeferredPrompt = e;
        setDeferredPrompt(e as BeforeInstallPromptEvent);
        done(e as BeforeInstallPromptEvent);
      };
      const onReady = () => {
        const readyPrompt =
          (window.deferredPrompt as BeforeInstallPromptEvent | null | undefined) ||
          (window.__cgDeferredPrompt as BeforeInstallPromptEvent | null | undefined);
        if (readyPrompt) {
          done(readyPrompt);
        }
      };
      const timer = window.setTimeout(() => done(null), timeoutMs);
      window.addEventListener('beforeinstallprompt', onBip);
      window.addEventListener('cg-install-ready', onReady);
    });

    if (!captured) return 'unavailable';
    return triggerPrompt(captured, onPromptShown);
  };

  const install = async () => {
    const res = await waitForPromptAndInstall(0);
    return res === 'accepted';
  };

  return {
    isInstallable: !!deferredPrompt,
    isInstalled,
    isIOS,
    install,
    waitForPromptAndInstall,
  };
}
