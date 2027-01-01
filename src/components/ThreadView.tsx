import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignJustify,
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bookmark,
  BookmarkCheck,
  Columns,
  Download,
  GitBranch,
  ImagePlus,
  Images,
  LayoutGrid,
  List,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
} from 'lucide-react';
import type {
  Attachment,
  AuthSessionUser,
  ExtensionPrefs,
  Post,
  ThreadDetail,
  ThreadStyle,
} from '../../shared/types';
import { extractQuotes } from '../lib/markup';
import { formatDuration, getThumbUrl, isVideoAttachment } from '../lib/format';
import { PostCard } from './PostCard';
import { PostComposer } from './PostComposer';
import type { LightboxAlbumItem } from './Modals';

interface ThreadViewProps {
  detail: ThreadDetail;
  highlightedPostNo: number | null;
  hiddenPosts: Set<number>;
  staffUser: AuthSessionUser | null;
  wsStatus: 'connected' | 'reconnecting' | 'offline';
  prefs: ExtensionPrefs;
  wideLayout: boolean;
  threadStyle: ThreadStyle;
  onChangeThreadStyle: (style: ThreadStyle) => void;
  onToggleWideLayout: () => void;
  myPosts: Set<number>;
  isWatched: boolean;
  matchesClientFilter: (post: Post) => string | null;
  onToggleWatch: () => void;
  onToggleWatcherPanel: () => void;
  onArchiveThread: () => Promise<void>;
  onPostCreated: (postNo: number) => void;
  onBackToBoard: (view?: 'index' | 'card' | 'catalog' | 'gallery') => void;
  onToggleHide: (postNo: number) => void;
  onReport: (post: Post) => void;
  onOpenAlbum: (items: LightboxAlbumItem[], index: number) => void;
  onStaffDelete: (post: Post) => void;
  onStaffBan: (post: Post) => void;
  onStaffToggleFlag: (post: Post, flag: 'sticky' | 'locked') => void;
  onQuoteHover: (postNo: number, rect: DOMRect) => void;
  onQuoteLeave: () => void;
  onImageHover: (post: Post, rect: DOMRect) => void;
  onImageLeave: () => void;
  onHighlightPost: (postNo: number) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

function getAttachmentsOf(post: Post): Attachment[] {
  if (Array.isArray(post.attachments) && post.attachments.length > 0) {
    return post.attachments;
  }
  return post.attachment ? [post.attachment] : [];
}

function nextMilestoneFor(count: number): number {
  if (count < 10) return 10;
  if (count < 25) return 25;
  if (count < 50) return 50;
  if (count < 100) return 100;
  return Math.ceil((count + 1) / 50) * 50;
}

export function ThreadView({
  detail,
  highlightedPostNo,
  hiddenPosts,
  staffUser,
  wsStatus,
  prefs,
  wideLayout,
  threadStyle,
  onChangeThreadStyle,
  onToggleWideLayout,
  myPosts,
  isWatched,
  matchesClientFilter,
  onToggleWatch,
  onToggleWatcherPanel,
  onArchiveThread,
  onPostCreated,
  onBackToBoard,
  onToggleHide,
  onReport,
  onOpenAlbum,
  onStaffDelete,
  onStaffBan,
  onStaffToggleFlag,
  onQuoteHover,
  onQuoteLeave,
  onImageHover,
  onImageLeave,
  onHighlightPost,
  onNotify,
}: ThreadViewProps) {
  const [viewMode, setViewMode] = useState<'posts' | 'tree' | 'gallery'>('posts');
  const [collapsedBranches, setCollapsedBranches] = useState<Set<number>>(new Set());
  const [quickReplyOpen, setQuickReplyOpen] = useState(false);
  const [expandAllImages, setExpandAllImages] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [dropOverlay, setDropOverlay] = useState(false);
  const dragDepth = useRef(0);
  const quickPickRef = useRef<HTMLInputElement | null>(null);
  const [queuedDrop, setQueuedDrop] = useState<{ files: File[]; nonce: number } | null>(null);
  const [quoteToInsert, setQuoteToInsert] = useState<{
    postNo: number;
    selectedText?: string;
    nonce: number;
  } | null>(null);

  const { allPostNos, backlinksMap, albumItems, myImageCount } = useMemo(() => {
    const all = [detail.op, ...detail.replies];
    const nos = new Set(all.map((p) => p.no));
    const map = new Map<number, number[]>();
    const album: LightboxAlbumItem[] = [];
    let mine = 0;

    for (const p of all) {
      for (const quoted of extractQuotes(p.comment)) {
        if (!nos.has(quoted)) continue;
        const list = map.get(quoted) || [];
        if (!list.includes(p.no)) list.push(p.no);
        map.set(quoted, list);
      }
      const atts = getAttachmentsOf(p);
      if (myPosts.has(p.no)) mine += atts.length;
      for (const att of atts) {
        album.push({ post: p, attachment: att, threadNo: detail.op.no });
      }
    }
    return { allPostNos: nos, backlinksMap: map, albumItems: album, myImageCount: mine };
  }, [detail, myPosts]);

  // Nested reply tree keyed by parent >>postNo reference (Everiot-style)
  const treeChildren = useMemo(() => {
    const children = new Map<number, Post[]>();
    const knownReplies = new Set(detail.replies.map((r) => r.no));
    for (const reply of detail.replies) {
      const parentCandidate = extractQuotes(reply.comment).find(
        (q) => knownReplies.has(q) && q < reply.no
      );
      const parentNo = parentCandidate ?? detail.op.no;
      const list = children.get(parentNo) || [];
      list.push(reply);
      children.set(parentNo, list);
    }
    return children;
  }, [detail]);

  // Classic 4chan X keyboard shortcuts + G for Gallery / V for Tree toggle
  useEffect(() => {
    if (!prefs.keyboardShortcuts) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'r' && !detail.op.locked && !prefs.lurkerMode) {
        e.preventDefault();
        setQuickReplyOpen((v) => !v);
      } else if (k === 'g') {
        e.preventDefault();
        setViewMode((v) => (v === 'gallery' ? 'posts' : 'gallery'));
      } else if (k === 'v') {
        e.preventDefault();
        setViewMode((v) => (v === 'tree' ? 'posts' : 'tree'));
      } else if (k === 'w') {
        e.preventDefault();
        onToggleWatcherPanel();
      } else if (k === 'e') {
        e.preventDefault();
        setExpandAllImages((v) => !v);
      } else if (k === 't') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (k === 'b') {
        window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prefs.keyboardShortcuts, prefs.lurkerMode, detail.op.locked, onToggleWatcherPanel]);

  function openPostLightbox(post: Post, attachment?: Attachment) {
    const idx = albumItems.findIndex(
      (it) =>
        it.post.no === post.no &&
        (!attachment || it.attachment.filename === attachment.filename)
    );
    onOpenAlbum(albumItems, idx >= 0 ? idx : 0);
  }

  function queueFilesForUpload(incoming: FileList | File[] | null) {
    if (!incoming || incoming.length === 0 || detail.op.locked || prefs.lurkerMode) return;
    const mediaFiles = Array.from(incoming).filter(
      (f) => f.type.startsWith('image/') || f.type === 'video/webm' || f.type === 'video/mp4'
    );
    if (mediaFiles.length === 0) return;
    setQuickReplyOpen(true);
    setQueuedDrop({ files: mediaFiles, nonce: Date.now() });
  }

  function handleQuoteNumber(postNo: number) {
    if (prefs.lurkerMode) {
      scrollToPost(postNo);
      return;
    }
    const selectedText = prefs.autoQuoteSelection
      ? window.getSelection()?.toString().trim() || undefined
      : undefined;
    setQuickReplyOpen(true);
    setQuoteToInsert({ postNo, selectedText, nonce: Date.now() });
  }

  function handleExportJson() {
    const blob = new Blob([JSON.stringify(detail, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${detail.board.slug}-${detail.op.no}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Exported /${detail.board.slug}/ No.${detail.op.no} as JSON.`);
  }

  function scrollToPost(postNo: number) {
    if (viewMode === 'gallery') {
      setViewMode('posts');
      requestAnimationFrame(() => {
        setTimeout(() => {
          document.getElementById(`p${postNo}`)?.scrollIntoView({
            behavior: 'smooth',
            block: 'center',
          });
          onHighlightPost(postNo);
        }, 40);
      });
      return;
    }
    const el = document.getElementById(`p${postNo}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      onHighlightPost(postNo);
    }
  }

  const milestone = nextMilestoneFor(albumItems.length);
  const progressPct = Math.min(100, Math.round((albumItems.length / milestone) * 100));
  const previewFilmstrip = albumItems.slice(-8);
  const isSplit = viewMode !== 'gallery' && threadStyle === 'split';

  const quickDropBar = !detail.op.locked && !prefs.lurkerMode ? (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="text-[13px] font-medium text-[var(--text-primary)]">
            Reply or add images — type below, paste, or drop up to 4 files
          </div>
          <div className="text-[11.5px] font-mono-tabular text-[var(--text-muted)]">
            {albumItems.length} / {milestone} photos toward next milestone
            {myImageCount > 0 && (
              <span className="text-[var(--text-title)]">
                {' · '}
                {myImageCount} added by (You)
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={quickPickRef}
            type="file"
            multiple
            accept="image/png,image/jpeg,image/gif,image/webp,video/webm,video/mp4"
            className="hidden"
            onChange={(e) => {
              queueFilesForUpload(e.target.files);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => quickPickRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-[12.5px] font-semibold bg-[var(--accent-bg)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] cursor-pointer whitespace-nowrap"
          >
            <ImagePlus className="w-4 h-4" />
            Add Images
          </button>
          <button
            type="button"
            onClick={() => setQuickReplyOpen(true)}
            className="px-3 py-2 min-h-[38px] text-[12.5px] font-medium bg-[var(--bg-input)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
          >
            Reply
          </button>
        </div>
      </div>

      {/* Hairline Momentum Progress Bar */}
      <div className="w-full h-[3px] bg-[var(--bg-input)] overflow-hidden">
        <div
          className="h-full bg-[var(--accent-bg)] transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>
    </div>
  ) : null;

  const renderOpCard = () => (
    <PostCard
      post={detail.op}
      isOp
      threadStyle={threadStyle}
      showThreadMasks={prefs.threadMasks}
      backlinks={backlinksMap.get(detail.op.no)}
      knownPostNos={allPostNos}
      myPostNos={prefs.youTags ? myPosts : undefined}
      isYou={prefs.youTags && myPosts.has(detail.op.no)}
      highlighted={highlightedPostNo === detail.op.no}
      relativeTimestamps={prefs.relativeTimestamps}
      compactMode={prefs.compactMode}
      forceExpanded={expandAllImages}
      staffUser={staffUser}
      onQuoteNumber={handleQuoteNumber}
      onQuoteClick={scrollToPost}
      onQuoteHover={onQuoteHover}
      onQuoteLeave={onQuoteLeave}
      onImageHover={prefs.imageHoverPreview ? onImageHover : undefined}
      onImageLeave={onImageLeave}
      onReport={onReport}
      onOpenLightbox={openPostLightbox}
      onStaffDelete={onStaffDelete}
      onStaffBan={onStaffBan}
      onStaffToggleFlag={onStaffToggleFlag}
    />
  );

  const renderReplies = () => {
    if (viewMode === 'tree') {
      const renderBranch = (reply: Post, depth: number): React.ReactNode => {
        const kids = treeChildren.get(reply.no) || [];
        const collapsed = collapsedBranches.has(reply.no);
        const indentClass =
          depth > 0 && depth <= 5
            ? 'ml-3 sm:ml-6 pl-3 border-l-2 border-[var(--border-hairline)]'
            : depth > 5
              ? 'ml-1 pl-2 border-l-2 border-[var(--border-hairline)]'
              : '';
        return (
          <div key={reply.no} className={`space-y-2 ${indentClass}`}>
            <div className="flex flex-col items-start gap-1">
              <PostCard
                post={reply}
                threadStyle={threadStyle}
                showThreadMasks={prefs.threadMasks}
                backlinks={backlinksMap.get(reply.no)}
                knownPostNos={allPostNos}
                myPostNos={prefs.youTags ? myPosts : undefined}
                isYou={prefs.youTags && myPosts.has(reply.no)}
                highlighted={highlightedPostNo === reply.no}
                isHidden={hiddenPosts.has(reply.no)}
                filteredBy={matchesClientFilter(reply)}
                relativeTimestamps={prefs.relativeTimestamps}
                compactMode={prefs.compactMode}
                forceExpanded={expandAllImages}
                staffUser={staffUser}
                onQuoteNumber={handleQuoteNumber}
                onQuoteClick={scrollToPost}
                onQuoteHover={onQuoteHover}
                onQuoteLeave={onQuoteLeave}
                onImageHover={prefs.imageHoverPreview ? onImageHover : undefined}
                onImageLeave={onImageLeave}
                onToggleHide={onToggleHide}
                onReport={onReport}
                onOpenLightbox={openPostLightbox}
                onStaffDelete={onStaffDelete}
                onStaffBan={onStaffBan}
              />
              {kids.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setCollapsedBranches((prev) => {
                      const next = new Set(prev);
                      if (next.has(reply.no)) next.delete(reply.no);
                      else next.add(reply.no);
                      return next;
                    })
                  }
                  className="text-[11.5px] font-mono-tabular text-[var(--text-link)] hover:underline cursor-pointer pl-1"
                >
                  {collapsed
                    ? `[+] Show ${kids.length} nested repl${kids.length === 1 ? 'y' : 'ies'}`
                    : `[-] Collapse ${kids.length} nested`}
                </button>
              )}
            </div>
            {!collapsed && kids.map((child) => renderBranch(child, depth + 1))}
          </div>
        );
      };

      const roots = treeChildren.get(detail.op.no) || [];
      return (
        <div
          className={`space-y-3 ${
            threadStyle === 'classic' ? 'pl-1 sm:pl-4' : ''
          }`}
        >
          {roots.length === 0 ? (
            <p className="text-[13px] text-[var(--text-muted)] px-2 py-3 m-0">
              No replies yet. Drop the first image above — new posts appear live over WebSockets.
            </p>
          ) : (
            roots.map((rootReply) => renderBranch(rootReply, 0))
          )}
        </div>
      );
    }

    const listClass =
      threadStyle === 'wide'
        ? 'flex flex-col space-y-0 [&>*+*]:-mt-px'
        : threadStyle === 'feed'
          ? `flex flex-col ${prefs.compactMode ? 'gap-2' : 'gap-3'}`
          : threadStyle === 'split'
            ? `flex flex-col ${prefs.compactMode ? 'gap-1.5' : 'gap-2.5'}`
            : `flex flex-col items-start ${prefs.compactMode ? 'gap-1.5' : 'gap-2.5'} pl-0 sm:pl-5`;

    return (
      <div className={listClass}>
        {detail.replies.map((reply) => (
          <PostCard
            key={reply.no}
            post={reply}
            threadStyle={threadStyle}
            showThreadMasks={prefs.threadMasks}
            backlinks={backlinksMap.get(reply.no)}
            knownPostNos={allPostNos}
            myPostNos={prefs.youTags ? myPosts : undefined}
            isYou={prefs.youTags && myPosts.has(reply.no)}
            highlighted={highlightedPostNo === reply.no}
            isHidden={hiddenPosts.has(reply.no)}
            filteredBy={matchesClientFilter(reply)}
            relativeTimestamps={prefs.relativeTimestamps}
            compactMode={prefs.compactMode}
            forceExpanded={expandAllImages}
            staffUser={staffUser}
            onQuoteNumber={handleQuoteNumber}
            onQuoteClick={scrollToPost}
            onQuoteHover={onQuoteHover}
            onQuoteLeave={onQuoteLeave}
            onImageHover={prefs.imageHoverPreview ? onImageHover : undefined}
            onImageLeave={onImageLeave}
            onToggleHide={onToggleHide}
            onReport={onReport}
            onOpenLightbox={openPostLightbox}
            onStaffDelete={onStaffDelete}
            onStaffBan={onStaffBan}
          />
        ))}
        {detail.replies.length === 0 && (
          <p className="text-[13px] text-[var(--text-muted)] px-2 py-3 m-0">
            No replies yet. Drop the first image above — new posts appear live over WebSockets.
          </p>
        )}
      </div>
    );
  };

  const inlineComposer = prefs.lurkerMode ? null : (
    <div className="pt-6 border-t border-[var(--border-hairline)]">
      {detail.op.locked ? (
        <div className="max-w-[540px] mx-auto px-4 py-3 text-center text-[13px] font-medium text-[var(--text-muted)] bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
          This thread is locked. No new replies can be posted.
        </div>
      ) : (
        <PostComposer
          board={detail.board}
          mode="reply"
          threadId={detail.op.no}
          quoteToInsert={quoteToInsert}
          staffUser={staffUser}
          onNotify={onNotify}
          onSuccess={(_threadNo, postNo, stayInThread) => {
            onPostCreated(postNo);
            if (!stayInThread) {
              onBackToBoard('index');
              return;
            }
            requestAnimationFrame(() => scrollToPost(postNo));
          }}
        />
      )}
    </div>
  );

  return (
    <div
      className="relative seichan-container px-4 pt-5 pb-20 sm:pb-12 space-y-4"
      onDragEnter={(e) => {
        if (detail.op.locked || prefs.lurkerMode) return;
        if (e.dataTransfer.types.includes('Files')) {
          dragDepth.current += 1;
          setDropOverlay(true);
        }
      }}
      onDragOver={(e) => {
        if (detail.op.locked || prefs.lurkerMode) return;
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
        }
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDropOverlay(false);
      }}
      onDrop={(e) => {
        dragDepth.current = 0;
        setDropOverlay(false);
        if (detail.op.locked || prefs.lurkerMode) return;
        if (e.dataTransfer.files?.length) {
          e.preventDefault();
          queueFilesForUpload(e.dataTransfer.files);
        }
      }}
    >
      {/* Full-thread zero-friction drag & drop overlay */}
      {dropOverlay && !prefs.lurkerMode && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-6 pointer-events-none">
          <div className="px-8 py-6 bg-[var(--bg-surface)] border-2 border-dashed border-[var(--accent-bg)] text-center space-y-1.5">
            <ImagePlus className="w-8 h-8 mx-auto text-[var(--text-subject)]" />
            <div className="text-[16px] font-semibold text-[var(--text-primary)]">
              Drop images to add to this theme
            </div>
            <div className="text-[12.5px] text-[var(--text-muted)]">
              Up to 4 images per post · caption optional · metadata stripped
            </div>
          </div>
        </div>
      )}

      {/* Compact Thread Sub-Nav */}
      <div className="flex flex-wrap items-center gap-3 pb-3 border-b border-[var(--border-hairline)] text-[13px]">
        <button
          type="button"
          onClick={() => onBackToBoard('index')}
          className="inline-flex items-center gap-1 text-[var(--text-link)] hover:text-[var(--text-link-hover)] hover:underline cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          /{detail.board.slug}/
        </button>
        <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
        <button
          type="button"
          onClick={() => onBackToBoard('catalog')}
          className="inline-flex items-center gap-1 text-[var(--text-link)] hover:text-[var(--text-link-hover)] hover:underline cursor-pointer"
        >
          <LayoutGrid className="w-3.5 h-3.5" />
          Catalog
        </button>
        <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
        <button
          type="button"
          onClick={() => onBackToBoard('gallery')}
          className="inline-flex items-center gap-1 text-[var(--text-link)] hover:text-[var(--text-link-hover)] hover:underline cursor-pointer"
        >
          <Images className="w-3.5 h-3.5" />
          Gallery
        </button>

        <div className="ml-auto flex items-center gap-2.5 font-mono-tabular text-[12px] text-[var(--text-muted)]">
          <span>
            <strong className="text-[var(--text-subject)]">{albumItems.length}</strong> img
          </span>
          <span aria-hidden="true">·</span>
          <span>{detail.replyCount} repl{detail.replyCount === 1 ? 'y' : 'ies'}</span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`inline-block w-1.5 h-1.5 rounded-full ${
                wsStatus === 'connected' ? 'bg-emerald-400' : 'bg-amber-500'
              }`}
            />
            {wsStatus === 'connected' ? 'Live' : 'Reconnecting'}
          </span>
        </div>
      </div>

      {/* Thread Action Toolbar: Posts / Tree / Gallery + Thread Style + Width + Actions */}
      <div className="flex flex-wrap items-center gap-2 text-[12px]">
        <div className="inline-flex items-center border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <button
            type="button"
            onClick={() => setViewMode('posts')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] font-medium cursor-pointer whitespace-nowrap ${
              viewMode === 'posts'
                ? 'bg-[var(--accent-bg)] text-[var(--accent-fg)]'
                : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)]'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            Posts
          </button>
          <button
            type="button"
            onClick={() => setViewMode('tree')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] font-medium cursor-pointer whitespace-nowrap ${
              viewMode === 'tree'
                ? 'bg-[var(--accent-bg)] text-[var(--accent-fg)]'
                : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)]'
            }`}
            title="Nested Everiot-style reply branches (shortcut: V)"
          >
            <GitBranch className="w-3.5 h-3.5" />
            Tree
          </button>
          <button
            type="button"
            onClick={() => setViewMode('gallery')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] font-medium cursor-pointer whitespace-nowrap ${
              viewMode === 'gallery'
                ? 'bg-[var(--accent-bg)] text-[var(--accent-fg)]'
                : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)]'
            }`}
          >
            <Images className="w-3.5 h-3.5" />
            Gallery ({albumItems.length})
          </button>
        </div>

        {viewMode !== 'gallery' && (
          <div
            className="inline-flex items-center border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
            role="group"
            aria-label="Thread layout style"
          >
            {(
              [
                { id: 'classic', label: 'Classic', icon: List, title: 'Classic Futaba staggered boxes' },
                { id: 'wide', label: 'Wide', icon: AlignJustify, title: 'Lainchan full-width rows' },
                { id: 'feed', label: 'Feed', icon: LayoutGrid, title: 'Everiot centered stream cards' },
                { id: 'split', label: 'Split', icon: Columns, title: '2-column sticky OP & mosaic + replies' },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = threadStyle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeThreadStyle(opt.id)}
                  title={opt.title}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] font-medium cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[var(--accent-bg)] text-[var(--accent-fg)]'
                      : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden xs:inline sm:inline">{opt.label}</span>
                </button>
              );
            })}
          </div>
        )}

        <button
          type="button"
          onClick={onToggleWideLayout}
          title={wideLayout ? 'Switch to 1220px Container width' : 'Switch to Full Width'}
          className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] border cursor-pointer whitespace-nowrap ${
            wideLayout
              ? 'bg-[var(--bg-surface-alt)] text-[var(--text-subject)] border-[var(--accent-bg)]'
              : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
          }`}
        >
          {wideLayout ? (
            <Minimize2 className="w-3.5 h-3.5" />
          ) : (
            <Maximize2 className="w-3.5 h-3.5" />
          )}
          {wideLayout ? 'Full Width' : 'Container'}
        </button>

        <button
          type="button"
          onClick={onToggleWatch}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] border cursor-pointer whitespace-nowrap ${
            isWatched
              ? 'bg-[var(--bg-surface-alt)] text-[var(--text-subject)] border-[var(--accent-bg)]'
              : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
          }`}
        >
          {isWatched ? (
            <BookmarkCheck className="w-3.5 h-3.5" />
          ) : (
            <Bookmark className="w-3.5 h-3.5" />
          )}
          {isWatched ? 'Watching' : 'Watch'}
        </button>

        {viewMode !== 'gallery' && (
          <button
            type="button"
            onClick={() => setExpandAllImages((v) => !v)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] cursor-pointer whitespace-nowrap"
          >
            {expandAllImages ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
            {expandAllImages ? 'Collapse Images' : 'Expand All'}
          </button>
        )}

        <button
          type="button"
          disabled={archiving}
          onClick={async () => {
            setArchiving(true);
            try {
              await onArchiveThread();
            } finally {
              setArchiving(false);
            }
          }}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] disabled:opacity-60 cursor-pointer whitespace-nowrap"
        >
          <Archive className="w-3.5 h-3.5" />
          {archiving ? 'Archiving…' : 'Archive'}
        </button>

        <button
          type="button"
          onClick={handleExportJson}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] cursor-pointer whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          JSON
        </button>
      </div>

      {/* Quick-Drop & Filmstrip (shown full-width above content when not in Split view) */}
      {!isSplit && quickDropBar}

      {!isSplit && viewMode === 'posts' && albumItems.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {previewFilmstrip.map((item, i) => {
            const actualIndex = albumItems.length - previewFilmstrip.length + i;
            return (
              <button
                key={`${item.post.no}-${item.attachment.filename}`}
                type="button"
                onClick={() => onOpenAlbum(albumItems, actualIndex)}
                className="relative w-16 h-16 sm:w-[72px] sm:h-[72px] shrink-0 overflow-hidden border border-[var(--border-hairline)] hover:border-[var(--accent-bg)] bg-[var(--bg-input)] cursor-pointer"
                title={`No.${item.post.no} — ${item.attachment.originalName}`}
              >
                {isVideoAttachment(item.attachment) && !item.attachment.thumbnailUrl ? (
                  <video
                    src={item.attachment.url}
                    muted
                    playsInline
                    preload="metadata"
                    className={`w-full h-full object-cover ${
                      item.attachment.spoiler ? 'blur-md' : ''
                    }`}
                  />
                ) : (
                  <img
                    src={getThumbUrl(item.attachment)}
                    alt={item.attachment.originalName}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    className={`w-full h-full object-cover ${
                      item.attachment.spoiler ? 'blur-md' : ''
                    }`}
                  />
                )}
                {isVideoAttachment(item.attachment) && (
                  <span className="absolute bottom-0.5 right-0.5 px-1 text-[9px] font-mono-tabular font-semibold bg-black/80 text-white uppercase">
                    {item.attachment.mime === 'video/webm' ? 'WEBM' : 'MP4'}
                  </span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setViewMode('gallery')}
            className="h-16 sm:h-[72px] px-3.5 shrink-0 border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--accent-bg)] text-[12px] font-mono-tabular text-[var(--text-subject)] cursor-pointer whitespace-nowrap"
          >
            All {albumItems.length} →
          </button>
        </div>
      )}

      {/* GALLERY WALL VIEW */}
      {viewMode === 'gallery' ? (
        <div className="space-y-4">
          <div className="pb-2 border-b border-[var(--border-hairline)]">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[var(--text-subject)] m-0">
              {detail.op.subject || `/${detail.board.slug}/ Theme No.${detail.op.no}`}
            </h1>
            {detail.op.comment && (
              <p className="text-[13px] text-[var(--text-muted)] m-0 mt-1 line-clamp-2">
                {detail.op.comment}
              </p>
            )}
          </div>

          {albumItems.length === 0 ? (
            <div className="py-12 text-center border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-2">
              <p className="text-[14px] text-[var(--text-muted)] m-0">
                No images in this theme yet. Drop the first one to kick off the gallery.
              </p>
              {!detail.op.locked && (
                <button
                  type="button"
                  onClick={() => quickPickRef.current?.click()}
                  className="px-4 py-2 text-[13px] font-semibold bg-[var(--accent-bg)] text-[var(--accent-fg)] cursor-pointer"
                >
                  Upload Images
                </button>
              )}
            </div>
          ) : (
            <div
              className={`grid gap-2.5 ${
                wideLayout
                  ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 2xl:grid-cols-8'
                  : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5'
              }`}
            >
              {albumItems.map((item, idx) => (
                <div
                  key={`${item.post.no}-${item.attachment.filename}-${idx}`}
                  className={`group relative aspect-square bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--accent-bg)] overflow-hidden ${
                    highlightedPostNo === item.post.no ? 'post-flash' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onOpenAlbum(albumItems, idx)}
                    className="block w-full h-full cursor-pointer focus:outline-none"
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
                  <button
                    type="button"
                    onClick={() => scrollToPost(item.post.no)}
                    className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/90 via-black/60 to-transparent text-left opacity-95 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-mono-tabular text-neutral-200">
                      <span className="text-[var(--text-subject)]">No.{item.post.no}</span>
                      {myPosts.has(item.post.no) && (
                        <span className="text-[var(--text-title)] font-semibold">(You)</span>
                      )}
                      <span className="ml-auto text-neutral-400">
                        {item.attachment.width}×{item.attachment.height}
                      </span>
                    </div>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : isSplit ? (
        /* SPLIT GALLERY + LIVE DISCUSSION VIEW */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <aside className="lg:col-span-5 space-y-3 lg:sticky lg:top-[88px] lg:max-h-[calc(100vh-108px)] lg:overflow-y-auto lg:pr-1">
            {renderOpCard()}

            {albumItems.length > 0 && (
              <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3 space-y-2.5">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-semibold text-[var(--text-primary)]">
                    Theme Media Mosaic ({albumItems.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setViewMode('gallery')}
                    className="text-[var(--text-link)] hover:underline cursor-pointer"
                  >
                    Open Wall →
                  </button>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                  {albumItems.map((item, idx) => (
                    <div
                      key={`${item.post.no}-${item.attachment.filename}-${idx}`}
                      className="group relative aspect-square border border-[var(--border-hairline)] hover:border-[var(--accent-bg)] bg-[var(--bg-input)] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenAlbum(albumItems, idx)}
                        className="block w-full h-full cursor-pointer"
                        title={`No.${item.post.no} — ${item.attachment.originalName}`}
                      >
                        {isVideoAttachment(item.attachment) && !item.attachment.thumbnailUrl ? (
                          <video
                            src={item.attachment.url}
                            muted
                            playsInline
                            preload="metadata"
                            className={`w-full h-full object-cover ${
                              item.attachment.spoiler ? 'blur-md' : ''
                            }`}
                          />
                        ) : (
                          <img
                            src={getThumbUrl(item.attachment)}
                            alt={item.attachment.originalName}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            className={`w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-150 ${
                              item.attachment.spoiler ? 'blur-md' : ''
                            }`}
                          />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => scrollToPost(item.post.no)}
                        className="absolute bottom-0 inset-x-0 px-1 py-0.5 bg-black/75 text-[10px] font-mono-tabular text-neutral-200 text-left opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                      >
                        #{item.post.no}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>

          <div className="lg:col-span-7 space-y-4">
            {quickDropBar}
            {renderReplies()}
            {inlineComposer}
          </div>
        </div>
      ) : (
        /* CLASSIC, WIDE, OR FEED STREAM VIEW */
        <div
          className={
            threadStyle === 'feed'
              ? wideLayout
                ? 'max-w-[980px] mx-auto space-y-3'
                : 'max-w-[780px] mx-auto space-y-3'
              : 'space-y-4'
          }
        >
          {renderOpCard()}
          {renderReplies()}
          {inlineComposer}
        </div>
      )}

      {/* Gallery mode still gets reply composer */}
      {viewMode === 'gallery' && inlineComposer}

      {/* Desktop Floating Quick Reply Trigger */}
      {!detail.op.locked && !prefs.lurkerMode && !quickReplyOpen && (
        <button
          type="button"
          onClick={() => setQuickReplyOpen(true)}
          className="hidden sm:inline-flex fixed bottom-5 right-5 z-30 items-center gap-1.5 px-4 py-2.5 min-h-[42px] text-[13px] font-semibold bg-[var(--accent-bg)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] border border-[var(--border-strong)] shadow-lg cursor-pointer"
        >
          <MessageSquarePlus className="w-4 h-4" />
          Reply / Upload
        </button>
      )}

      {quickReplyOpen && !detail.op.locked && !prefs.lurkerMode && (
        <PostComposer
          board={detail.board}
          mode="reply"
          threadId={detail.op.no}
          floating
          autoFocus
          queuedFilesToAdd={queuedDrop}
          quoteToInsert={quoteToInsert}
          staffUser={staffUser}
          onClose={() => setQuickReplyOpen(false)}
          onNotify={onNotify}
          onSuccess={(_threadNo, postNo, stayInThread) => {
            onPostCreated(postNo);
            setQuickReplyOpen(false);
            if (!stayInThread) {
              onBackToBoard('index');
              return;
            }
            requestAnimationFrame(() => scrollToPost(postNo));
          }}
        />
      )}

      {/* Compact Mobile Thumb-Zone Bottom Bar (52px) */}
      <nav
        aria-label="Thread quick actions"
        className="sm:hidden fixed bottom-0 left-0 right-0 z-30 h-[52px] grid grid-cols-4 bg-[var(--bg-header)]/95 backdrop-blur-sm border-t border-[var(--border-hairline)]"
      >
        <button
          type="button"
          onClick={() => {
            if (!prefs.lurkerMode) setQuickReplyOpen((v) => !v);
          }}
          disabled={detail.op.locked || prefs.lurkerMode}
          className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
        >
          <MessageSquarePlus className="w-4 h-4" />
          <span>{prefs.lurkerMode ? 'Lurking' : 'Reply'}</span>
        </button>
        <button
          type="button"
          onClick={() => setViewMode((v) => (v === 'posts' ? 'gallery' : 'posts'))}
          className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-[var(--text-primary)] cursor-pointer"
        >
          <Images className="w-4 h-4" />
          <span>{viewMode === 'posts' ? 'Gallery' : 'Posts'}</span>
        </button>
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-[var(--text-primary)] cursor-pointer"
        >
          <ArrowUp className="w-4 h-4" />
          <span>Top</span>
        </button>
        <button
          type="button"
          onClick={() =>
            window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' })
          }
          className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-[var(--text-primary)] cursor-pointer"
        >
          <ArrowDown className="w-4 h-4" />
          <span>Bottom</span>
        </button>
      </nav>
    </div>
  );
}
