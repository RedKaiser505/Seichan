import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, CornerUpRight, X } from 'lucide-react';
import type { Attachment, Post } from '../../shared/types';
import { formatBytes, formatDuration, formatTimestamp, isVideoAttachment } from '../lib/format';
import { FormattedComment } from '../lib/markup';

export interface LightboxAlbumItem {
  post: Post;
  attachment: Attachment;
  threadNo?: number;
}

export function LightboxModal({
  items,
  index,
  onChangeIndex,
  onJumpToPost,
  onClose,
}: {
  items: LightboxAlbumItem[];
  index: number;
  onChangeIndex: (next: number) => void;
  onJumpToPost?: (board: string, threadNo: number, postNo: number) => void;
  onClose: () => void;
}) {
  const active = items[index] || null;
  const hasMultiple = items.length > 1;

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight' && hasMultiple) {
        onChangeIndex((index + 1) % items.length);
      } else if (e.key === 'ArrowLeft' && hasMultiple) {
        onChangeIndex((index - 1 + items.length) % items.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, hasMultiple, index, items.length, onChangeIndex, onClose]);

  if (!active) return null;

  const { post, attachment } = active;
  const threadNo = active.threadNo ?? (post.threadId === 0 ? post.no : post.threadId);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/92 flex flex-col items-center justify-center p-3 sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Image viewer for ${attachment.originalName}`}
    >
      {/* Top Bar */}
      <div
        className="w-full max-w-[1200px] flex flex-wrap items-center justify-between gap-3 text-[12px] text-neutral-200 mb-2.5 font-mono-tabular"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 min-w-0">
          {hasMultiple && (
            <span className="text-[var(--text-subject)] font-semibold shrink-0">
              {index + 1} / {items.length}
            </span>
          )}
          <span className="truncate">
            {attachment.originalName} · {formatBytes(attachment.size)} ·{' '}
            {attachment.width}×{attachment.height}
            {isVideoAttachment(attachment) && attachment.durationSec
              ? ` · ${formatDuration(attachment.durationSec)}`
              : ''}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onJumpToPost && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onJumpToPost(post.board, threadNo, post.no);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            >
              <CornerUpRight className="w-3.5 h-3.5" />
              No.{post.no}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white/15 hover:bg-white/25 text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
            Close
          </button>
        </div>
      </div>

      {/* Main Stage with Prev / Next */}
      <div
        className="relative flex-1 w-full max-w-[1280px] flex items-center justify-center min-h-0"
        onClick={(e) => e.stopPropagation()}
      >
        {hasMultiple && (
          <button
            type="button"
            onClick={() => onChangeIndex((index - 1 + items.length) % items.length)}
            aria-label="Previous image"
            className="absolute left-1 sm:left-3 z-10 p-2.5 bg-black/65 hover:bg-black/90 text-white border border-white/20 cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
        )}

        {isVideoAttachment(attachment) ? (
          <video
            key={attachment.url}
            src={attachment.url}
            poster={attachment.thumbnailUrl}
            controls
            autoPlay
            loop
            playsInline
            className="max-w-full max-h-[80vh] border border-white/15 bg-black"
          />
        ) : (
          <img
            src={attachment.url}
            alt={attachment.originalName}
            referrerPolicy="no-referrer"
            className="max-w-full max-h-[80vh] object-contain border border-white/15"
          />
        )}

        {hasMultiple && (
          <button
            type="button"
            onClick={() => onChangeIndex((index + 1) % items.length)}
            aria-label="Next image"
            className="absolute right-1 sm:right-3 z-10 p-2.5 bg-black/65 hover:bg-black/90 text-white border border-white/20 cursor-pointer"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        )}
      </div>

      {/* Optional caption */}
      {post.comment && (
        <div
          className="mt-2.5 max-w-[720px] text-center text-[12.5px] text-neutral-300 line-clamp-2 px-3"
          onClick={(e) => e.stopPropagation()}
        >
          {post.comment}
        </div>
      )}
    </div>
  );
}

export function ReportModal({
  post,
  onClose,
  onSubmit,
}: {
  post: Post | null;
  onClose: () => void;
  onSubmit: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setReason('');
    setError(null);
  }, [post]);

  if (!post) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          if (reason.trim().length < 3) {
            setError('Please enter a short reason.');
            return;
          }
          setBusy(true);
          try {
            await onSubmit(reason.trim());
            onClose();
          } catch (err) {
            setError((err as Error).message || 'Could not submit report.');
          } finally {
            setBusy(false);
          }
        }}
        className="w-full max-w-md bg-[var(--bg-surface)] border border-[var(--border-strong)] p-5 space-y-3"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-[15px] font-semibold text-[var(--text-subject)]">
            Report /{post.board}/ No.{post.no}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-[12.5px] text-[var(--text-muted)] m-0">
          Reports go directly to the live janitor and moderator queue.
        </p>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Spam, off-topic, rule violation…"
          rows={3}
          maxLength={200}
          autoFocus
          className="w-full px-2.5 py-2 text-[13px] bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--accent-bg)]"
        />
        {error && <p className="text-[12px] text-[var(--text-danger)] m-0">{error}</p>}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-[13px] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:bg-[var(--bg-input)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 text-[13px] font-semibold bg-[var(--accent-bg)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 cursor-pointer"
          >
            {busy ? 'Sending…' : 'Submit Report'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function BanModal({
  post,
  onClose,
  onSubmit,
}: {
  post: Post | null;
  onClose: () => void;
  onSubmit: (opts: {
    boardScope: string;
    reason: string;
    durationHours: number | null;
    publicNotice: boolean;
  }) => Promise<void>;
}) {
  const [scope, setScope] = useState<'board' | 'global'>('board');
  const [duration, setDuration] = useState<string>('24');
  const [reason, setReason] = useState('Rule violation');
  const [publicNotice, setPublicNotice] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setReason('Rule violation');
    setScope('board');
    setDuration('24');
    setPublicNotice(true);
    setError(null);
  }, [post]);

  if (!post) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await onSubmit({
              boardScope: scope === 'global' ? 'global' : post.board,
              reason: reason.trim() || 'Rule violation',
              durationHours: duration === 'perm' ? null : Number(duration),
              publicNotice,
            });
            onClose();
          } catch (err) {
            setError((err as Error).message || 'Could not issue ban.');
          } finally {
            setBusy(false);
          }
        }}
        className="w-full max-w-md bg-[var(--bg-surface)] border border-[var(--border-strong)] p-5 space-y-3"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-[15px] font-semibold text-[var(--text-danger)]">
            Ban Poster · /{post.board}/ No.{post.no}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-[12px] text-[var(--text-muted)] m-0">
          Applies to the poster’s HMAC IP hash only. Raw IP addresses are never stored.
        </p>

        <div className="grid grid-cols-2 gap-2.5 text-[13px]">
          <label className="space-y-1">
            <span className="text-[12px] text-[var(--text-muted)]">Scope</span>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as 'board' | 'global')}
              className="w-full px-2 py-2 bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
            >
              <option value="board">/{post.board}/ only</option>
              <option value="global">All boards (global)</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[12px] text-[var(--text-muted)]">Duration</span>
            <select
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              className="w-full px-2 py-2 bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
            >
              <option value="1">1 hour</option>
              <option value="24">24 hours</option>
              <option value="168">7 days</option>
              <option value="720">30 days</option>
              <option value="perm">Permanent</option>
            </select>
          </label>
        </div>

        <label className="block space-y-1 text-[13px]">
          <span className="text-[12px] text-[var(--text-muted)]">Reason</span>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={200}
            className="w-full px-2.5 py-2 bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
          />
        </label>

        <label className="inline-flex items-center gap-2 text-[12.5px] text-[var(--text-primary)] cursor-pointer">
          <input
            type="checkbox"
            checked={publicNotice}
            onChange={(e) => setPublicNotice(e.target.checked)}
            className="accent-[var(--accent-bg)]"
          />
          <span>Display public ban notice on this post</span>
        </label>

        {error && <p className="text-[12px] text-[var(--text-danger)] m-0">{error}</p>}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-[13px] border border-[var(--border-hairline)] text-[var(--text-primary)] hover:bg-[var(--bg-input)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 text-[13px] font-semibold bg-[var(--text-danger)] text-white hover:opacity-90 disabled:opacity-60 cursor-pointer"
          >
            {busy ? 'Issuing…' : 'Issue Ban'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function QuotePreviewPopover({
  post,
  rect,
}: {
  post: Post | null;
  rect: DOMRect | null;
}) {
  if (!post || !rect) return null;
  const top = Math.min(window.innerHeight - 200, Math.max(12, rect.bottom + 6));
  const left = Math.min(window.innerWidth - 360, Math.max(12, rect.left));

  return (
    <div
      className="fixed z-40 pointer-events-none w-[340px] max-w-[92vw] p-3 bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-lg"
      style={{ top, left }}
    >
      <div className="flex flex-wrap items-center gap-x-2 text-[12px] mb-1">
        {post.subject && (
          <span className="font-semibold text-[var(--text-subject)]">{post.subject}</span>
        )}
        <span className="font-semibold text-[var(--text-name)]">{post.name}</span>
        <span className="font-mono-tabular text-[var(--text-muted)]">
          {formatTimestamp(post.createdAt)}
        </span>
        <span className="font-mono-tabular text-[var(--text-muted)]">No.{post.no}</span>
      </div>
      <div className="text-[13px] max-h-36 overflow-hidden">
        <FormattedComment comment={post.comment} />
      </div>
    </div>
  );
}
