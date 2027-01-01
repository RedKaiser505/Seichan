import React from 'react';
import { ArrowRight } from 'lucide-react';
import type { Board, ModlogEntry } from '../../shared/types';
import { formatRelativeTime, formatTimestamp } from '../lib/format';

interface DirectoryViewProps {
  boards: Board[];
  modlog: ModlogEntry[];
  onOpenBoard: (slug: string, view?: 'index' | 'card' | 'catalog' | 'gallery') => void;
  onOpenOverboard: (view?: 'index' | 'card' | 'catalog' | 'gallery') => void;
  onOpenModlog: () => void;
  onOpenRules: () => void;
}

export function DirectoryView({
  boards,
  modlog,
  onOpenBoard,
  onOpenOverboard,
  onOpenModlog,
  onOpenRules,
}: DirectoryViewProps) {
  const totalThreads = boards.reduce((sum, b) => sum + b.threadCount, 0);
  const totalPosts = boards.reduce((sum, b) => sum + b.postCount, 0);
  const totalImages = boards.reduce((sum, b) => sum + (b.imageCount ?? 0), 0);

  return (
    <div className="seichan-container px-4 py-8 space-y-10">
      {/* Classic Masthead */}
      <section className="text-center space-y-2 pb-6 border-b border-[var(--border-hairline)]">
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[var(--text-title)] text-balance">
          Seichan
        </h1>
        <p className="text-[15px] text-[var(--text-muted)] max-w-[62ch] mx-auto leading-relaxed">
          A lightweight, anonymous imageboard rewritten in TypeScript with live WebSocket threads, strict metadata stripping, and transparent moderation.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 text-[12.5px] font-mono-tabular text-[var(--text-muted)] pt-1">
          <span>{boards.length} boards</span>
          <span aria-hidden="true">·</span>
          <span>{totalThreads} active themes</span>
          <span aria-hidden="true">·</span>
          <span>{totalImages} images</span>
          <span aria-hidden="true">·</span>
          <span>{totalPosts} posts</span>
        </div>
        <div className="pt-3 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => onOpenOverboard('card')}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] text-[13px] font-semibold bg-[var(--accent-bg)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] cursor-pointer"
          >
            Overboard (All Boards)
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onOpenOverboard('gallery')}
            className="px-3.5 py-2 min-h-[38px] text-[13px] font-medium border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
          >
            Global Gallery Wall
          </button>
        </div>
      </section>

      {/* Main Split: Boards Table + Recent Modlog & Lineage */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-8 border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <div className="flex items-center justify-between px-4 py-2.5 bg-[var(--bg-header)] border-b border-[var(--border-hairline)]">
            <h2 className="text-[14px] font-semibold text-[var(--text-subject)]">Boards</h2>
            <button
              type="button"
              onClick={onOpenRules}
              className="text-[12.5px] text-[var(--text-link)] hover:text-[var(--text-link-hover)] hover:underline cursor-pointer"
            >
              Read global rules
            </button>
          </div>
          <div className="divide-y divide-[var(--border-hairline)]">
            {boards.map((b) => (
              <div
                key={b.slug}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 hover:bg-[var(--bg-surface-alt)] transition-colors"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-baseline gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenBoard(b.slug, 'index')}
                      className="font-mono-tabular font-semibold text-[15px] text-[var(--text-link)] hover:text-[var(--text-link-hover)] hover:underline cursor-pointer"
                    >
                      /{b.slug}/
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenBoard(b.slug, 'index')}
                      className="font-semibold text-[15px] text-[var(--text-subject)] hover:underline cursor-pointer truncate"
                    >
                      {b.title}
                    </button>
                  </div>
                  <p className="text-[13px] text-[var(--text-muted)] m-0">
                    {b.subtitle}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-2 text-[11.5px] font-mono-tabular text-[var(--text-muted)] pt-0.5">
                    <span>{b.threadCount} threads</span>
                    <span aria-hidden="true">·</span>
                    <span>{b.imageCount ?? 0} images</span>
                    <span aria-hidden="true">·</span>
                    <span>{b.postCount} posts</span>
                    <span aria-hidden="true">·</span>
                    <span>last bump {formatRelativeTime(b.lastBumpAt)}</span>
                    {b.imageRequired && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>image required</span>
                      </>
                    )}
                    {b.posterIdsEnabled && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>daily IDs</span>
                      </>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenBoard(b.slug, 'gallery')}
                    className="px-3 py-1.5 min-h-[38px] text-[12.5px] font-medium border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer whitespace-nowrap"
                  >
                    Gallery
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenBoard(b.slug, 'catalog')}
                    className="px-3 py-1.5 min-h-[38px] text-[12.5px] font-medium border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer whitespace-nowrap"
                  >
                    Catalog
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenBoard(b.slug, 'index')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[38px] text-[12.5px] font-semibold bg-[var(--accent-bg)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] cursor-pointer whitespace-nowrap"
                  >
                    Open
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <aside className="lg:col-span-4 space-y-6">
          <section className="border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            <div className="flex items-center justify-between px-4 py-2.5 bg-[var(--bg-header)] border-b border-[var(--border-hairline)]">
              <h2 className="text-[14px] font-semibold text-[var(--text-subject)]">
                Recent Modlog
              </h2>
              <button
                type="button"
                onClick={onOpenModlog}
                className="text-[12px] text-[var(--text-link)] hover:underline cursor-pointer"
              >
                View all
              </button>
            </div>
            <div className="divide-y divide-[var(--border-hairline)]">
              {modlog.slice(0, 5).map((entry) => (
                <div key={entry.id} className="px-4 py-2.5 text-[12.5px] space-y-0.5">
                  <div className="flex items-center justify-between gap-2 font-mono-tabular text-[11.5px] text-[var(--text-muted)]">
                    <span>
                      {entry.actor} ({entry.role})
                    </span>
                    <span>{formatTimestamp(entry.timestamp)}</span>
                  </div>
                  <div className="text-[var(--text-primary)]">
                    <span className="font-medium">{entry.action.replace('_', ' ')}</span>{' '}
                    <span className="font-mono-tabular text-[var(--text-subject)]">
                      {entry.target}
                    </span>
                  </div>
                  {entry.reason && (
                    <div className="text-[12px] text-[var(--text-muted)]">{entry.reason}</div>
                  )}
                </div>
              ))}
              {modlog.length === 0 && (
                <div className="px-4 py-6 text-[13px] text-[var(--text-muted)] text-center">
                  No moderation entries yet.
                </div>
              )}
            </div>
          </section>

          <section className="border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            <div className="px-4 py-2.5 bg-[var(--bg-header)] border-b border-[var(--border-hairline)]">
              <h2 className="text-[14px] font-semibold text-[var(--text-subject)]">
                Security Improvements Over Legacy Engines
              </h2>
            </div>
            <ul className="px-4 py-3 space-y-2 text-[12.5px] text-[var(--text-primary)] list-disc pl-8 m-0 leading-relaxed">
              <li>Indexed SQLite WAL database with parameterized prepared queries.</li>
              <li>Supports WebM &amp; MP4 clips with byte-range streaming and poster frames.</li>
              <li>Strips image &amp; video metadata on upload and generates fast thumbnails.</li>
              <li>Never stores raw poster IPs on disk — uses daily salted HMAC hashes.</li>
              <li>Renders posts through a strict React token parser with zero raw HTML.</li>
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
