import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  MonitorDown,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import type { BrowserPlatform } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/usePWAInstall';

interface InstallController {
  isInstalled: boolean;
  isInstallable: boolean;
  isIOS: boolean;
  isEmbedded: boolean;
  platform: BrowserPlatform;
  guideOpen: boolean;
  setGuideOpen: (open: boolean) => void;
  bannerDismissed: boolean;
  dismissBanner: () => void;
  triggerInstall: () => Promise<'accepted' | 'dismissed' | 'guide'>;
}

export function PWAInstallButton({
  pwa,
  variant = 'header',
  onAfterClick,
  onNotify,
}: {
  pwa: InstallController;
  variant?: 'header' | 'icon' | 'menu';
  onAfterClick?: () => void;
  onNotify?: (msg: string, tone?: 'info' | 'error') => void;
}) {
  if (pwa.isInstalled) return null;

  const handleClick = async () => {
    const result = await pwa.triggerInstall();
    if (result === 'accepted') {
      onNotify?.('Seichan installed to your device.');
    }
    onAfterClick?.();
  };

  if (variant === 'icon') {
    return (
      <button
        type="button"
        onClick={handleClick}
        aria-label="Install Seichan app"
        title={pwa.isInstallable ? 'Install Seichan app' : 'How to install Seichan'}
        className="md:hidden min-w-[44px] min-h-[44px] flex items-center justify-center text-[var(--accent-bg)] hover:bg-[var(--bg-surface-alt)] cursor-pointer"
      >
        <Download className="w-[18px] h-[18px]" />
      </button>
    );
  }

  if (variant === 'menu') {
    return (
      <button
        type="button"
        onClick={handleClick}
        className="w-full flex items-center gap-3 px-4 min-h-[48px] text-[14px] text-left font-medium text-[var(--text-subject)] hover:bg-[var(--bg-surface-alt)] cursor-pointer"
      >
        <Download className="w-4 h-4 shrink-0" />
        <span className="flex-1">
          {pwa.isInstallable ? 'Install Seichan App' : 'Install App (Guide)'}
        </span>
        <span className="text-[11px] font-mono-tabular px-1.5 py-0.5 border border-[var(--border-hairline)] text-[var(--text-muted)]">
          PWA
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-[12.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
        pwa.isInstallable
          ? 'bg-[var(--accent-bg)] text-[var(--accent-fg)] border-transparent hover:bg-[var(--accent-hover)]'
          : 'bg-[var(--bg-input)] text-[var(--text-subject)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
      }`}
      title={
        pwa.isInstallable
          ? 'Install Seichan for fast full-screen access'
          : 'Open Seichan installation guide'
      }
    >
      <Download className="w-3.5 h-3.5" />
      <span>{pwa.isInstallable ? 'Install App' : 'Install'}</span>
    </button>
  );
}

export function PWAInstallBanner({
  pwa,
  onNotify,
}: {
  pwa: InstallController;
  onNotify?: (msg: string, tone?: 'info' | 'error') => void;
}) {
  if (pwa.isInstalled || pwa.bannerDismissed) return null;

  // Show the banner automatically when one-tap install is ready OR on iOS/Android
  const shouldShow =
    pwa.isInstallable ||
    pwa.isIOS ||
    pwa.platform === 'android-chrome';
  if (!shouldShow) return null;

  const handleInstall = async () => {
    const result = await pwa.triggerInstall();
    if (result === 'accepted') {
      onNotify?.('Seichan installed to your home screen.');
    }
  };

  return (
    <aside
      aria-label="Install Seichan app"
      className="fixed bottom-3 left-3 right-3 sm:left-auto sm:right-4 sm:bottom-4 sm:max-w-[380px] z-40 border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-lg p-3 flex items-center gap-3"
    >
      <img
        src="/pwa-192x192.png"
        alt="Seichan icon"
        width={42}
        height={42}
        className="w-[42px] h-[42px] shrink-0 border border-[var(--border-hairline)]"
      />
      <div className="min-w-0 flex-1">
        <div className="text-[13.5px] font-semibold text-[var(--text-primary)] leading-tight">
          Install Seichan
        </div>
        <div className="text-[11.5px] text-[var(--text-muted)] leading-snug mt-0.5">
          {pwa.isInstallable
            ? 'One tap for full-screen galleries & offline browsing.'
            : 'Add to your home screen for full-screen speed.'}
        </div>
      </div>
      <button
        type="button"
        onClick={handleInstall}
        className="shrink-0 min-h-[36px] px-3 text-[12.5px] font-semibold bg-[var(--accent-bg)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] cursor-pointer whitespace-nowrap"
      >
        {pwa.isInstallable ? 'Install' : 'How'}
      </button>
      <button
        type="button"
        onClick={pwa.dismissBanner}
        aria-label="Dismiss install banner"
        className="shrink-0 p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </aside>
  );
}

export function PWAInstallGuideModal({
  pwa,
  onNotify,
}: {
  pwa: InstallController;
  onNotify?: (msg: string, tone?: 'info' | 'error') => void;
}) {
  const [copied, setCopied] = useState(false);

  if (!pwa.guideOpen || pwa.isInstalled) return null;

  const appUrl =
    typeof window !== 'undefined' ? window.location.origin + '/' : '/';

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopied(true);
      onNotify?.('App link copied to clipboard.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify?.('Could not copy automatically — copy the address bar URL.', 'error');
    }
  };

  const renderSteps = () => {
    if (pwa.platform === 'ios-safari') {
      return (
        <ol className="space-y-3 text-[13.5px] text-[var(--text-primary)] m-0 pl-0 list-none">
          <li className="flex items-start gap-3">
            <span className="shrink-0 w-6 h-6 flex items-center justify-center bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] font-mono-tabular text-[12px] font-semibold">
              1
            </span>
            <div className="pt-0.5 leading-snug">
              Tap the <strong className="inline-flex items-center gap-1"><Share className="w-3.5 h-3.5" /> Share</strong> button in Safari&apos;s toolbar.
            </div>
          </li>
          <li className="flex items-start gap-3">
            <span className="shrink-0 w-6 h-6 flex items-center justify-center bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] font-mono-tabular text-[12px] font-semibold">
              2
            </span>
            <div className="pt-0.5 leading-snug">
              Scroll down and tap <strong className="inline-flex items-center gap-1"><PlusSquare className="w-3.5 h-3.5" /> Add to Home Screen</strong>.
            </div>
          </li>
          <li className="flex items-start gap-3">
            <span className="shrink-0 w-6 h-6 flex items-center justify-center bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] font-mono-tabular text-[12px] font-semibold">
              3
            </span>
            <div className="pt-0.5 leading-snug">
              Tap <strong>Add</strong> in the top-right corner to launch Seichan full-screen.
            </div>
          </li>
        </ol>
      );
    }

    if (pwa.platform === 'ios-other') {
      return (
        <div className="space-y-3 text-[13.5px] text-[var(--text-primary)]">
          <p className="m-0 leading-relaxed text-[var(--text-muted)]">
            On iPhone and iPad, Safari handles home screen installation best.
          </p>
          <ol className="space-y-2.5 m-0 pl-0 list-none">
            <li className="flex items-start gap-3">
              <span className="shrink-0 w-6 h-6 flex items-center justify-center bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] font-mono-tabular text-[12px] font-semibold">
                1
              </span>
              <span className="pt-0.5">Copy the app link below and open it in <strong>Safari</strong>.</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="shrink-0 w-6 h-6 flex items-center justify-center bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] font-mono-tabular text-[12px] font-semibold">
                2
              </span>
              <span className="pt-0.5">
                Tap <strong>Share</strong> → <strong>Add to Home Screen</strong>.
              </span>
            </li>
          </ol>
        </div>
      );
    }

    if (pwa.platform === 'android-chrome') {
      return (
        <ol className="space-y-3 text-[13.5px] text-[var(--text-primary)] m-0 pl-0 list-none">
          <li className="flex items-start gap-3">
            <span className="shrink-0 w-6 h-6 flex items-center justify-center bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] font-mono-tabular text-[12px] font-semibold">
              1
            </span>
            <div className="pt-0.5 leading-snug">
              Tap the <strong className="inline-flex items-center gap-0.5"><MoreVertical className="w-3.5 h-3.5" /> menu</strong> in your browser&apos;s top corner.
            </div>
          </li>
          <li className="flex items-start gap-3">
            <span className="shrink-0 w-6 h-6 flex items-center justify-center bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] font-mono-tabular text-[12px] font-semibold">
              2
            </span>
            <div className="pt-0.5 leading-snug">
              Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
            </div>
          </li>
        </ol>
      );
    }

    if (pwa.platform === 'desktop-safari') {
      return (
        <ol className="space-y-3 text-[13.5px] text-[var(--text-primary)] m-0 pl-0 list-none">
          <li className="flex items-start gap-3">
            <span className="shrink-0 w-6 h-6 flex items-center justify-center bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] font-mono-tabular text-[12px] font-semibold">
              1
            </span>
            <span className="pt-0.5">
              In Safari&apos;s menu bar, choose <strong>File</strong> → <strong>Add to Dock</strong>.
            </span>
          </li>
          <li className="flex items-start gap-3">
            <span className="shrink-0 w-6 h-6 flex items-center justify-center bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] font-mono-tabular text-[12px] font-semibold">
              2
            </span>
            <span className="pt-0.5">Click <strong>Add</strong> to keep Seichan in your Dock.</span>
          </li>
        </ol>
      );
    }

    if (pwa.platform === 'firefox') {
      return (
        <ol className="space-y-3 text-[13.5px] text-[var(--text-primary)] m-0 pl-0 list-none">
          <li className="flex items-start gap-3">
            <span className="shrink-0 w-6 h-6 flex items-center justify-center bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] font-mono-tabular text-[12px] font-semibold">
              1
            </span>
            <span className="pt-0.5">
              On Android Firefox, tap the <strong>⋮ menu</strong> → <strong>Install</strong>.
            </span>
          </li>
          <li className="flex items-start gap-3">
            <span className="shrink-0 w-6 h-6 flex items-center justify-center bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] font-mono-tabular text-[12px] font-semibold">
              2
            </span>
            <span className="pt-0.5">
              On desktop, open the link below in Chrome, Edge, or Brave for one-click app install.
            </span>
          </li>
        </ol>
      );
    }

    return (
      <ol className="space-y-3 text-[13.5px] text-[var(--text-primary)] m-0 pl-0 list-none">
        <li className="flex items-start gap-3">
          <span className="shrink-0 w-6 h-6 flex items-center justify-center bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] font-mono-tabular text-[12px] font-semibold">
            1
          </span>
          <div className="pt-0.5 leading-snug">
            Look for the <strong className="inline-flex items-center gap-1"><MonitorDown className="w-3.5 h-3.5" /> Install</strong> icon at the right edge of your browser&apos;s address bar.
          </div>
        </li>
        <li className="flex items-start gap-3">
          <span className="shrink-0 w-6 h-6 flex items-center justify-center bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] font-mono-tabular text-[12px] font-semibold">
            2
          </span>
          <div className="pt-0.5 leading-snug">
            Or open the browser menu (<strong>⋮</strong>) → <strong>Cast, save, and share</strong> → <strong>Install Seichan</strong>.
          </div>
        </li>
      </ol>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
      onClick={() => pwa.setGuideOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label="Install Seichan app"
    >
      <div
        className="w-full max-w-[420px] border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 bg-[var(--bg-header)] border-b border-[var(--border-hairline)]">
          <img
            src="/pwa-192x192.png"
            alt="Seichan"
            width={36}
            height={36}
            className="w-9 h-9 border border-[var(--border-hairline)] shrink-0"
          />
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-bold text-[var(--text-subject)] m-0">
              Install Seichan
            </h2>
            <div className="text-[12px] text-[var(--text-muted)]">
              Standalone window · Offline archive · Fast galleries
            </div>
          </div>
          <button
            type="button"
            onClick={() => pwa.setGuideOpen(false)}
            aria-label="Close install guide"
            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {pwa.isEmbedded && (
            <div className="p-2.5 text-[12.5px] bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] text-[var(--text-primary)] flex items-start gap-2">
              <Smartphone className="w-4 h-4 shrink-0 mt-0.5 text-[var(--text-subject)]" />
              <span>
                Browsers pause 1-tap install inside embedded previews. Open Seichan in its own tab to install in one click.
              </span>
            </div>
          )}

          {pwa.isInstallable ? (
            <div className="space-y-3">
              <p className="text-[13.5px] text-[var(--text-primary)] m-0 leading-relaxed">
                Ready to install directly to your home screen or desktop. No app store required.
              </p>
              <button
                type="button"
                onClick={async () => {
                  const res = await pwa.triggerInstall();
                  if (res === 'accepted') {
                    onNotify?.('Seichan installed to your device.');
                  }
                }}
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 text-[13.5px] font-semibold bg-[var(--accent-bg)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Install Seichan Now
              </button>
            </div>
          ) : (
            renderSteps()
          )}

          <div className="pt-2 border-t border-[var(--border-hairline)] flex flex-wrap gap-2">
            {pwa.isEmbedded && (
              <a
                href={appUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 text-[12.5px] font-semibold bg-[var(--accent-bg)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] no-underline whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open Standalone Tab
              </a>
            )}
            <button
              type="button"
              onClick={copyLink}
              className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 text-[12.5px] font-medium bg-[var(--bg-input)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy App Link'}
            </button>
            <button
              type="button"
              onClick={() => pwa.setGuideOpen(false)}
              className="min-h-[38px] px-3 text-[12.5px] font-medium bg-[var(--bg-input)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] text-[var(--text-primary)] cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 px-3 py-2 text-[12px] font-medium border border-[var(--text-warn)] bg-[var(--bg-surface)] text-[var(--text-warn)] shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline — browsing cached content</span>
    </div>
  );
}
