import { useCallback, useEffect, useState } from 'react';
import type {
  ClientFilterRule,
  ExtensionPrefs,
  Post,
  WatchedThread,
} from '../../shared/types';

const PREFS_KEY = 'vichan_next_ext_prefs';
const WATCHED_KEY = 'vichan_next_watched_threads';
const MY_POSTS_KEY = 'vichan_next_you_posts';
const FILTERS_KEY = 'vichan_next_client_filters';

export const DEFAULT_EXT_PREFS: ExtensionPrefs = {
  imageHoverPreview: true,
  youTags: true,
  relativeTimestamps: false,
  tabUnreadCount: true,
  compactMode: false,
  keyboardShortcuts: true,
  autoQuoteSelection: true,
  autoWatchOnReply: true,
  threadMasks: true,
  wideLayout: false,
  threadStyle: 'classic',
  lurkerMode: false,
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota or storage restriction errors
  }
}

export function useChanExtensions() {
  const [prefs, setPrefs] = useState<ExtensionPrefs>(() => ({
    ...DEFAULT_EXT_PREFS,
    ...readStorage<Partial<ExtensionPrefs>>(PREFS_KEY, {}),
  }));

  const [watched, setWatched] = useState<WatchedThread[]>(() =>
    readStorage<WatchedThread[]>(WATCHED_KEY, [])
  );

  const [myPosts, setMyPosts] = useState<Set<number>>(
    () => new Set<number>(readStorage<number[]>(MY_POSTS_KEY, []))
  );

  const [filterRules, setFilterRules] = useState<ClientFilterRule[]>(() =>
    readStorage<ClientFilterRule[]>(FILTERS_KEY, [])
  );

  useEffect(() => {
    writeStorage(PREFS_KEY, prefs);
  }, [prefs]);

  useEffect(() => {
    writeStorage(WATCHED_KEY, watched);
  }, [watched]);

  useEffect(() => {
    writeStorage(MY_POSTS_KEY, Array.from(myPosts).slice(-500));
  }, [myPosts]);

  useEffect(() => {
    writeStorage(FILTERS_KEY, filterRules);
  }, [filterRules]);

  const updatePref = useCallback(
    <K extends keyof ExtensionPrefs>(key: K, value: ExtensionPrefs[K]) => {
      setPrefs((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const isWatching = useCallback(
    (board: string, threadNo: number) =>
      watched.some((w) => w.key === `${board}:${threadNo}`),
    [watched]
  );

  const toggleWatch = useCallback(
    (board: string, threadNo: number, title: string, replyCount: number) => {
      const key = `${board}:${threadNo}`;
      setWatched((prev) => {
        if (prev.some((w) => w.key === key)) {
          return prev.filter((w) => w.key !== key);
        }
        return [
          {
            key,
            board,
            threadNo,
            title: (title || `Thread No.${threadNo}`).slice(0, 64),
            lastSeenCount: replyCount,
            latestCount: replyCount,
            addedAt: new Date().toISOString(),
          },
          ...prev,
        ].slice(0, 40);
      });
    },
    []
  );

  const ensureWatching = useCallback(
    (board: string, threadNo: number, title: string, replyCount: number) => {
      const key = `${board}:${threadNo}`;
      setWatched((prev) => {
        if (prev.some((w) => w.key === key)) return prev;
        return [
          {
            key,
            board,
            threadNo,
            title: (title || `Thread No.${threadNo}`).slice(0, 64),
            lastSeenCount: replyCount,
            latestCount: replyCount,
            addedAt: new Date().toISOString(),
          },
          ...prev,
        ].slice(0, 40);
      });
    },
    []
  );

  const markThreadRead = useCallback(
    (board: string, threadNo: number, replyCount: number) => {
      const key = `${board}:${threadNo}`;
      setWatched((prev) =>
        prev.map((w) =>
          w.key === key
            ? {
                ...w,
                lastSeenCount: Math.max(w.lastSeenCount, replyCount),
                latestCount: Math.max(w.latestCount, replyCount),
              }
            : w
        )
      );
    },
    []
  );

  const bumpWatchedCount = useCallback(
    (board: string, threadNo: number, currentlyViewing: boolean) => {
      const key = `${board}:${threadNo}`;
      setWatched((prev) =>
        prev.map((w) => {
          if (w.key !== key) return w;
          const next = w.latestCount + 1;
          return {
            ...w,
            latestCount: next,
            lastSeenCount: currentlyViewing ? next : w.lastSeenCount,
          };
        })
      );
    },
    []
  );

  const removeWatched = useCallback((key: string) => {
    setWatched((prev) => prev.filter((w) => w.key !== key));
  }, []);

  const recordMyPost = useCallback((postNo: number) => {
    setMyPosts((prev) => {
      const next = new Set(prev);
      next.add(postNo);
      return next;
    });
  }, []);

  const clearMyPosts = useCallback(() => {
    setMyPosts(new Set());
  }, []);

  const addFilterRule = useCallback(
    (pattern: string, target: ClientFilterRule['target']) => {
      const clean = pattern.trim();
      if (!clean) return;
      setFilterRules((prev) => [
        {
          id: `cf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          pattern: clean.slice(0, 80),
          target,
          enabled: true,
        },
        ...prev,
      ]);
    },
    []
  );

  const toggleFilterRule = useCallback((id: string) => {
    setFilterRules((prev) =>
      prev.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r))
    );
  }, []);

  const removeFilterRule = useCallback((id: string) => {
    setFilterRules((prev) => prev.filter((r) => r.id !== id));
  }, []);

  const matchesClientFilter = useCallback(
    (post: Post): string | null => {
      for (const rule of filterRules) {
        if (!rule.enabled || !rule.pattern.trim()) continue;
        const needle = rule.pattern.toLowerCase();
        if (rule.target === 'comment') {
          if (
            post.comment.toLowerCase().includes(needle) ||
            (post.subject || '').toLowerCase().includes(needle)
          ) {
            return rule.pattern;
          }
        } else if (rule.target === 'name') {
          const combined = `${post.name} ${post.tripcode || ''}`.toLowerCase();
          if (combined.includes(needle)) return rule.pattern;
        } else if (rule.target === 'posterId') {
          if ((post.posterId || '').toLowerCase().includes(needle)) return rule.pattern;
        }
      }
      return null;
    },
    [filterRules]
  );

  const totalUnreadWatched = watched.reduce(
    (sum, w) => sum + Math.max(0, w.latestCount - w.lastSeenCount),
    0
  );

  return {
    prefs,
    updatePref,
    watched,
    totalUnreadWatched,
    isWatching,
    toggleWatch,
    ensureWatching,
    markThreadRead,
    bumpWatchedCount,
    removeWatched,
    myPosts,
    recordMyPost,
    clearMyPosts,
    filterRules,
    addFilterRule,
    toggleFilterRule,
    removeFilterRule,
    matchesClientFilter,
  };
}
