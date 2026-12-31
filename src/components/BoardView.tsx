import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Images,
  LayoutGrid,
  List,
  Plus,
  Search,
} from 'lucide-react';
import type {
  Attachment,
  AuthSessionUser,
  Board,
  ExtensionPrefs,
  GalleryItem,
  Post,
  ThreadSummary,
} from '../../shared/types';
import {
  formatDuration,
  formatRelativeTime,
  getThumbUrl,
  isVideoAttachment,
  truncateSnippet,
} from '../lib/format';
import { PostCard } from './PostCard';
import { PostComposer } from './PostComposer';

interface BoardViewProps {
  board: Board;
  threads: ThreadSummary[];
  galleryItems: GalleryItem[];
  viewMode: 'index' | 'catalog' | 'gallery';
  hiddenPosts: Set<number>;
  staffUser: AuthSessionUser | null;
  prefs: ExtensionPrefs;
  myPosts: Set<number>;
  isWatching: (board: string, threadNo: number) => boolean;
  onToggleWatch: (board: string, threadNo: number, title: string, replyCount: number) => void;
  matchesClientFilter: (post: Post) => string | null;
  onPostCreated: (postNo: number) => void;
  onChangeView: (view: 'index' | 'catalog' | 'gallery') => void;
  onOpenThread: (threadNo: number, scrollToPost?: number) => void;
  onToggleHide: (postNo: number) => void;
  onReport: (post: Post) => void;
  onOpenLightbox: (post: Post, attachment?: Attachment) => void;
  onOpenGalleryLightbox: (items: GalleryItem[], index: number) => void;
  onStaffDelete: (post: Post) => void;
  onStaffBan: (post: Post) => void;
  onStaffToggleFlag: (post: Post, flag: 'sticky' | 'locked') => void;
  onQuoteHover: (postNo: number, rect: DOMRect) => void;
  onQuoteLeave: () => void;
  onImageHover: (post: Post, rect: DOMRect) => void;
  onImageLeave: () => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

export function BoardView({
  board,
  threads,
  galleryItems,
  viewMode,
  hiddenPosts,
  staffUser,
  prefs,
  myPosts,
  isWatching,
  onToggleWatch,
  matchesClientFilter,
  onPostCreated,
  onChangeView,
  onOpenThread,
  onToggleHide,
  onReport,
  onOpenLightbox,
  onOpenGalleryLightbox,
  onStaffDelete,
  onStaffBan,
  onStaffToggleFlag,
  onQuoteHover,
  onQuoteLeave,
  onImageHover,
  onImageLeave,
  onNotify,
}: BoardViewProps) {
  const [composerOpen, setComposerOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'bump' | 'images' | 'replies' | 'newest'>('bump');

  const totalImages = useMemo(
    () => threads.reduce((sum, t) => sum + t.imageCount, 0),
    [threads]
  );

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = threads.filter((t) => {
      if (hiddenPosts.has(t.op.no)) return false;
      if (!q) return true;
      return (
        (t.op.subject || '').toLowerCase().includes(q) ||
        t.op.comment.toLowerCase().includes(q) ||
        String(t.op.no).includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (Boolean(a.op.sticky) !== Boolean(b.op.sticky)) return a.op.sticky ? -1 : 1;
      if (sortBy === 'images') return b.imageCount - a.imageCount;
      if (sortBy === 'replies') return b.replyCount - a.replyCount;
      if (sortBy === 'newest') return b.op.createdAt.localeCompare(a.op.createdAt);
      return (b.op.bumpedAt || b.op.createdAt).localeCompare(a.op.bumpedAt || a.op.createdAt);
    });
  }, [threads, search, sortBy, hiddenPosts]);

  const filteredGallery = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return galleryItems;
    return galleryItems.filter(
      (item) =>
        (item.threadSubject || '').toLowerCase().includes(q) ||
        item.postComment.toLowerCase().includes(q) ||
        item.attachment.originalName.toLowerCase().includes(q) ||
        String(item.threadNo).includes(q)
    );
  }, [galleryItems, search]);

  return (
    <div className="max-w-[1220px] mx-auto px-4 py-6 space-y-6">
      {/* Board Header with quiet momentum cues */}
      <header className="text-center space-y-1.5 pb-5 border-b border-[var(--border-hairline)]">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-title)] text-balance m-0">
          /{board.slug}/ — {board.title}
        </h1>
        <p className="text-[13.5px] text-[var(--text-muted)] m-0">{board.subtitle}</p>
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[12px] font-mono-tabular text-[var(--text-muted)] pt-0.5">
          <span>
            <strong className="text-[var(--text-primary)]">{threads.length}</strong> themes
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="text-[var(--text-subject)]">{totalImages}</strong> images shared
          </span>
          <span aria-hidden="true">·</span>
          <span>up to 4 images per drop</span>
        </div>
        <div className="pt-3 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => setComposerOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] text-[13px] font-semibold bg-[var(--accent-bg)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {composerOpen ? 'Close Form' : 'Start a Theme'}
          </button>
          <button
            type="button"
            onClick={() => onChangeView(viewMode === 'gallery' ? 'catalog' : 'gallery')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-[13px] font-medium bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] cursor-pointer whitespace-nowrap"
          >
            <Images className="w-4 h-4 text-[var(--text-subject)]" />
            {viewMode === 'gallery' ? 'Back to Catalog' : 'Browse Gallery'}
          </button>
        </div>
      </header>

      {composerOpen && (
        <PostComposer
          board={board}
          mode="thread"
          staffUser={staffUser}
          onClose={() => setComposerOpen(false)}
          onNotify={onNotify}
          onSuccess={(threadNo, createdNo) => {
            onPostCreated(createdNo);
            setComposerOpen(false);
            onOpenThread(threadNo);
          }}
        />
      )}

      {/* Toolbar: Index / Catalog / Gallery segmented switch + Search + Sort */}
      <div className="flex flex-wrap items-center gap-2.5 pb-3 border-b border-[var(--border-hairline)]">
        <div className="inline-flex items-center border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <button
            type="button"
            onClick={() => onChangeView('index')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] text-[12.5px] font-medium cursor-pointer whitespace-nowrap ${
              viewMode === 'index'
                ? 'bg-[var(--accent-bg)] text-[var(--accent-fg)]'
                : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)]'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            Index
          </button>
          <button
            type="button"
            onClick={() => onChangeView('catalog')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] text-[12.5px] font-medium cursor-pointer whitespace-nowrap ${
              viewMode === 'catalog'
                ? 'bg-[var(--accent-bg)] text-[var(--accent-fg)]'
                : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)]'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            Catalog
          </button>
          <button
            type="button"
            onClick={() => onChangeView('gallery')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] text-[12.5px] font-medium cursor-pointer whitespace-nowrap ${
              viewMode === 'gallery'
                ? 'bg-[var(--accent-bg)] text-[var(--accent-fg)]'
                : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)]'
            }`}
          >
            <Images className="w-3.5 h-3.5" />
            Gallery
          </button>
        </div>

        <div className="relative flex-1 min-w-[170px] max-w-xs">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              viewMode === 'gallery'
                ? `Filter /${board.slug}/ images…`
                : `Search /${board.slug}/ themes…`
            }
            className="w-full pl-8 pr-3 py-1.5 min-h-[38px] text-[13px] bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-bg)]"
          />
        </div>

        {viewMode !== 'gallery' && (
          <select
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as 'bump' | 'images' | 'replies' | 'newest')
            }
            aria-label="Sort threads"
            className="px-2.5 py-1.5 min-h-[38px] text-[12.5px] bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)] cursor-pointer"
          >
            <option value="bump">Sort: Recently Active</option>
            <option value="images">Sort: Most Images</option>
            <option value="replies">Sort: Most Replies</option>
            <option value="newest">Sort: Newest</option>
          </select>
        )}

        <span className="ml-auto text-[12px] font-mono-tabular text-[var(--text-muted)] whitespace-nowrap">
          {viewMode === 'gallery'
            ? `${filteredGallery.length} photo${filteredGallery.length === 1 ? '' : 's'}`
            : `${filteredThreads.length} theme${filteredThreads.length === 1 ? '' : 's'}`}
        </span>
      </div>

      {/* GALLERY WALL MODE (Board-wide theme image stream) */}
      {viewMode === 'gallery' ? (
        filteredGallery.length === 0 ? (
          <div className="py-12 text-center border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-3">
            <p className="text-[14px] text-[var(--text-muted)] m-0">
              No images shared on /{board.slug}/ yet.
            </p>
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="px-4 py-2 text-[13px] font-semibold bg-[var(--accent-bg)] text-[var(--accent-fg)] cursor-pointer"
            >
              Start the first photo theme
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5">
            {filteredGallery.map((item, idx) => (
              <div
                key={`${item.postNo}-${item.attachmentIndex}-${item.attachment.filename}`}
                className="group relative aspect-square bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--accent-bg)] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => onOpenGalleryLightbox(filteredGallery, idx)}
                  className="block w-full h-full cursor-pointer focus:outline-none"
                  title={item.threadSubject || item.attachment.originalName}
                >
                  {isVideoAttachment(item.attachment) && !item.attachment.thumbnailUrl ? (
                    <video
                      src={item.attachment.url}
                      muted
                      playsInline
                      preload="metadata"
                      className={`w-full h-full object-cover ${
                        item.attachment.spoiler ? 'blur-lg' : ''
                      }`}
                    />
                  ) : (
                    <img
                      src={getThumbUrl(item.attachment)}
                      alt={item.attachment.originalName}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      className={`w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-150 ${
                        item.attachment.spoiler ? 'blur-lg' : ''
                      }`}
                    />
                  )}
                  {isVideoAttachment(item.attachment) && (
                    <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 text-[10px] font-mono-tabular font-semibold bg-black/80 text-white uppercase">
                      {item.attachment.mime === 'video/webm' ? 'WEBM' : 'MP4'}
                      {item.attachment.durationSec
                        ? ` · ${formatDuration(item.attachment.durationSec)}`
                        : ''}
                    </span>
                  )}
                </button>

                {/* Minimal dark hover scrim with direct jump to parent theme */}
                <button
                  type="button"
                  onClick={() => onOpenThread(item.threadNo, item.postNo)}
                  className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/90 via-black/65 to-transparent text-left opacity-95 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity cursor-pointer"
                >
                  <div className="text-[11px] font-mono-tabular text-[var(--text-subject)] truncate">
                    No.{item.threadNo} · {formatRelativeTime(item.createdAt)}
                  </div>
                  <div className="text-[11.5px] font-medium text-white truncate">
                    {item.threadSubject || truncateSnippet(item.postComment, 38) || item.attachment.originalName}
                  </div>
                </button>
              </div>
            ))}
          </div>
        )
      ) : filteredThreads.length === 0 ? (
        <div className="py-12 text-center border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-3">
          <p className="text-[14px] text-[var(--text-muted)] m-0">
            {search
              ? `No themes match "${search}".`
              : `No active themes on /${board.slug}/ yet.`}
          </p>
          {search ? (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="px-3.5 py-2 text-[13px] border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-primary)] cursor-pointer"
            >
              Clear search
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="px-4 py-2 text-[13px] font-semibold bg-[var(--accent-bg)] text-[var(--accent-fg)] cursor-pointer"
            >
              Start the first theme
            </button>
          )}
        </div>
      ) : viewMode === 'catalog' ? (
        /* Responsive Catalog Grid with image-rich momentum bars */
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
          {filteredThreads.map((t) => {
            const milestone = t.imageCount >= 50 ? 100 : t.imageCount >= 25 ? 50 : t.imageCount >= 10 ? 25 : 10;
            const pct = Math.min(100, Math.round((t.imageCount / milestone) * 100));
            return (
              <button
                key={t.op.no}
                type="button"
                onClick={() => onOpenThread(t.op.no)}
                className="group text-left flex flex-col bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] p-2 transition-colors cursor-pointer"
              >
                <div className="relative w-full aspect-[4/3] mb-2 bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] overflow-hidden flex items-center justify-center">
                  {t.op.attachment ? (
                    <>
                      {isVideoAttachment(t.op.attachment) && !t.op.attachment.thumbnailUrl ? (
                        <video
                          src={t.op.attachment.url}
                          muted
                          playsInline
                          preload="metadata"
                          className={`w-full h-full object-cover ${
                            t.op.attachment.spoiler ? 'blur-lg' : ''
                          }`}
                        />
                      ) : (
                        <img
                          src={getThumbUrl(t.op.attachment)}
                          alt={t.op.attachment.originalName}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          className={`w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-150 ${
                            t.op.attachment.spoiler ? 'blur-lg' : ''
                          }`}
                        />
                      )}
                      {isVideoAttachment(t.op.attachment) && (
                        <span className="absolute top-1 left-1 px-1.5 py-0.5 text-[10px] font-mono-tabular font-semibold bg-black/80 text-white uppercase">
                          {t.op.attachment.mime === 'video/webm' ? 'WEBM' : 'MP4'}
                          {t.op.attachment.durationSec
                            ? ` · ${formatDuration(t.op.attachment.durationSec)}`
                            : ''}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                      No.{t.op.no}
                    </span>
                  )}
                  <div
                    className="absolute inset-x-0 bottom-0 h-[2px] bg-black/40"
                    title={`${t.imageCount} / ${milestone} photos to next milestone`}
                  >
                    <div
                      className="h-full bg-[var(--accent-bg)]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
                <div className="text-[11.5px] font-mono-tabular text-[var(--text-muted)] mb-1">
                  I: <strong className="text-[var(--text-subject)]">{t.imageCount}</strong>
                  {' / '}R: <strong className="text-[var(--text-primary)]">{t.replyCount}</strong>
                  {t.op.sticky && ' · Pin'}
                  {t.op.locked && ' · Lock'}
                </div>
                {t.op.subject && (
                  <div className="text-[13px] font-semibold text-[var(--text-subject)] line-clamp-2 mb-0.5">
                    {t.op.subject}
                  </div>
                )}
                <p className="text-[12px] text-[var(--text-primary)] line-clamp-2 m-0 leading-snug">
                  {truncateSnippet(t.op.comment, 96)}
                </p>
                <span className="mt-auto pt-1.5 text-[11px] font-mono-tabular text-[var(--text-muted)]">
                  {formatRelativeTime(t.op.bumpedAt || t.op.createdAt)}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        /* Classic Index View (OP + latest 3 replies) */
        <div className="space-y-6">
          {filteredThreads.map((t) => (
            <div
              key={t.op.no}
              className="pb-6 border-b border-[var(--border-hairline)] space-y-2.5"
            >
              <PostCard
                post={t.op}
                isOp
                myPostNos={prefs.youTags ? myPosts : undefined}
                isYou={prefs.youTags && myPosts.has(t.op.no)}
                relativeTimestamps={prefs.relativeTimestamps}
                compactMode={prefs.compactMode}
                staffUser={staffUser}
                onQuoteNumber={() => onOpenThread(t.op.no, t.op.no)}
                onQuoteClick={(no) => onOpenThread(t.op.no, no)}
                onQuoteHover={onQuoteHover}
                onQuoteLeave={onQuoteLeave}
                onImageHover={prefs.imageHoverPreview ? onImageHover : undefined}
                onImageLeave={onImageLeave}
                onReport={onReport}
                onOpenLightbox={onOpenLightbox}
                onStaffDelete={onStaffDelete}
                onStaffBan={onStaffBan}
                onStaffToggleFlag={onStaffToggleFlag}
                extraOpActions={
                  <div className="inline-flex items-center gap-1.5 ml-1">
                    <button
                      type="button"
                      onClick={() =>
                        onToggleWatch(
                          board.slug,
                          t.op.no,
                          t.op.subject || truncateSnippet(t.op.comment, 48),
                          t.replyCount
                        )
                      }
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] cursor-pointer whitespace-nowrap"
                      title="Watch thread for live replies"
                    >
                      {isWatching(board.slug, t.op.no) ? (
                        <BookmarkCheck className="w-3 h-3 text-[var(--text-title)]" />
                      ) : (
                        <Bookmark className="w-3 h-3" />
                      )}
                      {isWatching(board.slug, t.op.no) ? 'Watched' : 'Watch'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenThread(t.op.no)}
                      className="px-2 py-0.5 text-[12px] font-semibold text-[var(--text-link)] hover:text-[var(--text-link-hover)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] cursor-pointer whitespace-nowrap"
                    >
                      Open ({t.imageCount} img · {t.replyCount})
                    </button>
                  </div>
                }
              />

              {t.omittedPosts > 0 && (
                <div className="pl-2 sm:pl-6 text-[12.5px] text-[var(--text-muted)]">
                  <span>
                    {t.omittedPosts} post{t.omittedPosts === 1 ? '' : 's'}
                    {t.omittedImages > 0
                      ? ` and ${t.omittedImages} image${t.omittedImages === 1 ? '' : 's'}`
                      : ''}{' '}
                    omitted.{' '}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenThread(t.op.no)}
                    className="text-[var(--text-link)] hover:underline cursor-pointer"
                  >
                    View full theme
                  </button>
                  .
                </div>
              )}

              {t.replies.length > 0 && (
                <div className="flex flex-col items-start gap-2 pl-2 sm:pl-6">
                  {t.replies.map((reply) => (
                    <PostCard
                      key={reply.no}
                      post={reply}
                      isHidden={hiddenPosts.has(reply.no)}
                      myPostNos={prefs.youTags ? myPosts : undefined}
                      isYou={prefs.youTags && myPosts.has(reply.no)}
                      filteredBy={matchesClientFilter(reply)}
                      relativeTimestamps={prefs.relativeTimestamps}
                      compactMode={prefs.compactMode}
                      staffUser={staffUser}
                      onQuoteNumber={() => onOpenThread(t.op.no, reply.no)}
                      onQuoteClick={(no) => onOpenThread(t.op.no, no)}
                      onQuoteHover={onQuoteHover}
                      onQuoteLeave={onQuoteLeave}
                      onImageHover={prefs.imageHoverPreview ? onImageHover : undefined}
                      onImageLeave={onImageLeave}
                      onToggleHide={onToggleHide}
                      onReport={onReport}
                      onOpenLightbox={onOpenLightbox}
                      onStaffDelete={onStaffDelete}
                      onStaffBan={onStaffBan}
                    />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
