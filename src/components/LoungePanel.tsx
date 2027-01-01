import React, { useEffect, useRef, useState } from 'react';
import { MessageCircle, Send, Users, X } from 'lucide-react';
import type { LoungeMessage } from '../../shared/types';
import { formatRelativeTime } from '../lib/format';

interface LoungePanelProps {
  open: boolean;
  messages: LoungeMessage[];
  identity: { handle: string; color: string } | null;
  viewerCount: number;
  wsStatus: 'connected' | 'reconnecting' | 'offline';
  onSend: (text: string) => Promise<void>;
  onClose: () => void;
}

export function LoungePanel({
  open,
  messages,
  identity,
  viewerCount,
  wsStatus,
  onSend,
  onClose,
}: LoungePanelProps) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [open, messages.length]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean || sending) return;
    setError(null);
    setSending(true);
    try {
      await onSend(clean);
      setDraft('');
    } catch (err) {
      setError((err as Error).message || 'Could not send message.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="The Lounge real-time chat"
    >
      <button
        type="button"
        aria-label="Close The Lounge"
        onClick={onClose}
        className="absolute inset-0 bg-black/45 cursor-pointer"
      />

      <aside className="relative z-10 w-full max-w-[390px] h-full flex flex-col bg-[var(--bg-surface)] border-l border-[var(--border-strong)] shadow-2xl">
        {/* Header */}
        <header className="shrink-0 flex items-center justify-between px-4 py-3 bg-[var(--bg-header)] border-b border-[var(--border-hairline)]">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 text-[14.5px] font-semibold text-[var(--text-subject)]">
              <MessageCircle className="w-4 h-4" />
              <span>The Lounge</span>
              <span
                className={`inline-block w-2 h-2 rounded-full ${
                  wsStatus === 'connected' ? 'bg-emerald-400' : 'bg-amber-500'
                }`}
                title={wsStatus === 'connected' ? 'WebSocket Live' : 'Reconnecting'}
              />
            </div>
            <div className="flex items-center gap-2 text-[11.5px] font-mono-tabular text-[var(--text-muted)]">
              <Users className="w-3 h-3" />
              <span>{Math.max(1, viewerCount)} online</span>
              {identity && (
                <>
                  <span aria-hidden="true">·</span>
                  <span style={{ color: identity.color }}>{identity.handle}</span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Lounge"
            className="min-w-[40px] min-h-[40px] -mr-2 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5">
          {messages.length === 0 ? (
            <div className="py-12 text-center text-[13px] text-[var(--text-muted)]">
              The Lounge is quiet. Say hello — messages sync live over WebSockets and keep only the latest 200 lines.
            </div>
          ) : (
            messages.map((m) => {
              const isSelf = identity?.handle === m.handle;
              return (
                <div
                  key={m.id}
                  className={`px-2.5 py-1.5 border ${
                    isSelf
                      ? 'bg-[var(--bg-surface-alt)] border-[var(--border-strong)]'
                      : 'bg-[var(--bg-input)] border-[var(--border-hairline)]'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2 text-[11.5px] font-mono-tabular">
                    <span className="font-semibold truncate" style={{ color: m.color }}>
                      {m.handle}
                      {isSelf ? ' (You)' : ''}
                    </span>
                    <span className="text-[var(--text-muted)] shrink-0">
                      {formatRelativeTime(m.createdAt)}
                    </span>
                  </div>
                  <p className="text-[13px] text-[var(--text-primary)] m-0 mt-0.5 break-words leading-snug">
                    {m.text}
                  </p>
                </div>
              );
            })
          )}
          <div ref={endRef} />
        </div>

        {/* Input */}
        <form
          onSubmit={handleSubmit}
          className="shrink-0 p-3 bg-[var(--bg-header)] border-t border-[var(--border-hairline)] space-y-2"
        >
          {error && (
            <div className="text-[12px] text-[var(--text-danger)]">{error}</div>
          )}
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={400}
              placeholder="Message The Lounge…"
              className="flex-1 min-w-0 px-3 py-2 min-h-[40px] text-[13px] bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-bg)]"
            />
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              aria-label="Send message"
              className="inline-flex items-center justify-center px-3.5 min-h-[40px] bg-[var(--accent-bg)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}
