import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Download,
  FileJson,
  Globe,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  ArchivedThread,
  ArchivedThreadSummary,
  AuthSessionUser,
  Board,
  Post,
} from '../../shared/types';
import { api } from '../lib/api';
import { formatRelativeTime, formatTimestamp, truncateSnippet } from '../lib/format';
import { FormattedComment, extractQuotes } from '../lib/markup';

interface ArchiveReaderViewProps {
  boards: Board[];
  staffUser: AuthSessionUser | null;
  archiveSignal: number;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
  onOpenLiveThread: (board: string, threadNo: number) => void;
}

function downloadJsonFile(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function ReadOnlyPostList({
  posts,
  title,
  subtitle,
  onBack,
  onDownload,
}: {
  posts: Post[];
  title: string;
  subtitle: string;
  onBack: () => void;
  onDownload?: () => void;
}) {
  const backlinksMap = useMemo(() => {
    const nos = new Set(posts.map((p) => p.no));
    const map = new Map<number, number[]>();
    for (const p of posts) {
      for (const q of extractQuotes(p.comment)) {
        if (!nos.has(q)) continue;
        const list = map.get(q) || [];
        if (!list.includes(p.no)) list.push(p.no);
        map.set(q, list);
      }
    }
    return map;
  }, [posts]);

  function scrollTo(no: number) {
    document.getElementById(`ro-${no}`)?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-[13px] text-[var(--text-link)] hover:underline cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>
        <div className="text-[12.5px] font-mono-tabular text-[var(--text-muted)]">
          {subtitle}
        </div>
        {onDownload && (
          <button
            type="button"
            onClick={onDownload}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12.5px] border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON
          </button>
        )}
      </div>

      <h2 className="font-display text-xl font-bold text-[var(--text-subject)] m-0">
        {title}
      </h2>

      <div className="space-y-2.5">
        {posts.map((p, idx) => {
          const backlinks = backlinksMap.get(p.no) || [];
          return (
            <article
              key={`${p.no}-${idx}`}
              id={`ro-${p.no}`}
              className={
                idx === 0
                  ? 'p-4 bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)]'
                  : 'p-3 bg-[var(--bg-surface)] border border-[var(--border-hairline)] sm:ml-4 max-w-[820px]'
              }
            >
              <header className="flex flex-wrap items-center gap-x-2 text-[12.5px] mb-1.5">
                {p.subject && (
                  <span className="font-semibold text-[var(--text-subject)]">{p.subject}</span>
                )}
                <span className="font-semibold text-[var(--text-name)]">{p.name}</span>
                {p.tripcode && (
                  <span className="font-mono-tabular text-[var(--text-name)]">
                    {p.tripcode}
                  </span>
                )}
                <span className="font-mono-tabular text-[var(--text-muted)]">
                  {formatTimestamp(p.createdAt)}
                </span>
                <span className="font-mono-tabular text-[var(--text-muted)]">
                  No.{p.no}
                </span>
              </header>

              {p.attachment && (
                <div className="mb-2">
                  <img
                    src={p.attachment.url}
                    alt={p.attachment.originalName}
                    referrerPolicy="no-referrer"
                    className="max-w-[240px] max-h-[200px] border border-[var(--border-hairline)] object-cover"
                  />
                </div>
              )}

              <div className="text-[var(--text-primary)]">
                <FormattedComment comment={p.comment} onQuoteClick={scrollTo} />
              </div>

              {backlinks.length > 0 && (
                <div className="mt-2 pt-1.5 border-t border-[var(--border-hairline)]/60 flex flex-wrap gap-2 text-[11.5px] font-mono-tabular text-[var(--text-muted)]">
                  <span>Replies:</span>
                  {backlinks.map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => scrollTo(b)}
                      className="text-[var(--text-link)] hover:underline cursor-pointer"
                    >
                      {`>>${b}`}
                    </button>
                  ))}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}

export function ArchiveReaderView({
  boards,
  staffUser,
  archiveSignal,
  onNotify,
  onOpenLiveThread,
}: ArchiveReaderViewProps) {
  const [tab, setTab] = useState<'archive' | 'import' | '4chan'>('archive');

  // Local archive state
  const [archives, setArchives] = useState<ArchivedThreadSummary[]>([]);
  const [boardFilter, setBoardFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [openArchive, setOpenArchive] = useState<ArchivedThread | null>(null);
  const [loadingArchive, setLoadingArchive] = useState(false);

  // Offline JSON file reader state
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [importedPosts, setImportedPosts] = useState<Post[] | null>(null);
  const [importedName, setImportedName] = useState('');
  const [importError, setImportError] = useState<string | null>(null);

  // Strictly allowlisted 4chan read-only state
  const [extBoard, setExtBoard] = useState('g');
  const [extCatalog, setExtCatalog] = useState<
    Array<{
      no: number;
      subject: string;
      comment: string;
      replyCount: number;
      imageCount: number;
      createdAt: string;
      name: string;
    }>
  >([]);
  const [extThread, setExtThread] = useState<{
    board: string;
    threadNo: number;
    posts: Post[];
  } | null>(null);
  const [extLoading, setExtLoading] = useState(false);
  const [extError, setExtError] = useState<string | null>(null);

  const canMod = staffUser?.role === 'mod' || staffUser?.role === 'admin';

  async function loadArchives() {
    setLoadingArchive(true);
    try {
      const res = await api.getArchives(boardFilter, search);
      setArchives(res.archives);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setLoadingArchive(false);
    }
  }

  useEffect(() => {
    loadArchives();
  }, [boardFilter, archiveSignal]);

  function handleJsonUpload(file: File | undefined) {
    if (!file) return;
    setImportError(null);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        let posts: Post[] = [];

        // Support Seichan / archive format ({ detail: { op, replies } } or { op, replies })
        if (parsed?.detail?.op) {
          posts = [parsed.detail.op, ...(parsed.detail.replies || [])];
        } else if (parsed?.op) {
          posts = [parsed.op, ...(parsed.replies || [])];
        } else if (Array.isArray(parsed?.posts)) {
          // Support classic 4chan / vichan thread JSON format ({ posts: [...] })
          posts = parsed.posts.map((p: Record<string, unknown>) => ({
            no: Number(p.no || 0),
            board: String(p.board || 'imported'),
            threadId: Number(p.resto || p.threadId || 0),
            subject: typeof p.sub === 'string' ? p.sub : typeof p.subject === 'string' ? p.subject : undefined,
            name: String(p.name || 'Anonymous'),
            tripcode: typeof p.trip === 'string' ? p.trip : undefined,
            comment: String(p.com || p.comment || '')
              .replace(/<br\s*\/?>/gi, '\n')
              .replace(/<[^>]+>/g, '')
              .replace(/&gt;/g, '>')
              .replace(/&lt;/g, '<')
              .replace(/&amp;/g, '&'),
            options: {},
            createdAt:
              typeof p.time === 'number'
                ? new Date(p.time * 1000).toISOString()
                : String(p.createdAt || new Date().toISOString()),
          }));
        } else {
          setImportError(
            'Unrecognized JSON format. Supported: Seichan archive JSON, vichan thread JSON, or 4chan thread JSON.'
          );
          return;
        }

        if (posts.length === 0) {
          setImportError('This JSON file contains no posts.');
          return;
        }
        setImportedPosts(posts);
        setImportedName(file.name);
      } catch {
        setImportError('Could not parse JSON file. Make sure it is valid UTF-8 JSON.');
      }
    };
    reader.readAsText(file);
  }

  async function loadExternalCatalog(e?: React.FormEvent) {
    e?.preventDefault();
    const clean = extBoard.trim().toLowerCase();
    if (!clean) return;
    setExtLoading(true);
    setExtError(null);
    setExtThread(null);
    try {
      const res = await api.readExternal4chanCatalog(clean);
      setExtCatalog(res.threads);
    } catch (err) {
      setExtCatalog([]);
      setExtError((err as Error).message);
    } finally {
      setExtLoading(false);
    }
  }

  async function loadExternalThread(board: string, threadNo: number) {
    setExtLoading(true);
    setExtError(null);
    try {
      const res = await api.readExternal4chanThread(board, threadNo);
      setExtThread({ board: res.board, threadNo: res.threadNo, posts: res.posts });
    } catch (err) {
      setExtError((err as Error).message);
    } finally {
      setExtLoading(false);
    }
  }

  return (
    <div className="max-w-[1160px] mx-auto px-4 py-8 space-y-5">
      <header className="pb-4 border-b border-[var(--border-hairline)]">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-title)] m-0">
          Archive &amp; Chan Reader
        </h1>
        <p className="text-[13.5px] text-[var(--text-muted)] m-0 mt-1">
          Browse saved read-only thread snapshots, import exported 4chan / 4chan X / vichan JSON files offline, or inspect read-only 4chan catalogs.
        </p>
      </header>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 border-b border-[var(--border-hairline)]">
        <button
          type="button"
          onClick={() => {
            setTab('archive');
            setOpenArchive(null);
          }}
          className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-[13px] font-medium border-b-2 cursor-pointer ${
            tab === 'archive'
              ? 'border-[var(--text-title)] text-[var(--text-title)]'
              : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Archive className="w-4 h-4" />
          Local Archive ({archives.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('import')}
          className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-[13px] font-medium border-b-2 cursor-pointer ${
            tab === 'import'
              ? 'border-[var(--text-title)] text-[var(--text-title)]'
              : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          <FileJson className="w-4 h-4" />
          JSON Reader
        </button>
        <button
          type="button"
          onClick={() => setTab('4chan')}
          className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-[13px] font-medium border-b-2 cursor-pointer ${
            tab === '4chan'
              ? 'border-[var(--text-title)] text-[var(--text-title)]'
              : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Globe className="w-4 h-4" />
          4chan Reader
        </button>
      </div>

      {/* TAB 1: LOCAL ARCHIVE */}
      {tab === 'archive' &&
        (openArchive ? (
          <ReadOnlyPostList
            posts={[openArchive.detail.op, ...openArchive.detail.replies]}
            title={
              openArchive.detail.op.subject ||
              `/${openArchive.board}/ Thread No.${openArchive.threadNo}`
            }
            subtitle={`Archived ${formatTimestamp(openArchive.archivedAt)} by ${openArchive.archivedBy} · ${openArchive.detail.replyCount} replies`}
            onBack={() => setOpenArchive(null)}
            onDownload={() =>
              downloadJsonFile(
                `archive-${openArchive.board}-${openArchive.threadNo}.json`,
                openArchive
              )
            }
          />
        ) : (
          <div className="space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadArchives();
              }}
              className="flex flex-wrap items-center gap-2.5"
            >
              <select
                value={boardFilter}
                onChange={(e) => setBoardFilter(e.target.value)}
                className="px-3 py-2 min-h-[40px] text-[13px] bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
              >
                <option value="all">All boards</option>
                {boards.map((b) => (
                  <option key={b.slug} value={b.slug}>
                    /{b.slug}/ — {b.title}
                  </option>
                ))}
              </select>

              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search archived subjects or posts…"
                  className="w-full pl-8 pr-3 py-2 min-h-[40px] text-[13px] bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                />
              </div>

              <button
                type="submit"
                className="px-4 py-2 min-h-[40px] text-[13px] font-medium border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-input)] cursor-pointer"
              >
                Search
              </button>
            </form>

            {loadingArchive ? (
              <div className="py-10 text-center text-[13px] text-[var(--text-muted)]">
                Loading archive…
              </div>
            ) : archives.length === 0 ? (
              <div className="py-12 px-4 text-center border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-2">
                <p className="text-[14px] text-[var(--text-primary)] m-0 font-medium">
                  No archived thread snapshots yet.
                </p>
                <p className="text-[13px] text-[var(--text-muted)] m-0">
                  Open any thread on a board and click <strong>Archive</strong> to save a permanent read-only snapshot here.
                </p>
              </div>
            ) : (
              <div className="border border-[var(--border-hairline)] bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)]">
                {archives.map((a) => (
                  <div
                    key={a.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--bg-surface-alt)]"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      {a.thumbnailUrl && (
                        <img
                          src={a.thumbnailUrl}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-16 h-12 object-cover border border-[var(--border-hairline)] shrink-0"
                        />
                      )}
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-baseline gap-2">
                          <span className="font-mono-tabular text-[12.5px] font-semibold text-[var(--text-link)]">
                            /{a.board}/ No.{a.threadNo}
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const res = await api.getArchive(a.id);
                                setOpenArchive(res.archive);
                              } catch (err) {
                                onNotify((err as Error).message, 'error');
                              }
                            }}
                            className="text-[14px] font-semibold text-[var(--text-subject)] hover:underline text-left cursor-pointer"
                          >
                            {a.subject || truncateSnippet(a.snippet, 64)}
                          </button>
                        </div>
                        <p className="text-[12.5px] text-[var(--text-muted)] m-0 truncate">
                          {a.snippet}
                        </p>
                        <div className="text-[11.5px] font-mono-tabular text-[var(--text-muted)]">
                          {a.replyCount} replies · {a.imageCount} img · archived{' '}
                          {formatRelativeTime(a.archivedAt)} by {a.archivedBy}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenLiveThread(a.board, a.threadNo)}
                        className="px-2.5 py-1.5 text-[12px] border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-link)] cursor-pointer"
                      >
                        Live
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const res = await api.getArchive(a.id);
                            setOpenArchive(res.archive);
                          } catch (err) {
                            onNotify((err as Error).message, 'error');
                          }
                        }}
                        className="px-3 py-1.5 text-[12px] font-semibold bg-[var(--accent-bg)] text-[var(--accent-fg)] cursor-pointer"
                      >
                        Read
                      </button>
                      {canMod && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await api.deleteArchive(a.id);
                              loadArchives();
                              onNotify(`Deleted archive ${a.id}.`);
                            } catch (err) {
                              onNotify((err as Error).message, 'error');
                            }
                          }}
                          aria-label={`Delete archive ${a.id}`}
                          className="p-1.5 text-[var(--text-danger)] border border-[var(--border-hairline)] bg-[var(--bg-input)] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}

      {/* TAB 2: OFFLINE JSON THREAD READER */}
      {tab === 'import' &&
        (importedPosts ? (
          <ReadOnlyPostList
            posts={importedPosts}
            title={importedPosts[0]?.subject || importedName}
            subtitle={`Imported offline from ${importedName} · ${importedPosts.length} posts`}
            onBack={() => setImportedPosts(null)}
          />
        ) : (
          <section className="max-w-[600px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-3">
            <h2 className="text-[16px] font-semibold text-[var(--text-subject)] m-0">
              Read Exported Chan Thread JSON Offline
            </h2>
            <p className="text-[13px] text-[var(--text-muted)] m-0 leading-relaxed">
              Open any thread file saved from <strong>Seichan Archive</strong>, <strong>vichan</strong>, <strong>4chan</strong>, or <strong>4chan X</strong>. Files are parsed locally in your browser using our safe markup renderer — nothing is uploaded to the server.
            </p>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => handleJsonUpload(e.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] text-[13px] font-semibold bg-[var(--accent-bg)] text-[var(--accent-fg)] cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Choose Thread .json File
            </button>
            {importError && (
              <p className="text-[12.5px] text-[var(--text-danger)] m-0">{importError}</p>
            )}
          </section>
        ))}

      {/* TAB 3: READ-ONLY 4CHAN API READER */}
      {tab === '4chan' &&
        (extThread ? (
          <ReadOnlyPostList
            posts={extThread.posts}
            title={
              extThread.posts[0]?.subject ||
              `4chan /${extThread.board}/ No.${extThread.threadNo}`
            }
            subtitle={`Read-only via a.4cdn.org · ${extThread.posts.length} posts`}
            onBack={() => setExtThread(null)}
            onDownload={() =>
              downloadJsonFile(
                `4chan-${extThread.board}-${extThread.threadNo}.json`,
                { posts: extThread.posts }
              )
            }
          />
        ) : (
          <div className="space-y-4">
            <form onSubmit={loadExternalCatalog} className="flex flex-wrap items-center gap-2.5">
              <span className="text-[13px] text-[var(--text-muted)]">Board:</span>
              <input
                type="text"
                value={extBoard}
                onChange={(e) => setExtBoard(e.target.value)}
                placeholder="g, v, sci, diy…"
                className="w-28 px-2.5 py-2 min-h-[40px] font-mono-tabular text-[13px] bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
              />
              <button
                type="submit"
                disabled={extLoading}
                className="px-4 py-2 min-h-[40px] text-[13px] font-semibold bg-[var(--accent-bg)] text-[var(--accent-fg)] disabled:opacity-60 cursor-pointer"
              >
                {extLoading ? 'Loading…' : 'Load Catalog'}
              </button>
              <div className="flex flex-wrap gap-1.5 text-[12px] font-mono-tabular">
                {['g', 'tech', 'diy', 'p', 'sci', 'v'].map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => {
                      setExtBoard(b);
                    }}
                    className="px-2 py-1 border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-link)] hover:underline cursor-pointer"
                  >
                    /{b}/
                  </button>
                ))}
              </div>
            </form>

            <p className="text-[12px] text-[var(--text-muted)] m-0">
              Read-only viewer strictly allowlisted to <code className="font-mono-tabular">a.4cdn.org</code>. External HTML is stripped to plain safe tokens before display.
            </p>

            {extError && (
              <div className="px-4 py-3 text-[13px] text-[var(--text-danger)] bg-[var(--bg-surface)] border border-[var(--text-danger)]/50">
                {extError}
              </div>
            )}

            {extCatalog.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {extCatalog.map((t) => (
                  <button
                    key={t.no}
                    type="button"
                    onClick={() => loadExternalThread(extBoard.trim().toLowerCase(), t.no)}
                    className="text-left p-3 bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] space-y-1 cursor-pointer"
                  >
                    <div className="text-[11.5px] font-mono-tabular text-[var(--text-muted)]">
                      No.{t.no} · R:{t.replyCount} / I:{t.imageCount}
                    </div>
                    {t.subject && (
                      <div className="text-[13.5px] font-semibold text-[var(--text-subject)] line-clamp-1">
                        {t.subject}
                      </div>
                    )}
                    <p className="text-[12.5px] text-[var(--text-primary)] line-clamp-3 m-0">
                      {truncateSnippet(t.comment, 140)}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
    </div>
  );
}
