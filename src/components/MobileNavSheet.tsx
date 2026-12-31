import React, { useEffect } from 'react';
import {
  Archive,
  Bookmark,
  BookOpen,
  FileText,
  Home,
  LayoutGrid,
  Moon,
  Shield,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import type { AuthSessionUser, Board } from '../../shared/types';

interface MobileNavSheetProps {
  open: boolean;
  boards: Board[];
  activeBoardSlug: string | null;
  activePage: 'directory' | 'board' | 'thread' | 'modlog' | 'rules' | 'staff' | 'archive';
  theme: 'light' | 'dark';
  staffUser: AuthSessionUser | null;
  unreadWatched: number;
  onClose: () => void;
  onGoDirectory: () => void;
  onOpenBoard: (slug: string, view: 'index' | 'catalog') => void;
  onOpenArchive: () => void;
  onOpenWatcher: () => void;
  onOpenSettings: () => void;
  onOpenModlog: () => void;
  onOpenRules: () => void;
  onOpenStaff: () => void;
  onToggleTheme: () => void;
  installSection?: React.ReactNode;
}

export function MobileNavSheet({
  open,
  boards,
  activeBoardSlug,
  activePage,
  theme,
  staffUser,
  unreadWatched,
  onClose,
  onGoDirectory,
  onOpenBoard,
  onOpenArchive,
  onOpenWatcher,
  onOpenSettings,
  onOpenModlog,
  onOpenRules,
  onOpenStaff,
  onToggleTheme,
  installSection,
}: MobileNavSheetProps) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 md:hidden flex flex-col justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Mobile board navigation"
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close navigation menu"
        onClick={onClose}
        className="absolute inset-0 bg-black/50 backdrop-blur-[2px] cursor-pointer"
      />

      {/* Bottom Sheet */}
      <div className="relative z-10 w-full max-h-[84vh] flex flex-col rounded-t-2xl bg-[var(--bg-surface)] border-t border-[var(--border-strong)] shadow-2xl overflow-hidden">
        {/* Grab Handle + Sheet Header */}
        <div className="shrink-0 pt-2.5 pb-2 px-4 bg-[var(--bg-header)] border-b border-[var(--border-hairline)]">
          <div className="w-10 h-1 rounded-full bg-[var(--border-strong)] mx-auto mb-2.5" />
          <div className="flex items-center justify-between">
            <span className="font-display text-[16px] font-bold text-[var(--text-title)]">
              Navigate Boards
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close menu"
              className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain divide-y divide-[var(--border-hairline)]">
          {/* Boards List */}
          <section className="py-2">
            <div className="px-4 py-1.5 text-[11.5px] font-medium text-[var(--text-muted)]">
              Boards
            </div>
            <div className="divide-y divide-[var(--border-hairline)]/60">
              {boards.map((b) => {
                const isActive =
                  (activePage === 'board' || activePage === 'thread') &&
                  activeBoardSlug === b.slug;
                return (
                  <div
                    key={b.slug}
                    className={`flex items-center justify-between gap-2 px-4 py-2 min-h-[54px] ${
                      isActive ? 'bg-[var(--bg-surface-alt)]' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onOpenBoard(b.slug, 'index');
                        onClose();
                      }}
                      className="flex-1 min-w-0 text-left py-1 cursor-pointer"
                    >
                      <div className="flex items-baseline gap-2">
                        <span
                          className={`font-mono-tabular text-[14.5px] font-semibold ${
                            isActive
                              ? 'text-[var(--text-title)]'
                              : 'text-[var(--text-link)]'
                          }`}
                        >
                          /{b.slug}/
                        </span>
                        <span className="text-[14px] font-semibold text-[var(--text-subject)] truncate">
                          {b.title}
                        </span>
                      </div>
                      <div className="text-[12px] font-mono-tabular text-[var(--text-muted)] mt-0.5">
                        {b.threadCount} threads · {b.postCount} posts
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onOpenBoard(b.slug, 'catalog');
                        onClose();
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3 min-h-[44px] text-[12.5px] font-medium text-[var(--text-primary)] bg-[var(--bg-input)] border border-[var(--border-hairline)] shrink-0 cursor-pointer"
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      Catalog
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Site Navigation */}
          <section className="py-2">
            <div className="px-4 py-1.5 text-[11.5px] font-medium text-[var(--text-muted)]">
              Site
            </div>
            <div className="grid grid-cols-1 divide-y divide-[var(--border-hairline)]/60">
              <button
                type="button"
                onClick={() => {
                  onGoDirectory();
                  onClose();
                }}
                className={`flex items-center gap-3 px-4 min-h-[48px] text-[14px] text-left cursor-pointer ${
                  activePage === 'directory'
                    ? 'font-semibold text-[var(--text-title)] bg-[var(--bg-surface-alt)]'
                    : 'text-[var(--text-primary)]'
                }`}
              >
                <Home className="w-4 h-4 text-[var(--text-muted)]" />
                <span>Board Directory</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenArchive();
                  onClose();
                }}
                className={`flex items-center gap-3 px-4 min-h-[48px] text-[14px] text-left cursor-pointer ${
                  activePage === 'archive'
                    ? 'font-semibold text-[var(--text-title)] bg-[var(--bg-surface-alt)]'
                    : 'text-[var(--text-primary)]'
                }`}
              >
                <Archive className="w-4 h-4 text-[var(--text-muted)]" />
                <span>Archive &amp; Reader</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenWatcher();
                  onClose();
                }}
                className="flex items-center gap-3 px-4 min-h-[48px] text-[14px] text-left text-[var(--text-primary)] cursor-pointer"
              >
                <Bookmark className="w-4 h-4 text-[var(--text-muted)]" />
                <span>
                  Thread Watcher{unreadWatched > 0 ? ` (+${unreadWatched})` : ''}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenSettings();
                  onClose();
                }}
                className="flex items-center gap-3 px-4 min-h-[48px] text-[14px] text-left text-[var(--text-primary)] cursor-pointer"
              >
                <SlidersHorizontal className="w-4 h-4 text-[var(--text-muted)]" />
                <span>4chan X Settings</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenModlog();
                  onClose();
                }}
                className={`flex items-center gap-3 px-4 min-h-[48px] text-[14px] text-left cursor-pointer ${
                  activePage === 'modlog'
                    ? 'font-semibold text-[var(--text-title)] bg-[var(--bg-surface-alt)]'
                    : 'text-[var(--text-primary)]'
                }`}
              >
                <FileText className="w-4 h-4 text-[var(--text-muted)]" />
                <span>Public Modlog</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenRules();
                  onClose();
                }}
                className={`flex items-center gap-3 px-4 min-h-[48px] text-[14px] text-left cursor-pointer ${
                  activePage === 'rules'
                    ? 'font-semibold text-[var(--text-title)] bg-[var(--bg-surface-alt)]'
                    : 'text-[var(--text-primary)]'
                }`}
              >
                <BookOpen className="w-4 h-4 text-[var(--text-muted)]" />
                <span>Rules &amp; JSON API</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenStaff();
                  onClose();
                }}
                className={`flex items-center gap-3 px-4 min-h-[48px] text-[14px] text-left cursor-pointer ${
                  activePage === 'staff'
                    ? 'font-semibold text-[var(--text-title)] bg-[var(--bg-surface-alt)]'
                    : 'text-[var(--text-primary)]'
                }`}
              >
                <Shield className="w-4 h-4 text-[var(--text-muted)]" />
                <span>
                  {staffUser ? `Staff Console (${staffUser.role})` : 'Staff Console'}
                </span>
              </button>
            </div>
          </section>
        </div>

        {/* Sticky Footer Install + Theme Switch */}
        <div className="shrink-0 bg-[var(--bg-header)] border-t border-[var(--border-hairline)]">
          {installSection && (
            <div className="border-b border-[var(--border-hairline)]">{installSection}</div>
          )}
          <div className="p-3">
          <button
            type="button"
            onClick={onToggleTheme}
            className="w-full min-h-[46px] flex items-center justify-center gap-2 text-[13.5px] font-medium bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)] cursor-pointer"
          >
            {theme === 'light' ? (
              <>
                <Moon className="w-4 h-4" />
                Switch to Obsidian (Dark)
              </>
            ) : (
              <>
                <Sun className="w-4 h-4" />
                Switch to Yotsuba B (Light)
              </>
            )}
          </button>
          </div>
        </div>
      </div>
    </div>
  );
}
