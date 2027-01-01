import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Eye,
  Maximize2,
  Menu,
  MessageCircle,
  MessageSquarePlus,
  Minimize2,
  Moon,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import type {
  Attachment,
  AuthSessionUser,
  Board,
  GalleryItem,
  LoungeMessage,
  ModlogEntry,
  Post,
  Report,
  ThreadDetail,
  ThreadSummary,
  WsServerMessage,
} from '../shared/types';
import { api, getStaffToken, setStaffToken } from './lib/api';
import { truncateSnippet } from './lib/format';
import { useRealtime } from './hooks/useRealtime';
import { useChanExtensions } from './hooks/useChanExtensions';
import { DirectoryView } from './components/DirectoryView';
import { BoardView } from './components/BoardView';
import { ThreadView } from './components/ThreadView';
import { StaffPanel } from './components/StaffPanel';
import { ModlogView, RulesView } from './components/ModlogRulesViews';
import { ArchiveReaderView } from './components/ArchiveReaderView';
import { LoungePanel } from './components/LoungePanel';
import {
  ChanXSettingsModal,
  ImageHoverPreview,
  ThreadWatcherPanel,
} from './components/ExtensionPanels';
import {
  BanModal,
  LightboxModal,
  QuotePreviewPopover,
  ReportModal,
  type LightboxAlbumItem,
} from './components/Modals';
import { MobileNavSheet } from './components/MobileNavSheet';
import { usePWAInstall } from './hooks/usePWAInstall';
import {
  OfflineIndicator,
  PWAInstallBanner,
  PWAInstallButton,
  PWAInstallGuideModal,
} from './components/PWAInstall';

type BoardViewMode = 'index' | 'card' | 'catalog' | 'gallery';

type Route =
  | { page: 'directory' }
  | { page: 'overboard'; view: BoardViewMode }
  | { page: 'board'; slug: string; view: BoardViewMode }
  | { page: 'thread'; slug: string; id: number }
  | { page: 'archive' }
  | { page: 'modlog' }
  | { page: 'rules' }
  | { page: 'staff' };

const OVERBOARD_BOARD: Board = {
  slug: 'over',
  title: 'Overboard',
  subtitle: 'Live unified feed of recent themes and media across all boards',
  rules: [],
  bumpLimit: 250,
  imageRequired: false,
  posterIdsEnabled: true,
  maxFileSizeMb: 6,
  threadCount: 0,
  postCount: 0,
};

const HIDDEN_STORAGE_KEY = 'vichan_next_hidden_posts';
const THEME_STORAGE_KEY = 'seichan_theme_v2';

function getPostAttachments(post: Post): Attachment[] {
  if (Array.isArray(post.attachments) && post.attachments.length > 0) {
    return post.attachments;
  }
  return post.attachment ? [post.attachment] : [];
}

function galleryItemToLightbox(item: GalleryItem): LightboxAlbumItem {
  return {
    post: {
      no: item.postNo,
      board: item.board,
      threadId: item.threadNo === item.postNo ? 0 : item.threadNo,
      name: item.postName,
      comment: item.postComment,
      options: {},
      createdAt: item.createdAt,
      subject: item.threadNo === item.postNo ? item.threadSubject : undefined,
      attachment: item.attachment,
    },
    attachment: item.attachment,
    threadNo: item.threadNo,
  };
}

export default function App() {
  const [route, setRoute] = useState<Route>({ page: 'directory' });
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const [boards, setBoards] = useState<Board[]>([]);
  const [catalogThreads, setCatalogThreads] = useState<ThreadSummary[]>([]);
  const [galleryItems, setGalleryItems] = useState<GalleryItem[]>([]);
  const [activeBoard, setActiveBoard] = useState<Board | null>(null);
  const [threadDetail, setThreadDetail] = useState<ThreadDetail | null>(null);
  const [modlog, setModlog] = useState<ModlogEntry[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [staffUser, setStaffUser] = useState<AuthSessionUser | null>(null);
  const [staffTokenState, setStaffTokenState] = useState<string | null>(null);

  const [hiddenPosts, setHiddenPosts] = useState<Set<number>>(() => {
    try {
      const raw = localStorage.getItem(HIDDEN_STORAGE_KEY);
      if (raw) return new Set<number>(JSON.parse(raw));
    } catch {
      // Ignore storage errors
    }
    return new Set();
  });

  const [highlightedPostNo, setHighlightedPostNo] = useState<number | null>(null);
  const [lightbox, setLightbox] = useState<{
    items: LightboxAlbumItem[];
    index: number;
  } | null>(null);
  const [reportPost, setReportPost] = useState<Post | null>(null);
  const [banPost, setBanPost] = useState<Post | null>(null);
  const [hoverPreview, setHoverPreview] = useState<{
    post: Post;
    rect: DOMRect;
  } | null>(null);
  const ext = useChanExtensions();
  const pwa = usePWAInstall();
  const [watcherOpen, setWatcherOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [loungeOpen, setLoungeOpen] = useState(false);
  const [loungeMessages, setLoungeMessages] = useState<LoungeMessage[]>([]);
  const [loungeIdentity, setLoungeIdentity] = useState<{ handle: string; color: string } | null>(null);
  const [viewerCount, setViewerCount] = useState(1);
  const [loungeUnread, setLoungeUnread] = useState(0);
  const [archiveSignal, setArchiveSignal] = useState(0);
  const [imagePreview, setImagePreview] = useState<{
    post: Post;
    rect: DOMRect;
  } | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'error' } | null>(
    null
  );

  // Sync Tailwind v4 .dark class & browser theme-color meta tag
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#090b0f' : '#edf1ff');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Non-fatal
    }
  }, [theme]);

  // Sync Container (1220px) vs Full Width mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('layout-wide', ext.prefs.wideLayout);
  }, [ext.prefs.wideLayout]);

  // Show unread watched thread count in tab title when enabled
  useEffect(() => {
    const base = 'Seichan — Modern Real-Time Imageboard';
    document.title =
      ext.prefs.tabUnreadCount && ext.totalUnreadWatched > 0
        ? `(${ext.totalUnreadWatched}) ${base}`
        : base;
  }, [ext.prefs.tabUnreadCount, ext.totalUnreadWatched]);

  // Mark currently viewed watched thread as read
  useEffect(() => {
    if (route.page === 'thread' && threadDetail && threadDetail.board.slug === route.slug && threadDetail.op.no === route.id) {
      ext.markThreadRead(route.slug, route.id, threadDetail.replyCount);
    }
  }, [route, threadDetail, ext.markThreadRead]);

  const notify = useCallback((msg: string, tone: 'info' | 'error' = 'info') => {
    setToast({ msg, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3500);
  }, []);

  const refreshBoards = useCallback(async () => {
    const res = await api.getBoards();
    setBoards(res.boards);
  }, []);

  const refreshModlog = useCallback(async () => {
    const res = await api.getModlog();
    setModlog(res.entries);
  }, []);

  const refreshReports = useCallback(async () => {
    if (!getStaffToken()) return;
    try {
      const res = await api.getReports();
      setReports(res.reports);
    } catch {
      // Ignore unauthorized
    }
  }, []);

  const loadOverboard = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await api.getOverboard();
      setBoards(res.boards);
      setActiveBoard(OVERBOARD_BOARD);
      setCatalogThreads(res.threads);
      setGalleryItems(res.items);
    } catch (err) {
      setLoadError((err as Error).message || 'Could not load overboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadBoard = useCallback(async (slug: string) => {
    setLoading(true);
    setLoadError(null);
    try {
      const [catalogRes, galleryRes] = await Promise.all([
        api.getCatalog(slug),
        api.getBoardGallery(slug),
      ]);
      setActiveBoard(catalogRes.board);
      setCatalogThreads(catalogRes.threads);
      setGalleryItems(galleryRes.items);
    } catch (err) {
      setLoadError((err as Error).message || 'Could not load board.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadThread = useCallback(async (slug: string, id: number, scrollTo?: number) => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await api.getThread(slug, id);
      setThreadDetail(res);
      setActiveBoard(res.board);
      if (scrollTo) {
        requestAnimationFrame(() => {
          document.getElementById(`p${scrollTo}`)?.scrollIntoView({
            behavior: 'smooth',
            block: 'center',
          });
          setHighlightedPostNo(scrollTo);
          setTimeout(() => setHighlightedPostNo(null), 1700);
        });
      }
    } catch (err) {
      setLoadError((err as Error).message || 'Thread not found.');
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshLounge = useCallback(async () => {
    try {
      const res = await api.getLounge();
      setLoungeMessages(res.messages);
      setLoungeIdentity(res.identity);
      setViewerCount(res.viewerCount);
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    refreshBoards();
    refreshModlog();
    refreshLounge();
  }, [refreshBoards, refreshModlog, refreshLounge]);

  // Honor PWA manifest shortcut launch params (/?view=gallery, /?view=catalog, /?page=archive)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const shortcutPage = params.get('page');
    const shortcutView = params.get('view');
    const shortcutBoard = params.get('board');
    if (shortcutPage === 'archive') {
      setRoute({ page: 'archive' });
      setArchiveSignal((n) => n + 1);
      window.history.replaceState({}, '', '/');
      return;
    }
    if (
      (shortcutView === 'gallery' || shortcutView === 'catalog' || shortcutView === 'index') &&
      boards.length > 0
    ) {
      const slug =
        shortcutBoard && boards.some((b) => b.slug === shortcutBoard)
          ? shortcutBoard
          : boards[0].slug;
      setRoute({ page: 'board', slug, view: shortcutView });
      loadBoard(slug);
      window.history.replaceState({}, '', '/');
    }
  }, [boards, loadBoard]);

  // Active WebSocket room subscriptions based on route
  const wsRooms = useMemo(() => {
    const rooms = ['global'];
    if (route.page === 'overboard') rooms.push('overboard');
    if (route.page === 'board') rooms.push(`board:${route.slug}`);
    if (route.page === 'thread') {
      rooms.push(`board:${route.slug}`);
      rooms.push(`thread:${route.slug}:${route.id}`);
    }
    return rooms;
  }, [route]);

  const handleWsMessage = useCallback(
    (msg: WsServerMessage) => {
      if (msg.type === 'connected' || msg.type === 'presence:updated') {
        setViewerCount(msg.viewerCount);
        return;
      }

      if (msg.type === 'lounge:created') {
        setLoungeMessages((prev) =>
          prev.some((m) => m.id === msg.message.id)
            ? prev
            : [...prev, msg.message].slice(-100)
        );
        if (!loungeOpen) {
          setLoungeUnread((n) => Math.min(99, n + 1));
        }
        return;
      }

      if (msg.type === 'boards:updated') {
        refreshBoards();
        return;
      }

      if (msg.type === 'archive:updated') {
        setArchiveSignal((n) => n + 1);
        return;
      }

      if (msg.type === 'modlog:created') {
        setModlog((prev) =>
          prev.some((e) => e.id === msg.entry.id) ? prev : [msg.entry, ...prev].slice(0, 100)
        );
        return;
      }

      if (msg.type === 'report:created') {
        setReports((prev) =>
          prev.some((r) => r.id === msg.report.id) ? prev : [msg.report, ...prev]
        );
        return;
      }

      if (msg.type === 'report:resolved') {
        setReports((prev) =>
          prev.map((r) =>
            r.id === msg.reportId
              ? { ...r, status: msg.status, resolvedBy: msg.resolvedBy }
              : r
          )
        );
        return;
      }

      if (msg.type === 'post:created') {
        const postAttachments = getPostAttachments(msg.post);
        const addedImgs = postAttachments.length;

        if (msg.post.threadId !== 0) {
          const viewingThread =
            route.page === 'thread' &&
            route.slug === msg.board &&
            route.id === msg.threadId;
          ext.bumpWatchedCount(msg.board, msg.threadId, viewingThread);
        }

        // Update live thread view idempotently
        setThreadDetail((prev) => {
          if (!prev || prev.board.slug !== msg.board || prev.op.no !== msg.threadId) {
            return prev;
          }
          if (msg.post.no === prev.op.no || prev.replies.some((r) => r.no === msg.post.no)) {
            return prev;
          }
          return {
            ...prev,
            replies: [...prev.replies, msg.post],
            replyCount: prev.replyCount + 1,
            imageCount: prev.imageCount + addedImgs,
          };
        });
        setHighlightedPostNo(msg.post.no);
        setTimeout(() => {
          setHighlightedPostNo((curr) => (curr === msg.post.no ? null : curr));
        }, 1700);

        // Update live board or overboard catalog / index idempotently
        const matchesBoardFeed =
          (route.page === 'board' && route.slug === msg.board) ||
          route.page === 'overboard';
        setCatalogThreads((prev) => {
          if (!matchesBoardFeed) return prev;
          if (msg.post.threadId === 0) {
            if (prev.some((t) => t.op.no === msg.post.no)) return prev;
            const summary: ThreadSummary = {
              op: msg.post,
              replies: [],
              replyCount: 0,
              imageCount: addedImgs,
              omittedPosts: 0,
              omittedImages: 0,
            };
            return [summary, ...prev];
          }
          return prev.map((t) => {
            if (t.op.no !== msg.threadId || t.op.board !== msg.board) return t;
            if (t.replies.some((r) => r.no === msg.post.no)) return t;
            const nextReplies = [...t.replies, msg.post].slice(-3);
            return {
              ...t,
              op: msg.post.options.sage
                ? t.op
                : { ...t.op, bumpedAt: msg.post.createdAt },
              replies: nextReplies,
              replyCount: t.replyCount + 1,
              imageCount: t.imageCount + addedImgs,
              omittedPosts: Math.max(0, t.replyCount + 1 - nextReplies.length),
            };
          });
        });

        // Update live board or overboard gallery wall idempotently
        if (matchesBoardFeed && addedImgs > 0) {
          const threadNo = msg.post.threadId === 0 ? msg.post.no : msg.post.threadId;
          setGalleryItems((prev) => {
            const seen = new Set(prev.map((it) => `${it.postNo}:${it.attachment.filename}`));
            const fresh: GalleryItem[] = [];
            postAttachments.forEach((attachment, attachmentIndex) => {
              const key = `${msg.post.no}:${attachment.filename}`;
              if (!seen.has(key)) {
                fresh.push({
                  board: msg.board,
                  threadNo,
                  threadSubject: msg.post.subject,
                  postNo: msg.post.no,
                  postName: msg.post.name,
                  postComment: msg.post.comment,
                  createdAt: msg.post.createdAt,
                  attachment,
                  attachmentIndex,
                });
              }
            });
            return fresh.length > 0 ? [...fresh, ...prev].slice(0, 160) : prev;
          });
        }
        return;
      }

      if (msg.type === 'post:deleted') {
        if (msg.isThread) {
          setCatalogThreads((prev) => prev.filter((t) => t.op.no !== msg.postNo));
          setGalleryItems((prev) =>
            prev.filter((it) => !(it.board === msg.board && it.threadNo === msg.postNo))
          );
          setThreadDetail((prev) => {
            if (prev && prev.board.slug === msg.board && prev.op.no === msg.postNo) {
              notify('This thread was removed by staff.', 'info');
              setRoute({ page: 'board', slug: msg.board, view: 'index' });
              return null;
            }
            return prev;
          });
        } else {
          setGalleryItems((prev) =>
            prev.filter((it) => !(it.board === msg.board && it.postNo === msg.postNo))
          );
          setCatalogThreads((prev) =>
            prev.map((t) => {
              if (t.op.no !== msg.threadId) return t;
              const removed = t.replies.find((r) => r.no === msg.postNo);
              const removedImgs = removed ? getPostAttachments(removed).length : 0;
              return {
                ...t,
                replies: t.replies.filter((r) => r.no !== msg.postNo),
                replyCount: Math.max(0, t.replyCount - 1),
                imageCount: Math.max(0, t.imageCount - removedImgs),
              };
            })
          );
          setThreadDetail((prev) => {
            if (!prev || prev.board.slug !== msg.board || prev.op.no !== msg.threadId) {
              return prev;
            }
            const removed = prev.replies.find((r) => r.no === msg.postNo);
            const removedImgs = removed ? getPostAttachments(removed).length : 0;
            return {
              ...prev,
              replies: prev.replies.filter((r) => r.no !== msg.postNo),
              replyCount: Math.max(0, prev.replyCount - 1),
              imageCount: Math.max(0, prev.imageCount - removedImgs),
            };
          });
        }
        return;
      }

      if (msg.type === 'thread:updated') {
        setThreadDetail((prev) => {
          if (!prev || prev.board.slug !== msg.board || prev.op.no !== msg.threadId) {
            return prev;
          }
          if (msg.postNo && msg.bannedNotice) {
            if (prev.op.no === msg.postNo) {
              return { ...prev, op: { ...prev.op, bannedNotice: msg.bannedNotice } };
            }
            return {
              ...prev,
              replies: prev.replies.map((r) =>
                r.no === msg.postNo ? { ...r, bannedNotice: msg.bannedNotice } : r
              ),
            };
          }
          return {
            ...prev,
            op: {
              ...prev.op,
              sticky: msg.sticky ?? prev.op.sticky,
              locked: msg.locked ?? prev.op.locked,
            },
          };
        });
        setCatalogThreads((prev) =>
          prev.map((t) => {
            if (t.op.no !== msg.threadId) return t;
            if (msg.postNo && msg.bannedNotice) {
              return {
                ...t,
                op:
                  t.op.no === msg.postNo
                    ? { ...t.op, bannedNotice: msg.bannedNotice }
                    : t.op,
                replies: t.replies.map((r) =>
                  r.no === msg.postNo ? { ...r, bannedNotice: msg.bannedNotice } : r
                ),
              };
            }
            return {
              ...t,
              op: {
                ...t.op,
                sticky: msg.sticky ?? t.op.sticky,
                locked: msg.locked ?? t.op.locked,
              },
            };
          })
        );
      }
    },
    [notify, refreshBoards, route, ext.bumpWatchedCount, loungeOpen]
  );

  const wsStatus = useRealtime({
    rooms: wsRooms,
    staffToken: staffTokenState,
    onMessage: handleWsMessage,
  });

  // Lookup table for hover quote popovers across active thread or catalog preview
  const lookupPost = useCallback(
    (postNo: number): Post | null => {
      if (route.page === 'thread' && threadDetail) {
        if (threadDetail.op.no === postNo) return threadDetail.op;
        return threadDetail.replies.find((r) => r.no === postNo) || null;
      }
      for (const t of catalogThreads) {
        if (t.op.no === postNo) return t.op;
        const found = t.replies.find((r) => r.no === postNo);
        if (found) return found;
      }
      return null;
    },
    [route, threadDetail, catalogThreads]
  );

  function openBoard(slug: string, view: BoardViewMode = 'index') {
    setHoverPreview(null);
    setImagePreview(null);
    setRoute({ page: 'board', slug, view });
    loadBoard(slug);
    window.scrollTo({ top: 0 });
  }

  function openOverboard(view: BoardViewMode = 'card') {
    setHoverPreview(null);
    setImagePreview(null);
    setRoute({ page: 'overboard', view });
    loadOverboard();
    window.scrollTo({ top: 0 });
  }

  function openPostLightbox(post: Post, attachment?: Attachment) {
    const atts = getPostAttachments(post);
    if (atts.length === 0) return;
    const target = attachment || atts[0];
    const items: LightboxAlbumItem[] = atts.map((att) => ({
      post,
      attachment: att,
      threadNo: post.threadId === 0 ? post.no : post.threadId,
    }));
    const idx = Math.max(
      0,
      items.findIndex((it) => it.attachment.filename === target.filename)
    );
    setLightbox({ items, index: idx });
  }

  function openThread(slug: string, id: number, scrollToPost?: number) {
    setHoverPreview(null);
    setImagePreview(null);
    setRoute({ page: 'thread', slug, id });
    loadThread(slug, id, scrollToPost);
    if (!scrollToPost) window.scrollTo({ top: 0 });
  }

  function handleToggleHide(postNo: number) {
    setHiddenPosts((prev) => {
      const next = new Set(prev);
      if (next.has(postNo)) next.delete(postNo);
      else next.add(postNo);
      try {
        localStorage.setItem(HIDDEN_STORAGE_KEY, JSON.stringify(Array.from(next)));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }

  async function handleStaffDelete(post: Post) {
    try {
      await api.deletePost(post.board, post.no, 'Removed from board view');
      notify(`Deleted No.${post.no}.`);
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  }

  async function handleStaffToggleFlag(post: Post, flag: 'sticky' | 'locked') {
    try {
      await api.toggleThreadFlag(post.board, post.no, flag);
      notify(`Updated ${flag} state on No.${post.no}.`);
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  }

  const currentBoardSlug =
    route.page === 'board' || route.page === 'thread'
      ? route.slug
      : boards[0]?.slug || 'tech';

  return (
    <div className="min-h-screen flex flex-col">
      {/* Strict 3-Zone Top Bar Contract (compact 52px sticky bar on mobile) */}
      <header className="sticky top-0 z-30 bg-[var(--bg-header)] border-b border-[var(--border-hairline)]">
        <div className="seichan-container px-4 h-[52px] flex items-center justify-between gap-4 md:gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={() => {
              setRoute({ page: 'directory' });
              refreshBoards();
              refreshModlog();
            }}
            className="font-display text-[17px] font-bold tracking-tight text-[var(--text-title)] whitespace-nowrap shrink-0 cursor-pointer min-h-[44px] flex items-center"
          >
            Seichan
          </button>

          {/* Zone 2: Concise single-line desktop nav links */}
          <nav className="hidden md:flex items-center gap-6 text-[13.5px] font-medium text-[var(--text-primary)]">
            <button
              type="button"
              onClick={() => setRoute({ page: 'directory' })}
              className={`hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer ${
                route.page === 'directory' ? 'text-[var(--text-title)] font-semibold' : ''
              }`}
            >
              Boards
            </button>
            <button
              type="button"
              onClick={() => openOverboard('card')}
              className={`hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer ${
                route.page === 'overboard' ? 'text-[var(--text-title)] font-semibold' : ''
              }`}
            >
              Overboard
            </button>
            <button
              type="button"
              onClick={() => openBoard(currentBoardSlug, 'catalog')}
              className={`hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer ${
                route.page === 'board' && route.view === 'catalog'
                  ? 'text-[var(--text-title)] font-semibold'
                  : ''
              }`}
            >
              Catalog
            </button>
            <button
              type="button"
              onClick={() => openBoard(currentBoardSlug, 'gallery')}
              className={`hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer ${
                route.page === 'board' && route.view === 'gallery'
                  ? 'text-[var(--text-title)] font-semibold'
                  : ''
              }`}
            >
              Gallery
            </button>
            <button
              type="button"
              onClick={() => {
                setRoute({ page: 'archive' });
                setArchiveSignal((n) => n + 1);
              }}
              className={`hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer ${
                route.page === 'archive' ? 'text-[var(--text-title)] font-semibold' : ''
              }`}
            >
              Archive
            </button>
            <button
              type="button"
              onClick={() => {
                setRoute({ page: 'modlog' });
                refreshModlog();
              }}
              className={`hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer ${
                route.page === 'modlog' ? 'text-[var(--text-title)] font-semibold' : ''
              }`}
            >
              Modlog
            </button>
            <button
              type="button"
              onClick={() => setRoute({ page: 'staff' })}
              className={`hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer ${
                route.page === 'staff' ? 'text-[var(--text-title)] font-semibold' : ''
              }`}
            >
              {staffUser ? `Staff (${staffUser.role})` : 'Staff'}
            </button>
          </nav>

          {/* Zone 3: Desktop install + theme toggle / Mobile install + theme + menu */}
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton pwa={pwa} variant="header" onNotify={notify} />

            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-[12.5px] font-medium bg-[var(--bg-input)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
              title="Switch between Obsidian (dark) and Yotsuba B (light)"
            >
              {theme === 'light' ? (
                <>
                  <Moon className="w-3.5 h-3.5" />
                  Obsidian
                </>
              ) : (
                <>
                  <Sun className="w-3.5 h-3.5" />
                  Yotsuba B
                </>
              )}
            </button>

            <PWAInstallButton pwa={pwa} variant="icon" onNotify={notify} />

            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              aria-label={theme === 'light' ? 'Switch to Obsidian dark theme' : 'Switch to Yotsuba B light theme'}
              className="md:hidden min-w-[44px] min-h-[44px] flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] cursor-pointer"
            >
              {theme === 'light' ? (
                <Moon className="w-[18px] h-[18px]" />
              ) : (
                <Sun className="w-[18px] h-[18px]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open board navigation menu"
              className="md:hidden min-h-[44px] px-3 inline-flex items-center gap-1.5 text-[13px] font-medium bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Menu className="w-4 h-4" />
              <span>Boards</span>
            </button>
          </div>
        </div>

        {/* Desktop Classic Compact Board Jump Strip */}
        <div className="hidden md:block bg-[var(--bg-surface-alt)] border-t border-[var(--border-hairline)]">
          <div className="seichan-container px-4 h-[30px] flex items-center gap-3 overflow-x-auto text-[12px] font-mono-tabular">
            <span className="text-[var(--text-muted)] shrink-0">[</span>
            {boards.map((b, i) => (
              <React.Fragment key={b.slug}>
                <button
                  type="button"
                  onClick={() => openBoard(b.slug, 'index')}
                  className={`hover:text-[var(--text-link-hover)] hover:underline whitespace-nowrap shrink-0 cursor-pointer ${
                    (route.page === 'board' || route.page === 'thread') &&
                    route.slug === b.slug
                      ? 'font-bold text-[var(--text-title)]'
                      : 'text-[var(--text-link)]'
                  }`}
                >
                  /{b.slug}/
                </button>
                {i < boards.length - 1 && (
                  <span className="text-[var(--text-muted)]" aria-hidden="true">/</span>
                )}
              </React.Fragment>
            ))}
            <span className="text-[var(--text-muted)] shrink-0">]</span>

            <div className="ml-auto flex items-center gap-3 font-sans shrink-0">
              <button
                type="button"
                onClick={() => {
                  setLoungeOpen(true);
                  setLoungeUnread(0);
                }}
                className="inline-flex items-center gap-1 text-[12px] text-[var(--text-link)] hover:text-[var(--text-link-hover)] hover:underline whitespace-nowrap cursor-pointer"
                title="Open The Lounge real-time global chat"
              >
                <MessageCircle className="w-3 h-3" />
                <span>
                  Lounge{loungeUnread > 0 ? ` (${loungeUnread})` : ''}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setWatcherOpen((v) => !v)}
                className="inline-flex items-center gap-1 text-[12px] text-[var(--text-link)] hover:text-[var(--text-link-hover)] hover:underline whitespace-nowrap cursor-pointer"
                title="Toggle live Thread Watcher (shortcut: W)"
              >
                <Bookmark className="w-3 h-3" />
                <span>
                  Watch{ext.totalUnreadWatched > 0 ? ` (+${ext.totalUnreadWatched})` : ext.watched.length > 0 ? ` (${ext.watched.length})` : ''}
                </span>
              </button>
              <button
                type="button"
                onClick={() => ext.updatePref('wideLayout', !ext.prefs.wideLayout)}
                className="inline-flex items-center gap-1 text-[12px] text-[var(--text-link)] hover:text-[var(--text-link-hover)] hover:underline whitespace-nowrap cursor-pointer"
                title={
                  ext.prefs.wideLayout
                    ? 'Switch to centered 1220px Container layout'
                    : 'Expand to Full Width layout'
                }
              >
                {ext.prefs.wideLayout ? (
                  <Minimize2 className="w-3 h-3" />
                ) : (
                  <Maximize2 className="w-3 h-3" />
                )}
                <span>{ext.prefs.wideLayout ? 'Full Width' : 'Container'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !ext.prefs.lurkerMode;
                  ext.updatePref('lurkerMode', next);
                  notify(
                    next
                      ? 'Lurker mode on — read-only browsing (all reply boxes hidden).'
                      : 'Poster mode on — reply and upload controls restored.'
                  );
                }}
                className={`inline-flex items-center gap-1 text-[12px] hover:underline whitespace-nowrap cursor-pointer ${
                  ext.prefs.lurkerMode
                    ? 'font-semibold text-[var(--text-subject)]'
                    : 'text-[var(--text-link)] hover:text-[var(--text-link-hover)]'
                }`}
                title={
                  ext.prefs.lurkerMode
                    ? 'Currently in Read-Only Lurker Mode — click to show reply & posting controls'
                    : 'Switch to Read-Only Lurker Mode (hides all reply & upload controls)'
                }
              >
                {ext.prefs.lurkerMode ? (
                  <Eye className="w-3 h-3" />
                ) : (
                  <MessageSquarePlus className="w-3 h-3" />
                )}
                <span>{ext.prefs.lurkerMode ? 'Lurker (RO)' : 'Poster'}</span>
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="inline-flex items-center gap-1 text-[12px] text-[var(--text-link)] hover:text-[var(--text-link-hover)] hover:underline whitespace-nowrap cursor-pointer"
                title="Configure built-in 4chan X features, filters, and shortcuts"
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>4chan X</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Touch-Sized Horizontal Board Strip (scrolls cleanly with content to protect sticky budget) */}
      <nav
        aria-label="Quick board switcher"
        className="md:hidden bg-[var(--bg-surface-alt)] border-b border-[var(--border-hairline)]"
      >
        <div className="flex items-stretch overflow-x-auto no-scrollbar px-2">
          {boards.map((b) => {
            const isActive =
              (route.page === 'board' || route.page === 'thread') &&
              route.slug === b.slug;
            return (
              <button
                key={b.slug}
                type="button"
                onClick={() => openBoard(b.slug, 'index')}
                className={`min-h-[44px] px-3.5 inline-flex items-center gap-1.5 text-[13px] font-mono-tabular whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  isActive
                    ? 'border-[var(--text-title)] text-[var(--text-title)] font-semibold'
                    : 'border-transparent text-[var(--text-link)]'
                }`}
              >
                <span>/{b.slug}/</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => openBoard(currentBoardSlug, 'catalog')}
            className={`ml-auto min-h-[44px] px-3.5 inline-flex items-center text-[12.5px] font-medium whitespace-nowrap shrink-0 border-b-2 cursor-pointer ${
              route.page === 'board' && route.view === 'catalog'
                ? 'border-[var(--text-title)] text-[var(--text-title)]'
                : 'border-transparent text-[var(--text-muted)]'
            }`}
          >
            Catalog
          </button>
        </div>
      </nav>

      {/* Main Content */}
      <main className="flex-1">
        {loading && !threadDetail && route.page !== 'directory' && (
          <div className="seichan-container px-4 py-12 text-center text-[13.5px] text-[var(--text-muted)]">
            Loading…
          </div>
        )}

        {loadError && (route.page === 'board' || route.page === 'overboard' || route.page === 'thread') && (
          <div className="max-w-[560px] mx-auto px-4 py-12 text-center space-y-3">
            <p className="text-[14px] text-[var(--text-danger)] m-0">{loadError}</p>
            <button
              type="button"
              onClick={() => setRoute({ page: 'directory' })}
              className="px-4 py-2 text-[13px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] cursor-pointer"
            >
              Return to Boards
            </button>
          </div>
        )}

        {route.page === 'directory' && (
          <DirectoryView
            boards={boards}
            modlog={modlog}
            onOpenBoard={openBoard}
            onOpenOverboard={openOverboard}
            onOpenModlog={() => {
              setRoute({ page: 'modlog' });
              refreshModlog();
            }}
            onOpenRules={() => setRoute({ page: 'rules' })}
          />
        )}

        {route.page === 'overboard' && !loadError && (
          <BoardView
            board={OVERBOARD_BOARD}
            isOverboard
            threads={catalogThreads}
            galleryItems={galleryItems}
            viewMode={route.view}
            hiddenPosts={hiddenPosts}
            staffUser={staffUser}
            prefs={ext.prefs}
            wideLayout={ext.prefs.wideLayout}
            onToggleWideLayout={() => ext.updatePref('wideLayout', !ext.prefs.wideLayout)}
            myPosts={ext.myPosts}
            isWatching={ext.isWatching}
            onToggleWatch={ext.toggleWatch}
            matchesClientFilter={ext.matchesClientFilter}
            onPostCreated={(postNo) => ext.recordMyPost(postNo)}
            onChangeView={(view) => setRoute({ page: 'overboard', view })}
            onOpenThread={(id, scrollTo, boardSlug) =>
              openThread(boardSlug || currentBoardSlug, id, scrollTo)
            }
            onToggleHide={handleToggleHide}
            onReport={(post) => setReportPost(post)}
            onOpenLightbox={openPostLightbox}
            onOpenGalleryLightbox={(items, index) =>
              setLightbox({
                items: items.map(galleryItemToLightbox),
                index,
              })
            }
            onStaffDelete={handleStaffDelete}
            onStaffBan={(post) => setBanPost(post)}
            onStaffToggleFlag={handleStaffToggleFlag}
            onQuoteHover={(postNo, rect) => {
              const post = lookupPost(postNo);
              if (post) setHoverPreview({ post, rect });
            }}
            onQuoteLeave={() => setHoverPreview(null)}
            onImageHover={(post, rect) => setImagePreview({ post, rect })}
            onImageLeave={() => setImagePreview(null)}
            onNotify={notify}
          />
        )}

        {route.page === 'board' && activeBoard && !loadError && (
          <BoardView
            board={activeBoard}
            threads={catalogThreads}
            galleryItems={galleryItems}
            viewMode={route.view}
            hiddenPosts={hiddenPosts}
            staffUser={staffUser}
            prefs={ext.prefs}
            wideLayout={ext.prefs.wideLayout}
            onToggleWideLayout={() => ext.updatePref('wideLayout', !ext.prefs.wideLayout)}
            myPosts={ext.myPosts}
            isWatching={ext.isWatching}
            onToggleWatch={ext.toggleWatch}
            matchesClientFilter={ext.matchesClientFilter}
            onPostCreated={(postNo) => {
              ext.recordMyPost(postNo);
              if (ext.prefs.autoWatchOnReply) {
                ext.ensureWatching(activeBoard.slug, postNo, `Thread No.${postNo}`, 0);
              }
            }}
            onChangeView={(view) => setRoute({ page: 'board', slug: route.slug, view })}
            onOpenThread={(id, scrollTo, boardSlug) =>
              openThread(boardSlug || route.slug, id, scrollTo)
            }
            onToggleHide={handleToggleHide}
            onReport={(post) => setReportPost(post)}
            onOpenLightbox={openPostLightbox}
            onOpenGalleryLightbox={(items, index) =>
              setLightbox({
                items: items.map(galleryItemToLightbox),
                index,
              })
            }
            onStaffDelete={handleStaffDelete}
            onStaffBan={(post) => setBanPost(post)}
            onStaffToggleFlag={handleStaffToggleFlag}
            onQuoteHover={(postNo, rect) => {
              const post = lookupPost(postNo);
              if (post) setHoverPreview({ post, rect });
            }}
            onQuoteLeave={() => setHoverPreview(null)}
            onImageHover={(post, rect) => setImagePreview({ post, rect })}
            onImageLeave={() => setImagePreview(null)}
            onNotify={notify}
          />
        )}

        {route.page === 'thread' && threadDetail && !loadError && (
          <ThreadView
            detail={threadDetail}
            highlightedPostNo={highlightedPostNo}
            hiddenPosts={hiddenPosts}
            staffUser={staffUser}
            wsStatus={wsStatus}
            prefs={ext.prefs}
            wideLayout={ext.prefs.wideLayout}
            threadStyle={ext.prefs.threadStyle}
            onChangeThreadStyle={(style) => ext.updatePref('threadStyle', style)}
            onToggleWideLayout={() => ext.updatePref('wideLayout', !ext.prefs.wideLayout)}
            myPosts={ext.myPosts}
            isWatched={ext.isWatching(threadDetail.board.slug, threadDetail.op.no)}
            matchesClientFilter={ext.matchesClientFilter}
            onToggleWatch={() =>
              ext.toggleWatch(
                threadDetail.board.slug,
                threadDetail.op.no,
                threadDetail.op.subject || truncateSnippet(threadDetail.op.comment, 48),
                threadDetail.replyCount
              )
            }
            onToggleWatcherPanel={() => setWatcherOpen((v) => !v)}
            onArchiveThread={async () => {
              await api.archiveThread(threadDetail.board.slug, threadDetail.op.no);
              setArchiveSignal((n) => n + 1);
              notify(`Archived /${threadDetail.board.slug}/ No.${threadDetail.op.no}.`);
            }}
            onPostCreated={(postNo) => {
              ext.recordMyPost(postNo);
              if (ext.prefs.autoWatchOnReply) {
                ext.ensureWatching(
                  threadDetail.board.slug,
                  threadDetail.op.no,
                  threadDetail.op.subject || truncateSnippet(threadDetail.op.comment, 48),
                  threadDetail.replyCount + 1
                );
              }
            }}
            onBackToBoard={(view = 'index') => openBoard(route.slug, view)}
            onToggleHide={handleToggleHide}
            onReport={(post) => setReportPost(post)}
            onOpenAlbum={(items, index) => setLightbox({ items, index })}
            onStaffDelete={handleStaffDelete}
            onStaffBan={(post) => setBanPost(post)}
            onStaffToggleFlag={handleStaffToggleFlag}
            onQuoteHover={(postNo, rect) => {
              const post = lookupPost(postNo);
              if (post) setHoverPreview({ post, rect });
            }}
            onQuoteLeave={() => setHoverPreview(null)}
            onImageHover={(post, rect) => setImagePreview({ post, rect })}
            onImageLeave={() => setImagePreview(null)}
            onHighlightPost={(no) => {
              setHighlightedPostNo(no);
              setTimeout(() => setHighlightedPostNo(null), 1700);
            }}
            onNotify={notify}
          />
        )}

        {route.page === 'archive' && (
          <ArchiveReaderView
            boards={boards}
            staffUser={staffUser}
            archiveSignal={archiveSignal}
            onNotify={notify}
            onOpenLiveThread={(board, threadNo) => openThread(board, threadNo)}
          />
        )}

        {route.page === 'modlog' && <ModlogView entries={modlog} />}
        {route.page === 'rules' && <RulesView boards={boards} />}

        {route.page === 'staff' && (
          <StaffPanel
            staffUser={staffUser}
            boards={boards}
            reports={reports}
            modlog={modlog}
            onAuthChange={(token, user) => {
              setStaffToken(token);
              setStaffTokenState(token);
              setStaffUser(user);
              if (route.page === 'staff' && user) refreshReports();
            }}
            onRefreshBoards={refreshBoards}
            onRefreshReports={refreshReports}
            onOpenThread={(board, threadNo) => openThread(board, threadNo)}
            onNotify={notify}
          />
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="mt-12 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-alt)] py-5 px-4 text-center text-[12px] text-[var(--text-muted)] space-y-1">
        <p className="m-0">
          Seichan · Modern TypeScript Imageboard · Obsidian &amp; Yotsuba B Themes
        </p>
        <p className="m-0">
          <button
            type="button"
            onClick={() => {
              setRoute({ page: 'archive' });
              setArchiveSignal((n) => n + 1);
            }}
            className="text-[var(--text-link)] hover:underline cursor-pointer"
          >
            Archive &amp; Reader
          </button>
          {' · '}
          <button
            type="button"
            onClick={() => setRoute({ page: 'rules' })}
            className="text-[var(--text-link)] hover:underline cursor-pointer"
          >
            Rules &amp; API
          </button>
          {' · '}
          <button
            type="button"
            onClick={() => {
              setRoute({ page: 'modlog' });
              refreshModlog();
            }}
            className="text-[var(--text-link)] hover:underline cursor-pointer"
          >
            Public Modlog
          </button>
          {' · '}
          <button
            type="button"
            onClick={() => setRoute({ page: 'staff' })}
            className="text-[var(--text-link)] hover:underline cursor-pointer"
          >
            Staff Console
          </button>
          {' · '}
          <a
            href="/noscript"
            className="text-[var(--text-link)] hover:underline"
          >
            No-JS Mode
          </a>
          {!pwa.isInstalled && (
            <>
              {' · '}
              <button
                type="button"
                onClick={() => pwa.triggerInstall()}
                className="text-[var(--text-link)] hover:underline cursor-pointer"
              >
                Install App
              </button>
            </>
          )}
        </p>
      </footer>

      {/* Overlays & Popovers */}
      <LightboxModal
        items={lightbox?.items || []}
        index={lightbox?.index ?? 0}
        onChangeIndex={(index) =>
          setLightbox((prev) => (prev ? { ...prev, index } : null))
        }
        onJumpToPost={(board, threadNo, postNo) => openThread(board, threadNo, postNo)}
        onClose={() => setLightbox(null)}
      />
      <ReportModal
        post={reportPost}
        onClose={() => setReportPost(null)}
        onSubmit={async (reason) => {
          if (!reportPost) return;
          await api.createReport(reportPost.board, reportPost.no, reason);
          notify(`Reported /${reportPost.board}/ No.${reportPost.no}.`);
        }}
      />
      <BanModal
        post={banPost}
        onClose={() => setBanPost(null)}
        onSubmit={async (opts) => {
          if (!banPost) return;
          await api.createBan({
            board: banPost.board,
            postNo: banPost.no,
            ...opts,
          });
          notify(`Issued ban for /${banPost.board}/ No.${banPost.no}.`);
        }}
      />
      <QuotePreviewPopover
        post={hoverPreview?.post || null}
        rect={hoverPreview?.rect || null}
      />
      <ImageHoverPreview
        post={ext.prefs.imageHoverPreview ? imagePreview?.post || null : null}
        rect={ext.prefs.imageHoverPreview ? imagePreview?.rect || null : null}
      />
      <ThreadWatcherPanel
        open={watcherOpen}
        watched={ext.watched}
        onClose={() => setWatcherOpen(false)}
        onOpenThread={(board, threadNo) => {
          setWatcherOpen(false);
          openThread(board, threadNo);
        }}
        onRemove={ext.removeWatched}
        onMarkAllRead={() => {
          ext.watched.forEach((w) => ext.markThreadRead(w.board, w.threadNo, w.latestCount));
        }}
      />
      <ChanXSettingsModal
        open={settingsOpen}
        prefs={ext.prefs}
        filterRules={ext.filterRules}
        myPostCount={ext.myPosts.size}
        hiddenCount={hiddenPosts.size}
        onClose={() => setSettingsOpen(false)}
        onUpdatePref={ext.updatePref}
        onAddFilter={ext.addFilterRule}
        onToggleFilter={ext.toggleFilterRule}
        onRemoveFilter={ext.removeFilterRule}
        onClearMyPosts={() => {
          ext.clearMyPosts();
          notify('Cleared saved (You) post list.');
        }}
        onClearHiddenPosts={() => {
          setHiddenPosts(new Set());
          try {
            localStorage.removeItem(HIDDEN_STORAGE_KEY);
          } catch {
            // Ignore storage errors
          }
          notify('Unhid all posts.');
        }}
      />

      <MobileNavSheet
        open={mobileNavOpen}
        boards={boards}
        activeBoardSlug={
          route.page === 'board' || route.page === 'thread' ? route.slug : null
        }
        activePage={route.page}
        theme={theme}
        wideLayout={ext.prefs.wideLayout}
        lurkerMode={ext.prefs.lurkerMode}
        staffUser={staffUser}
        unreadWatched={ext.totalUnreadWatched}
        loungeUnread={loungeUnread}
        onClose={() => setMobileNavOpen(false)}
        onGoDirectory={() => {
          setRoute({ page: 'directory' });
          refreshBoards();
          refreshModlog();
        }}
        onOpenOverboard={() => openOverboard('card')}
        onOpenLounge={() => {
          setLoungeOpen(true);
          setLoungeUnread(0);
        }}
        onOpenBoard={openBoard}
        onOpenArchive={() => {
          setRoute({ page: 'archive' });
          setArchiveSignal((n) => n + 1);
        }}
        onOpenWatcher={() => setWatcherOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenModlog={() => {
          setRoute({ page: 'modlog' });
          refreshModlog();
        }}
        onOpenRules={() => setRoute({ page: 'rules' })}
        onOpenStaff={() => setRoute({ page: 'staff' })}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onToggleWideLayout={() => ext.updatePref('wideLayout', !ext.prefs.wideLayout)}
        onToggleLurkerMode={() => {
          const next = !ext.prefs.lurkerMode;
          ext.updatePref('lurkerMode', next);
          notify(
            next
              ? 'Lurker mode on — read-only browsing.'
              : 'Poster mode on — reply controls restored.'
          );
        }}
        installSection={
          !pwa.isInstalled ? (
            <PWAInstallButton
              pwa={pwa}
              variant="menu"
              onAfterClick={() => setMobileNavOpen(false)}
              onNotify={notify}
            />
          ) : undefined
        }
      />

      <LoungePanel
        open={loungeOpen}
        messages={loungeMessages}
        identity={loungeIdentity}
        viewerCount={viewerCount}
        wsStatus={wsStatus}
        onSend={async (text) => {
          const res = await api.sendLoungeMessage(text);
          setLoungeIdentity(res.identity);
          setLoungeMessages((prev) =>
            prev.some((m) => m.id === res.message.id)
              ? prev
              : [...prev, res.message].slice(-100)
          );
        }}
        onClose={() => setLoungeOpen(false)}
      />

      <PWAInstallBanner pwa={pwa} onNotify={notify} />
      <PWAInstallGuideModal pwa={pwa} onNotify={notify} />
      <OfflineIndicator />

      {/* Non-blocking Toast */}
      {toast && (
        <div
          role="status"
          className={`fixed top-24 right-4 z-50 px-3.5 py-2.5 text-[13px] font-medium border shadow-md ${
            toast.tone === 'error'
              ? 'bg-[var(--bg-surface)] text-[var(--text-danger)] border-[var(--text-danger)]'
              : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-strong)]'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}
