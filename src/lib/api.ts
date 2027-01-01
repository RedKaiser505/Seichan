import type {
  ArchivedThread,
  ArchivedThreadSummary,
  AuthSessionUser,
  AuthStatus,
  Ban,
  Board,
  ChallengePayload,
  CreatePostInput,
  GalleryItem,
  LoungeMessage,
  ModlogEntry,
  Post,
  Report,
  StaffRole,
  StaffUser,
  ThreadDetail,
  ThreadSummary,
  WordFilter,
} from '../../shared/types';

// In-memory staff Bearer token (never persisted to localStorage or sessionStorage).
let memoryStaffToken: string | null = null;

export function setStaffToken(token: string | null): void {
  memoryStaffToken = token;
}

export function getStaffToken(): string | null {
  return memoryStaffToken;
}

// Convenience 30-min anonymous IP-bound upload pass (NOT a staff auth token).
const POST_PASS_KEY = 'seichan_upload_pass';
export function getPostPass(): string | null {
  try {
    const raw = sessionStorage.getItem(POST_PASS_KEY);
    if (!raw) return null;
    const exp = Number(raw.split('.')[0]);
    if (!Number.isFinite(exp) || exp < Date.now()) {
      sessionStorage.removeItem(POST_PASS_KEY);
      return null;
    }
    return raw;
  } catch {
    return null;
  }
}

export function setPostPass(token: string | null): void {
  try {
    if (token) sessionStorage.setItem(POST_PASS_KEY, token);
    else sessionStorage.removeItem(POST_PASS_KEY);
  } catch {
    // Ignore storage restriction
  }
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryStaffToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${memoryStaffToken}`);
  }

  const res = await fetch(url, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`) as Error & {
      status?: number;
      refreshChallenge?: boolean;
      clearPass?: boolean;
    };
    err.status = res.status;
    err.refreshChallenge = Boolean(data?.refreshChallenge);
    err.clearPass = Boolean(data?.clearPass);
    throw err;
  }

  return data as T;
}

export const api = {
  getBoards: () => requestJson<{ boards: Board[] }>('/api/boards.json'),
  getOverboard: () =>
    requestJson<{ boards: Board[]; threads: ThreadSummary[]; items: GalleryItem[] }>('/api/overboard.json'),
  getLounge: () =>
    requestJson<{
      messages: LoungeMessage[];
      identity: { handle: string; color: string };
      viewerCount: number;
    }>('/api/lounge'),
  sendLoungeMessage: (text: string) =>
    requestJson<{ message: LoungeMessage; identity: { handle: string; color: string } }>('/api/lounge', {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),
  getCatalog: (board: string) =>
    requestJson<{ board: Board; threads: ThreadSummary[] }>(`/api/${encodeURIComponent(board)}/catalog.json`),
  getBoardGallery: (board: string) =>
    requestJson<{ board: Board; items: GalleryItem[] }>(`/api/${encodeURIComponent(board)}/gallery.json`),
  getThread: (board: string, id: number) =>
    requestJson<ThreadDetail>(`/api/${encodeURIComponent(board)}/thread/${id}.json`),
  getModlog: () => requestJson<{ entries: ModlogEntry[] }>('/api/modlog'),
  getChallenge: () => requestJson<ChallengePayload>('/api/challenge'),

  createThread: (board: string, input: CreatePostInput) =>
    requestJson<{ post: Post; threadNo: number; postPass?: string }>(`/api/${encodeURIComponent(board)}/threads`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  createReply: (board: string, threadId: number, input: CreatePostInput) =>
    requestJson<{ post: Post; threadNo: number; postPass?: string }>(
      `/api/${encodeURIComponent(board)}/thread/${threadId}/reply`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    ),

  createReport: (board: string, postNo: number, reason: string) =>
    requestJson<{ report: Report }>('/api/reports', {
      method: 'POST',
      body: JSON.stringify({ board, postNo, reason }),
    }),

  // Staff Auth
  getAuthStatus: () => requestJson<AuthStatus>('/api/auth/status'),
  claimAdmin: (username: string, password: string) =>
    requestJson<{ token: string; user: AuthSessionUser }>('/api/auth/claim-admin', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  login: (username: string, password: string) =>
    requestJson<{ token: string; user: AuthSessionUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  logout: () => requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  getMe: () => requestJson<{ user: AuthSessionUser }>('/api/auth/me'),

  // Moderation
  getReports: () => requestJson<{ reports: Report[] }>('/api/mod/reports'),
  resolveReport: (id: string, status: 'dismissed' | 'actioned') =>
    requestJson<{ report: Report }>(`/api/mod/reports/${encodeURIComponent(id)}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    }),
  deletePost: (board: string, no: number, reason?: string) =>
    requestJson<{ ok: boolean; isThread: boolean; threadId: number }>(
      `/api/mod/posts/${encodeURIComponent(board)}/${no}`,
      {
        method: 'DELETE',
        body: JSON.stringify({ reason }),
      }
    ),
  toggleThreadFlag: (board: string, threadId: number, flag: 'sticky' | 'locked') =>
    requestJson<{ op: Post }>(
      `/api/mod/threads/${encodeURIComponent(board)}/${threadId}/toggle`,
      {
        method: 'POST',
        body: JSON.stringify({ flag }),
      }
    ),
  getBans: () => requestJson<{ bans: Ban[] }>('/api/mod/bans'),
  createBan: (input: {
    board: string;
    postNo: number;
    boardScope: string;
    reason: string;
    durationHours: number | null;
    publicNotice: boolean;
  }) =>
    requestJson<{ ban: Ban }>('/api/mod/bans', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  liftBan: (id: string) =>
    requestJson<{ ban: Ban }>(`/api/mod/bans/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Admin
  createBoard: (input: {
    slug: string;
    title: string;
    subtitle: string;
    rules: string;
    imageRequired: boolean;
    posterIdsEnabled: boolean;
    bumpLimit: number;
    maxFileSizeMb: number;
  }) =>
    requestJson<{ board: Board }>('/api/mod/boards', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  deleteBoard: (slug: string) =>
    requestJson<{ ok: boolean }>(`/api/mod/boards/${encodeURIComponent(slug)}`, {
      method: 'DELETE',
    }),
  getFilters: () => requestJson<{ filters: WordFilter[] }>('/api/mod/filters'),
  saveFilters: (filters: WordFilter[]) =>
    requestJson<{ filters: WordFilter[] }>('/api/mod/filters', {
      method: 'PUT',
      body: JSON.stringify({ filters }),
    }),
  getStaff: () => requestJson<{ staff: StaffUser[] }>('/api/mod/staff'),
  createStaff: (username: string, password: string, role: StaffRole) =>
    requestJson<{ user: StaffUser }>('/api/mod/staff', {
      method: 'POST',
      body: JSON.stringify({ username, password, role }),
    }),
  deleteStaff: (username: string) =>
    requestJson<{ ok: boolean }>(`/api/mod/staff/${encodeURIComponent(username)}`, {
      method: 'DELETE',
    }),

  // Thread Archive
  getArchives: (board?: string, q?: string) => {
    const params = new URLSearchParams();
    if (board && board !== 'all') params.set('board', board);
    if (q && q.trim()) params.set('q', q.trim());
    const qs = params.toString();
    return requestJson<{ archives: ArchivedThreadSummary[] }>(`/api/archive${qs ? `?${qs}` : ''}`);
  },
  getArchive: (id: string) =>
    requestJson<{ archive: ArchivedThread }>(`/api/archive/${encodeURIComponent(id)}`),
  archiveThread: (board: string, threadId: number) =>
    requestJson<{ archive: ArchivedThread }>(
      `/api/${encodeURIComponent(board)}/thread/${threadId}/archive`,
      { method: 'POST' }
    ),
  deleteArchive: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/mod/archive/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Read-only 4chan API reader (server strictly pinned to a.4cdn.org)
  readExternal4chanCatalog: (board: string) =>
    requestJson<{
      board: string;
      source: string;
      threads: Array<{
        no: number;
        subject: string;
        comment: string;
        replyCount: number;
        imageCount: number;
        createdAt: string;
        name: string;
      }>;
    }>(`/api/reader/4chan/${encodeURIComponent(board)}/catalog.json`),
  readExternal4chanThread: (board: string, threadId: number) =>
    requestJson<{
      board: string;
      source: string;
      threadNo: number;
      posts: Array<Post & { originalFilename?: string }>;
    }>(`/api/reader/4chan/${encodeURIComponent(board)}/thread/${threadId}.json`),
};
