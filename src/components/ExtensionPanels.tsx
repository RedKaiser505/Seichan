import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  Filter,
  Keyboard,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ClientFilterRule,
  ExtensionPrefs,
  Post,
  ThreadStyle,
  WatchedThread,
} from '../../shared/types';
import { isVideoAttachment } from '../lib/format';

export function ImageHoverPreview({
  post,
  rect,
}: {
  post: Post | null;
  rect: DOMRect | null;
}) {
  if (!post || !post.attachment || !rect || post.attachment.spoiler) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
  const maxW = Math.min(460, vw * 0.45);
  const maxH = Math.min(460, vh * 0.72);
  const placeRight = rect.right + 16 + maxW < vw;
  const left = placeRight ? rect.right + 14 : Math.max(12, rect.left - maxW - 14);
  const top = Math.min(Math.max(16, rect.top), Math.max(16, vh - maxH - 20));

  return (
    <div
      className="hidden md:block fixed z-40 pointer-events-none bg-[var(--bg-input)] border border-[var(--border-strong)] shadow-2xl overflow-hidden"
      style={{ top, left, maxWidth: maxW, maxHeight: maxH }}
    >
      {isVideoAttachment(post.attachment) ? (
        <video
          src={post.attachment.url}
          poster={post.attachment.thumbnailUrl}
          autoPlay
          loop
          muted
          playsInline
          className="block max-w-full max-h-[70vh]"
        />
      ) : (
        <img
          src={post.attachment.url}
          alt={post.attachment.originalName}
          referrerPolicy="no-referrer"
          className="block max-w-full max-h-[70vh] object-contain"
        />
      )}
    </div>
  );
}

export function ThreadWatcherPanel({
  open,
  watched,
  onClose,
  onOpenThread,
  onRemove,
  onMarkAllRead,
}: {
  open: boolean;
  watched: WatchedThread[];
  onClose: () => void;
  onOpenThread: (board: string, threadNo: number) => void;
  onRemove: (key: string) => void;
  onMarkAllRead: () => void;
}) {
  if (!open) return null;
  const unreadTotal = watched.reduce(
    (sum, w) => sum + Math.max(0, w.latestCount - w.lastSeenCount),
    0
  );

  return (
    <aside
      aria-label="Thread watcher"
      className="fixed top-[92px] right-3 sm:right-5 z-30 w-[300px] max-w-[92vw] bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-xl"
    >
      <div className="flex items-center justify-between px-3 py-2 bg-[var(--bg-header)] border-b border-[var(--border-hairline)]">
        <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--text-subject)]">
          <Bookmark className="w-3.5 h-3.5" />
          <span>Thread Watcher</span>
          {unreadTotal > 0 && (
            <span className="font-mono-tabular text-[11.5px] text-[var(--text-title)]">
              (+{unreadTotal})
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {unreadTotal > 0 && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="px-1.5 py-0.5 text-[11px] text-[var(--text-link)] hover:underline cursor-pointer"
            >
              Read all
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close thread watcher"
            className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="max-h-[340px] overflow-y-auto divide-y divide-[var(--border-hairline)]">
        {watched.map((w) => {
          const unread = Math.max(0, w.latestCount - w.lastSeenCount);
          return (
            <div
              key={w.key}
              className="flex items-center gap-2 px-3 py-2 hover:bg-[var(--bg-surface-alt)] text-[12.5px]"
            >
              <button
                type="button"
                onClick={() => onOpenThread(w.board, w.threadNo)}
                className="flex-1 min-w-0 text-left cursor-pointer"
              >
                <div className="flex items-center gap-1.5 font-mono-tabular text-[11.5px]">
                  <span className="text-[var(--text-link)]">
                    /{w.board}/ No.{w.threadNo}
                  </span>
                  {unread > 0 && (
                    <span className="font-semibold text-[var(--text-title)]">
                      +{unread}
                    </span>
                  )}
                </div>
                <div className="text-[var(--text-primary)] truncate">{w.title}</div>
              </button>
              <button
                type="button"
                onClick={() => onRemove(w.key)}
                aria-label={`Unwatch thread ${w.threadNo}`}
                className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-danger)] cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
        {watched.length === 0 && (
          <div className="px-3 py-6 text-center text-[12.5px] text-[var(--text-muted)]">
            No watched threads yet. Click <strong>Watch</strong> on any thread to track live replies.
          </div>
        )}
      </div>
    </aside>
  );
}

export function ChanXSettingsModal({
  open,
  prefs,
  filterRules,
  myPostCount,
  hiddenCount,
  onClose,
  onUpdatePref,
  onAddFilter,
  onToggleFilter,
  onRemoveFilter,
  onClearMyPosts,
  onClearHiddenPosts,
}: {
  open: boolean;
  prefs: ExtensionPrefs;
  filterRules: ClientFilterRule[];
  myPostCount: number;
  hiddenCount: number;
  onClose: () => void;
  onUpdatePref: <K extends keyof ExtensionPrefs>(key: K, value: ExtensionPrefs[K]) => void;
  onAddFilter: (pattern: string, target: ClientFilterRule['target']) => void;
  onToggleFilter: (id: string) => void;
  onRemoveFilter: (id: string) => void;
  onClearMyPosts: () => void;
  onClearHiddenPosts: () => void;
}) {
  const [tab, setTab] = useState<'general' | 'filters' | 'shortcuts'>('general');
  const [pattern, setPattern] = useState('');
  const [target, setTarget] = useState<ClientFilterRule['target']>('comment');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const toggleRows: Array<{
    key:
      | 'imageHoverPreview'
      | 'youTags'
      | 'autoWatchOnReply'
      | 'tabUnreadCount'
      | 'relativeTimestamps'
      | 'autoQuoteSelection'
      | 'compactMode'
      | 'threadMasks'
      | 'keyboardShortcuts'
      | 'lurkerMode';
    label: string;
    desc: string;
  }> = [
    {
      key: 'lurkerMode',
      label: 'Lurker mode (read-only)',
      desc: 'Hide all reply boxes, New Theme buttons, and upload controls for clean, distraction-free browsing.',
    },
    {
      key: 'imageHoverPreview',
      label: 'Image hover preview',
      desc: 'Show a full-size floating preview when hovering thumbnails on desktop.',
    },
    {
      key: 'youTags',
      label: '(You) post & quote tags',
      desc: 'Highlight your own posts and any >>quote referencing them with (You).',
    },
    {
      key: 'autoWatchOnReply',
      label: 'Auto-watch on reply',
      desc: 'Automatically add a thread to the Thread Watcher when you post in it.',
    },
    {
      key: 'tabUnreadCount',
      label: 'Unread count in tab title',
      desc: 'Show unread WebSocket reply counts like (3) Seichan when browsing away.',
    },
    {
      key: 'relativeTimestamps',
      label: 'Relative timestamps',
      desc: 'Display post ages such as "5m ago" instead of numeric timestamps.',
    },
    {
      key: 'autoQuoteSelection',
      label: 'Quote selected text',
      desc: 'Clicking a post number inserts both >>no and any text currently selected.',
    },
    {
      key: 'compactMode',
      label: 'Compact reader density',
      desc: 'Tighten reply spacing for high-density reading like classic 4chan X.',
    },
    {
      key: 'threadMasks',
      label: 'Per-thread mask names (Everiot style)',
      desc: 'Show deterministic thread-only animal mask tags (e.g. Cobalt Owl) to follow anonymous conversations.',
    },
    {
      key: 'keyboardShortcuts',
      label: 'Keyboard shortcuts',
      desc: 'Enable R (Reply), G (Gallery), V (Tree), W (Watcher), E (Expand), T (Top), B (Bottom).',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="4chan X and Reader Settings"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[540px] max-h-[85vh] flex flex-col bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-2xl"
      >
        <div className="flex items-center justify-between px-4 py-3 bg-[var(--bg-header)] border-b border-[var(--border-hairline)]">
          <div className="flex items-center gap-2 text-[15px] font-semibold text-[var(--text-subject)]">
            <SlidersHorizontal className="w-4 h-4" />
            <span>4chan X &amp; Reader Extension</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close extension settings"
            className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center border-b border-[var(--border-hairline)] bg-[var(--bg-surface-alt)]">
          <button
            type="button"
            onClick={() => setTab('general')}
            className={`px-4 py-2.5 text-[13px] font-medium border-b-2 cursor-pointer ${
              tab === 'general'
                ? 'border-[var(--text-title)] text-[var(--text-title)]'
                : 'border-transparent text-[var(--text-muted)]'
            }`}
          >
            Features
          </button>
          <button
            type="button"
            onClick={() => setTab('filters')}
            className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-[13px] font-medium border-b-2 cursor-pointer ${
              tab === 'filters'
                ? 'border-[var(--text-title)] text-[var(--text-title)]'
                : 'border-transparent text-[var(--text-muted)]'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            Filters ({filterRules.filter((r) => r.enabled).length})
          </button>
          <button
            type="button"
            onClick={() => setTab('shortcuts')}
            className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-[13px] font-medium border-b-2 cursor-pointer ${
              tab === 'shortcuts'
                ? 'border-[var(--text-title)] text-[var(--text-title)]'
                : 'border-transparent text-[var(--text-muted)]'
            }`}
          >
            <Keyboard className="w-3.5 h-3.5" />
            Shortcuts
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4">
          {tab === 'general' && (
            <div className="space-y-4">
              {/* Page Width + Thread Style Layout Controls */}
              <div className="p-3 bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[13px] font-semibold text-[var(--text-subject)]">
                      Page Width
                    </div>
                    <div className="text-[11.5px] text-[var(--text-muted)]">
                      Switch between centered 1220px container and full-width fluid canvas.
                    </div>
                  </div>
                  <div className="inline-flex border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                    <button
                      type="button"
                      onClick={() => onUpdatePref('wideLayout', false)}
                      className={`px-2.5 py-1 text-[12px] font-medium cursor-pointer ${
                        !prefs.wideLayout
                          ? 'bg-[var(--accent-bg)] text-[var(--accent-fg)]'
                          : 'text-[var(--text-primary)] hover:bg-[var(--bg-input)]'
                      }`}
                    >
                      Container
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdatePref('wideLayout', true)}
                      className={`px-2.5 py-1 text-[12px] font-medium cursor-pointer ${
                        prefs.wideLayout
                          ? 'bg-[var(--accent-bg)] text-[var(--accent-fg)]'
                          : 'text-[var(--text-primary)] hover:bg-[var(--bg-input)]'
                      }`}
                    >
                      Full Width
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[13px] font-semibold text-[var(--text-subject)]">
                    Thread Layout Style
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {(
                      [
                        ['classic', 'Classic', 'Staggered Futaba boxes'],
                        ['wide', 'Wide Rows', 'Full-span clean rows'],
                        ['feed', 'Feed Cards', 'Centered stream cards'],
                        ['split', 'Split Gallery', 'Sticky media + replies'],
                      ] as Array<[ThreadStyle, string, string]>
                    ).map(([id, title, hint]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onUpdatePref('threadStyle', id)}
                        className={`p-2 text-left border cursor-pointer ${
                          prefs.threadStyle === id
                            ? 'border-[var(--accent-bg)] bg-[var(--bg-surface)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-input)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div className="text-[12px] font-semibold text-[var(--text-primary)]">
                          {title}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] leading-tight mt-0.5">
                          {hint}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="divide-y divide-[var(--border-hairline)]">
                {toggleRows.map((row) => (
                  <label
                    key={row.key}
                    className="flex items-start justify-between gap-4 py-2.5 cursor-pointer"
                  >
                    <div>
                      <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                        {row.label}
                      </div>
                      <div className="text-[12px] text-[var(--text-muted)]">
                        {row.desc}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(prefs[row.key])}
                      onChange={(e) => onUpdatePref(row.key, e.target.checked)}
                      className="mt-1 w-4 h-4 accent-[var(--accent-bg)] shrink-0"
                    />
                  </label>
                ))}
              </div>

              <div className="pt-3 border-t border-[var(--border-hairline)] flex flex-wrap gap-2 text-[12px]">
                <button
                  type="button"
                  onClick={onClearMyPosts}
                  className="px-3 py-1.5 border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
                >
                  Clear (You) list ({myPostCount})
                </button>
                <button
                  type="button"
                  onClick={onClearHiddenPosts}
                  className="px-3 py-1.5 border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
                >
                  Unhide posts ({hiddenCount})
                </button>
              </div>
            </div>
          )}

          {tab === 'filters' && (
            <div className="space-y-4">
              <p className="text-[12.5px] text-[var(--text-muted)] m-0">
                Hide posts client-side matching keywords, names, tripcodes, or poster IDs (4chan X style). Filtered posts collapse cleanly instead of disappearing silently.
              </p>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!pattern.trim()) return;
                  onAddFilter(pattern, target);
                  setPattern('');
                }}
                className="flex flex-wrap gap-2"
              >
                <input
                  type="text"
                  value={pattern}
                  onChange={(e) => setPattern(e.target.value)}
                  placeholder="Keyword, name, or ID…"
                  className="flex-1 min-w-[160px] px-2.5 py-2 text-[13px] bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                />
                <select
                  value={target}
                  onChange={(e) =>
                    setTarget(e.target.value as ClientFilterRule['target'])
                  }
                  className="px-2.5 py-2 text-[13px] bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                >
                  <option value="comment">Comment / Subject</option>
                  <option value="name">Name / Tripcode</option>
                  <option value="posterId">Poster ID</option>
                </select>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-3 py-2 text-[13px] font-semibold bg-[var(--accent-bg)] text-[var(--accent-fg)] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </form>

              <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] bg-[var(--bg-input)]">
                {filterRules.map((rule) => (
                  <div
                    key={rule.id}
                    className="flex items-center gap-3 px-3 py-2 text-[13px]"
                  >
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      onChange={() => onToggleFilter(rule.id)}
                      className="accent-[var(--accent-bg)]"
                    />
                    <span className="font-mono-tabular flex-1 truncate text-[var(--text-primary)]">
                      {rule.pattern}
                    </span>
                    <span className="text-[11.5px] text-[var(--text-muted)]">
                      {rule.target}
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemoveFilter(rule.id)}
                      aria-label={`Remove filter ${rule.pattern}`}
                      className="p-1 text-[var(--text-danger)] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                {filterRules.length === 0 && (
                  <div className="px-3 py-6 text-center text-[12.5px] text-[var(--text-muted)]">
                    No client filter rules added yet.
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'shortcuts' && (
            <div className="space-y-2 text-[13px]">
              {[
                ['R', 'Open or toggle Quick Reply in a thread'],
                ['W', 'Toggle the live Thread Watcher'],
                ['E', 'Expand or collapse all images in the current thread'],
                ['T', 'Jump to top of page'],
                ['B', 'Jump to bottom of page'],
                ['Esc', 'Close modals, drawers, and image lightbox'],
              ].map(([key, desc]) => (
                <div
                  key={key}
                  className="flex items-center justify-between gap-4 py-2 border-b border-[var(--border-hairline)] last:border-b-0"
                >
                  <span className="text-[var(--text-primary)]">{desc}</span>
                  <kbd className="font-mono-tabular text-[12px] px-2 py-0.5 bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-subject)] shrink-0">
                    {key}
                  </kbd>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
