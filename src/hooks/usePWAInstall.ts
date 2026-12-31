import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type BrowserPlatform =
  | 'ios-safari'
  | 'ios-other'
  | 'android-chrome'
  | 'desktop-chromium'
  | 'desktop-safari'
  | 'firefox'
  | 'other';

const DISMISS_KEY = 'seichan_pwa_banner_dismissed_until';
const DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function detectPlatform(): BrowserPlatform {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent.toLowerCase();
  const isIPadOS =
    navigator.platform === 'MacIntel' &&
    typeof navigator.maxTouchPoints === 'number' &&
    navigator.maxTouchPoints > 1;
  const isIOS = /iphone|ipad|ipod/.test(ua) || isIPadOS;
  const isAndroid = /android/.test(ua);
  const isSafari = /safari/.test(ua) && !/chrome|crios|fxios|edg|opr/.test(ua);
  const isFirefox = /firefox|fxios/.test(ua);
  const isChromium = /chrome|chromium|edg|opr|brave/.test(ua);

  if (isIOS) return isSafari ? 'ios-safari' : 'ios-other';
  if (isAndroid) return isFirefox ? 'firefox' : 'android-chrome';
  if (isChromium) return 'desktop-chromium';
  if (isSafari) return 'desktop-safari';
  if (isFirefox) return 'firefox';
  return 'other';
}

function checkIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function checkIsEmbedded(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => checkIsStandalone());
  const [platform] = useState<BrowserPlatform>(() => detectPlatform());
  const [isEmbedded] = useState<boolean>(() => checkIsEmbedded());
  const [guideOpen, setGuideOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem(DISMISS_KEY);
      if (!raw) return false;
      return Number(raw) > Date.now();
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const media = window.matchMedia('(display-mode: standalone)');
    const onDisplayModeChange = () => setIsInstalled(checkIsStandalone());
    media.addEventListener?.('change', onDisplayModeChange);

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setGuideOpen(false);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      media.removeEventListener?.('change', onDisplayModeChange);
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const dismissBanner = useCallback(() => {
    setBannerDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now() + DISMISS_TTL_MS));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const triggerInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'guide'> => {
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === 'accepted') {
          setIsInstalled(true);
          setDeferredPrompt(null);
          return 'accepted';
        }
        return 'dismissed';
      } catch {
        setGuideOpen(true);
        return 'guide';
      }
    }
    setGuideOpen(true);
    return 'guide';
  }, [deferredPrompt]);

  const isIOS = platform === 'ios-safari' || platform === 'ios-other';
  const isInstallable = Boolean(deferredPrompt);

  return {
    isInstalled,
    isInstallable,
    isIOS,
    isEmbedded,
    platform,
    guideOpen,
    setGuideOpen,
    bannerDismissed,
    dismissBanner,
    triggerInstall,
  };
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}
