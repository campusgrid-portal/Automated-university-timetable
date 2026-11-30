import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() => {
    if (typeof window !== 'undefined' && window.__cgDeferredPrompt) {
      return window.__cgDeferredPrompt as BeforeInstallPromptEvent;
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

    if (window.__cgDeferredPrompt) {
      setDeferredPrompt(window.__cgDeferredPrompt as BeforeInstallPromptEvent);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      window.__cgDeferredPrompt = e;
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleEarlyPromptReady = () => {
      if (window.__cgDeferredPrompt) {
        setDeferredPrompt(window.__cgDeferredPrompt as BeforeInstallPromptEvent);
      }
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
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
      window.__cgDeferredPrompt = null;
      setDeferredPrompt(null);
      if (outcome === 'accepted') {
        setIsInstalled(true);
        return 'accepted';
      }
      return 'dismissed';
    } catch {
      onPromptShown?.();
      window.__cgDeferredPrompt = null;
      setDeferredPrompt(null);
      return 'unavailable';
    }
  };

  const waitForPromptAndInstall = async (
    timeoutMs = 3000,
    onPromptShown?: () => void
  ): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const existing =
      deferredPrompt ||
      (typeof window !== 'undefined'
        ? (window.__cgDeferredPrompt as BeforeInstallPromptEvent | null | undefined)
        : null);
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
        window.__cgDeferredPrompt = e;
        setDeferredPrompt(e as BeforeInstallPromptEvent);
        done(e as BeforeInstallPromptEvent);
      };
      const onReady = () => {
        if (window.__cgDeferredPrompt) {
          done(window.__cgDeferredPrompt as BeforeInstallPromptEvent);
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
