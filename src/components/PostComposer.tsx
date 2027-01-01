import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ImagePlus, RefreshCw, Send, X } from 'lucide-react';
import type {
  AuthSessionUser,
  Board,
  ChallengePayload,
  CreatePostInput,
} from '../../shared/types';
import { api, getPostPass, setPostPass } from '../lib/api';

interface QueuedFile {
  id: string;
  name: string;
  dataUrl: string;
  size: number;
  isVideo: boolean;
}

interface PostComposerProps {
  board: Board;
  mode: 'thread' | 'reply';
  threadId?: number;
  floating?: boolean;
  autoFocus?: boolean;
  initialComment?: string;
  queuedFilesToAdd?: { files: File[]; nonce: number } | null;
  quoteToInsert?: { postNo: number; selectedText?: string; nonce: number } | null;
  staffUser?: AuthSessionUser | null;
  onClose?: () => void;
  onSuccess: (threadNo: number, createdPostNo: number, stayInThread: boolean, imageCount: number) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

const MAX_FILES_PER_POST = 4;
const MAX_VIDEO_MB = 12;
const ALLOWED_MIME = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'video/webm',
  'video/mp4',
];

export function PostComposer({
  board,
  mode,
  threadId,
  floating = false,
  autoFocus = false,
  initialComment = '',
  queuedFilesToAdd,
  quoteToInsert,
  staffUser,
  onClose,
  onSuccess,
  onNotify,
}: PostComposerProps) {
  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [comment, setComment] = useState(initialComment);
  const [sage, setSage] = useState(false);
  const [noko, setNoko] = useState(true);
  const [spoiler, setSpoiler] = useState(false);
  const [useCapcode, setUseCapcode] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [files, setFiles] = useState<QueuedFile[]>([]);
  const [postPass, setLocalPostPass] = useState<string | null>(() => getPostPass());
  const [challenge, setChallenge] = useState<ChallengePayload | null>(null);
  const [challengeAnswer, setChallengeAnswer] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadChallenge = useCallback(async () => {
    try {
      const data = await api.getChallenge();
      setChallenge(data);
      setChallengeAnswer('');
    } catch {
      // Allow manual retry
    }
  }, []);

  useEffect(() => {
    if (!postPass) {
      loadChallenge();
    }
  }, [board.slug, threadId, postPass, loadChallenge]);

  // Focus text input immediately when opened from a Reply / New Theme button
  useEffect(() => {
    if (autoFocus || floating) {
      const id = requestAnimationFrame(() => textareaRef.current?.focus());
      return () => cancelAnimationFrame(id);
    }
  }, [autoFocus, floating, threadId]);

  // Insert quoted post number (plus any selected text) whenever user clicks No.1004
  useEffect(() => {
    if (!quoteToInsert) return;
    const quoteLines = quoteToInsert.selectedText
      ? quoteToInsert.selectedText
          .split('\n')
          .map((l) => `>${l.trim()}`)
          .join('\n') + '\n'
      : '';
    const tag = `>>${quoteToInsert.postNo}\n${quoteLines}`;
    setComment((prev) => (prev && !prev.endsWith('\n') ? `${prev}\n${tag}` : `${prev}${tag}`));
    textareaRef.current?.focus();
  }, [quoteToInsert]);

  const addFiles = useCallback(
    (incoming: FileList | File[] | undefined) => {
      if (!incoming || incoming.length === 0) return;
      const list = Array.from(incoming);
      setError(null);

      setFiles((prev) => {
        const remaining = MAX_FILES_PER_POST - prev.length;
        if (remaining <= 0) {
          setError(`Up to ${MAX_FILES_PER_POST} images per post. Submit these first, then drop more.`);
          return prev;
        }
        const slice = list.slice(0, remaining);
        if (list.length > remaining) {
          setError(`Added ${remaining} image${remaining === 1 ? '' : 's'} (max ${MAX_FILES_PER_POST} per post).`);
        }

        slice.forEach((f) => {
          const isVideo = f.type === 'video/webm' || f.type === 'video/mp4';
          if (!ALLOWED_MIME.includes(f.type)) {
            setError('Only PNG, JPEG, GIF, WebP images and WebM/MP4 videos are permitted.');
            return;
          }
          const maxMb = isVideo ? Math.max(board.maxFileSizeMb, MAX_VIDEO_MB) : board.maxFileSizeMb;
          if (f.size > maxMb * 1024 * 1024) {
            setError(`${f.name} exceeds the ${maxMb} MB limit.`);
            return;
          }
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === 'string') {
              const item: QueuedFile = {
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                name: f.name || `${isVideo ? 'clip' : 'image'}-${Date.now()}.${f.type.split('/')[1] || (isVideo ? 'webm' : 'png')}`,
                dataUrl: reader.result,
                size: f.size,
                isVideo,
              };
              setFiles((curr) =>
                curr.length >= MAX_FILES_PER_POST ? curr : [...curr, item]
              );
            }
          };
          reader.readAsDataURL(f);
        });

        return prev;
      });
    },
    [board.maxFileSizeMb, board.slug]
  );

  // Accept files dropped anywhere onto the thread view or quick-drop bar
  useEffect(() => {
    if (!queuedFilesToAdd?.files?.length) return;
    addFiles(queuedFilesToAdd.files);
  }, [queuedFilesToAdd, addFiles]);

  // Paste images directly from clipboard inside the composer
  function handlePaste(e: React.ClipboardEvent) {
    const items = Array.from(e.clipboardData?.items || []);
    const imageFiles = items
      .filter((it) => it.kind === 'file' && it.type.startsWith('image/'))
      .map((it) => it.getAsFile())
      .filter((f): f is File => Boolean(f));
    if (imageFiles.length > 0) {
      e.preventDefault();
      addFiles(imageFiles);
      onNotify(`Added ${imageFiles.length} pasted image${imageFiles.length === 1 ? '' : 's'}.`);
    }
  }

  function removeFile(id: string) {
    setFiles((prev) => prev.filter((f) => f.id !== id));
  }

  function insertFormat(prefix: string, suffix = '') {
    const el = textareaRef.current;
    if (!el) {
      setComment((prev) => prev + prefix + suffix);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = comment.slice(start, end);
    const updated = comment.slice(0, start) + prefix + selected + suffix + comment.slice(end);
    setComment(updated);
    requestAnimationFrame(() => {
      el.focus();
      const cursor = start + prefix.length + selected.length + suffix.length;
      el.setSelectionRange(cursor, cursor);
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const activePass = getPostPass() || postPass;
    if (!activePass && !challenge) {
      await loadChallenge();
      setError('Challenge refreshed — please enter the answer once to unlock quick posting.');
      return;
    }
    setError(null);
    setSubmitting(true);

    const payload: CreatePostInput = {
      name: name.trim() || undefined,
      subject: mode === 'thread' ? subject.trim() || undefined : undefined,
      comment,
      options: { sage, noko },
      spoiler,
      useCapcode: Boolean(staffUser && useCapcode),
      honeypot,
      postPass: activePass || undefined,
      challengeId: activePass ? undefined : challenge?.id,
      challengeToken: activePass ? undefined : challenge?.token,
      challengeAnswer: activePass ? undefined : challengeAnswer,
      files: files.map((f) => ({ name: f.name, dataUrl: f.dataUrl })),
    };

    try {
      const res =
        mode === 'thread'
          ? await api.createThread(board.slug, payload)
          : await api.createReply(board.slug, threadId!, payload);

      const uploadedCount = files.length;
      if (res.postPass) {
        setPostPass(res.postPass);
        setLocalPostPass(res.postPass);
      }

      setSubject('');
      setComment('');
      setFiles([]);
      setSpoiler(false);
      onNotify(
        mode === 'thread'
          ? `Thread No.${res.threadNo} created${uploadedCount > 0 ? ` with ${uploadedCount} image${uploadedCount === 1 ? '' : 's'}` : ''}.`
          : uploadedCount > 0
            ? `Added ${uploadedCount} image${uploadedCount === 1 ? '' : 's'} (No.${res.post.no}).`
            : `Reply No.${res.post.no} posted.`
      );
      onSuccess(res.threadNo, res.post.no, noko, uploadedCount);
    } catch (err) {
      const e2 = err as Error & { refreshChallenge?: boolean; clearPass?: boolean };
      setError(e2.message || 'Failed to submit post.');
      if (e2.clearPass) {
        setPostPass(null);
        setLocalPostPass(null);
      }
      if (e2.refreshChallenge || e2.clearPass) {
        await loadChallenge();
      }
    } finally {
      setSubmitting(false);
    }
  }

  const formInner = (
    <form
      onSubmit={handleSubmit}
      onPaste={handlePaste}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        addFiles(e.dataTransfer.files);
      }}
      className={`space-y-2.5 ${dragging ? 'ring-2 ring-[var(--accent-bg)]' : ''}`}
    >
      {/* Hidden honeypot for bots */}
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        value={honeypot}
        onChange={(e) => setHoneypot(e.target.value)}
        className="hidden"
        aria-hidden="true"
      />

      {/* Typing / Reply Box — Top priority so users immediately see where to write */}
      <textarea
        ref={textareaRef}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder={
          mode === 'thread'
            ? `Write your post or theme prompt for /${board.slug}/…`
            : files.length > 0
              ? 'Add a message (optional) and hit Post'
              : `Write your reply to No.${threadId}… (or drop/paste images below)`
        }
        rows={floating ? 3 : 3}
        maxLength={4000}
        className="w-full px-3 py-2.5 text-[14px] leading-relaxed bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-strong)]/80 resize-y focus:outline-none focus:border-[var(--accent-bg)]"
      />

      {/* Multi-Image Drop Zone & Preview Grid */}
      <div>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/png,image/jpeg,image/gif,image/webp,video/webm,video/mp4"
          className="hidden"
          onChange={(e) => {
            addFiles(e.target.files || undefined);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className={`w-full flex items-center justify-center gap-2 px-3 py-2 text-[12.5px] border border-dashed transition-colors cursor-pointer ${
            dragging
              ? 'border-[var(--accent-bg)] bg-[var(--accent-bg)]/10 text-[var(--text-subject)]'
              : 'border-[var(--border-strong)] bg-[var(--bg-input)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--accent-bg)]'
          }`}
        >
          <ImagePlus className="w-4 h-4 text-[var(--text-subject)] shrink-0" />
          <span>
            {files.length === 0
              ? board.imageRequired && mode === 'thread'
                ? 'Attach 1–4 images or WebM/MP4 (required)'
                : 'Attach images or WebM/MP4 (optional · drag or Ctrl+V)'
              : `Add more media (${files.length}/${MAX_FILES_PER_POST})`}
          </span>
        </button>

        {files.length > 0 && (
          <div className="mt-2 grid grid-cols-4 gap-2">
            {files.map((f) => (
              <div
                key={f.id}
                className="relative group aspect-square bg-[var(--bg-input)] border border-[var(--border-hairline)] overflow-hidden"
              >
                {f.isVideo ? (
                  <>
                    <video
                      src={f.dataUrl}
                      muted
                      playsInline
                      preload="metadata"
                      className={`w-full h-full object-cover ${spoiler ? 'blur-md' : ''}`}
                    />
                    <span className="absolute bottom-1 left-1 px-1.5 py-0.5 text-[10px] font-mono-tabular font-semibold bg-black/80 text-white uppercase">
                      Video
                    </span>
                  </>
                ) : (
                  <img
                    src={f.dataUrl}
                    alt={f.name}
                    className={`w-full h-full object-cover ${spoiler ? 'blur-md' : ''}`}
                  />
                )}
                <button
                  type="button"
                  onClick={() => removeFile(f.id)}
                  aria-label={`Remove ${f.name}`}
                  className="absolute top-1 right-1 p-1 bg-black/75 text-white hover:bg-[var(--text-danger)] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name (optional · #trip)"
          maxLength={75}
          className="w-full px-2.5 py-1.5 text-[12.5px] bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--accent-bg)]"
        />
        {mode === 'thread' ? (
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Theme / Subject (e.g. Septum setups)"
            maxLength={90}
            className="w-full px-2.5 py-1.5 text-[12.5px] bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--accent-bg)]"
          />
        ) : (
          <div className="flex flex-wrap items-center gap-3 px-1 text-[12px] text-[var(--text-muted)]">
            <label className="inline-flex items-center gap-1 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={spoiler}
                onChange={(e) => setSpoiler(e.target.checked)}
                className="accent-[var(--accent-bg)]"
              />
              <span>Spoiler</span>
            </label>
            <label className="inline-flex items-center gap-1 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={sage}
                onChange={(e) => setSage(e.target.checked)}
                className="accent-[var(--accent-bg)]"
              />
              <span>sage</span>
            </label>
            <label className="inline-flex items-center gap-1 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={noko}
                onChange={(e) => setNoko(e.target.checked)}
                className="accent-[var(--accent-bg)]"
              />
              <span>noko</span>
            </label>
          </div>
        )}
      </div>

      {/* Compact Formatting Strip */}
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <button
          type="button"
          onClick={() => insertFormat('>')}
          className="px-2 py-0.5 bg-[var(--bg-surface-alt)] hover:bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-greentext)] font-mono-tabular cursor-pointer"
        >
          &gt;quote
        </button>
        <button
          type="button"
          onClick={() => insertFormat('[spoiler]', '[/spoiler]')}
          className="px-2 py-0.5 bg-[var(--bg-surface-alt)] hover:bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)] cursor-pointer"
        >
          Spoiler
        </button>
        <button
          type="button"
          onClick={() => insertFormat('**', '**')}
          className="px-2 py-0.5 bg-[var(--bg-surface-alt)] hover:bg-[var(--bg-input)] border border-[var(--border-hairline)] font-semibold text-[var(--text-primary)] cursor-pointer"
        >
          Bold
        </button>
        <button
          type="button"
          onClick={() => insertFormat('`', '`')}
          className="px-2 py-0.5 bg-[var(--bg-surface-alt)] hover:bg-[var(--bg-input)] border border-[var(--border-hairline)] font-mono-tabular text-[var(--text-primary)] cursor-pointer"
        >
          Code
        </button>
        {mode === 'thread' && (
          <label className="inline-flex items-center gap-1 ml-2 text-[var(--text-muted)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={spoiler}
              onChange={(e) => setSpoiler(e.target.checked)}
              className="accent-[var(--accent-bg)]"
            />
            <span>Spoiler img</span>
          </label>
        )}
        <span className="ml-auto font-mono-tabular text-[var(--text-muted)]">
          {comment.length}/4000
        </span>
      </div>

      {staffUser && (
        <label className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-title)] font-medium cursor-pointer select-none">
          <input
            type="checkbox"
            checked={useCapcode}
            onChange={(e) => setUseCapcode(e.target.checked)}
            className="accent-[var(--accent-bg)]"
          />
          <span>Post with ## {staffUser.role} capcode</span>
        </label>
      )}

      {/* One-Time Upload Pass or Lightweight Anti-Spam Check + Primary Submit */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {postPass ? (
          <div className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-name)]">
            <Check className="w-3.5 h-3.5" />
            <span>Quick-post unlocked (30m)</span>
          </div>
        ) : (
          <div className="inline-flex items-center gap-1.5 bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] px-2.5 py-1.5 text-[12.5px]">
            <span className="font-mono-tabular font-medium text-[var(--text-primary)] whitespace-nowrap">
              {challenge ? challenge.question : 'Loading…'}
            </span>
            <input
              type="text"
              inputMode="numeric"
              value={challengeAnswer}
              onChange={(e) => setChallengeAnswer(e.target.value)}
              placeholder="Ans"
              aria-label="Anti-spam answer"
              className="w-12 px-1.5 py-0.5 text-[12.5px] font-mono-tabular bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--accent-bg)]"
              required
            />
            <button
              type="button"
              onClick={loadChallenge}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer p-0.5"
              title="New challenge"
              aria-label="Refresh challenge"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="ml-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] text-[13px] font-semibold bg-[var(--accent-bg)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
        >
          <Send className="w-3.5 h-3.5" />
          {submitting
            ? 'Uploading…'
            : mode === 'thread'
              ? files.length > 0
                ? `Start Theme (${files.length})`
                : 'New Thread'
              : files.length > 0
                ? `Post ${files.length} Image${files.length === 1 ? '' : 's'}`
                : 'Post Reply'}
        </button>
      </div>

      <p className="text-[11px] text-[var(--text-muted)] m-0">
        PNG, JPEG, GIF, WebP up to {board.maxFileSizeMb} MB each · EXIF metadata stripped automatically · Solve once for 30 min of 1-click uploads.
      </p>

      {error && (
        <div
          role="alert"
          className="px-2.5 py-2 text-[12.5px] text-[var(--text-danger)] bg-[var(--bg-input)] border border-[var(--text-danger)]/50"
        >
          {error}
        </div>
      )}
    </form>
  );

  if (floating) {
    return (
      <div className="fixed bottom-16 sm:bottom-5 right-0 sm:right-5 left-0 sm:left-auto z-40 sm:w-[440px] max-w-full bg-[var(--bg-surface)] border-t sm:border border-[var(--border-strong)] shadow-2xl">
        <div className="flex items-center justify-between px-3.5 py-2 bg-[var(--bg-header)] border-b border-[var(--border-hairline)]">
          <span className="text-[12.5px] font-semibold text-[var(--text-subject)]">
            {mode === 'thread'
              ? `New Theme · /${board.slug}/`
              : `Reply · /${board.slug}/ No.${threadId}`}
          </span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              aria-label="Close quick reply"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <div className="p-3.5 max-h-[75vh] overflow-y-auto">{formInner}</div>
      </div>
    );
  }

  return (
    <section className="max-w-[680px] mx-auto bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-[14px] font-semibold text-[var(--text-subject)] m-0">
          {mode === 'thread'
            ? `Start a New Theme on /${board.slug}/`
            : `Reply to Thread No.${threadId}`}
        </h2>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="text-[12px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            Hide
          </button>
        )}
      </div>
      {formInner}
    </section>
  );
}
