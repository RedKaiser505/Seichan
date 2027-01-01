export type StaffRole = 'janitor' | 'mod' | 'admin';
export type ThreadStyle = 'classic' | 'wide' | 'feed' | 'split';

export interface Attachment {
  filename: string; // Stored filename or local /src/assets path
  url: string;
  thumbnailUrl?: string; // Lightweight generated JPEG thumbnail/poster
  originalName: string;
  mime: 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp' | 'video/webm' | 'video/mp4';
  kind?: 'image' | 'video';
  durationSec?: number;
  size: number;
  width: number;
  height: number;
  spoiler: boolean;
  metadataStripped: boolean;
}

export interface Post {
  no: number;
  board: string;
  threadId: number; // 0 if OP (matches classic vichan resto=0)
  subject?: string;
  name: string;
  tripcode?: string;
  capcode?: StaffRole;
  posterId?: string; // Daily rotating HMAC ID per board
  maskName?: string; // Per-thread anonymous mask identity (Everiot-style)
  maskColor?: string;
  comment: string;
  options: {
    sage?: boolean;
    noko?: boolean;
  };
  attachment?: Attachment;
  attachments?: Attachment[]; // Multi-image theme drops (up to 4 per post; attachment mirrors [0])
  createdAt: string;
  bumpedAt?: string; // Present on OP
  sticky?: boolean;
  locked?: boolean;
  bannedNotice?: string; // e.g. "(USER WAS BANNED FOR THIS POST)"
  // Staff-only transient hash (stripped on public endpoints)
  posterHashPreview?: string;
}

export interface ThreadSummary {
  op: Post;
  replies: Post[]; // Latest replies preview in index view
  replyCount: number;
  imageCount: number;
  omittedPosts: number;
  omittedImages: number;
}

export interface ThreadDetail {
  board: Board;
  op: Post;
  replies: Post[];
  replyCount: number;
  imageCount: number;
}

export interface Board {
  slug: string;
  title: string;
  subtitle: string;
  rules: string[];
  bumpLimit: number;
  imageRequired: boolean;
  posterIdsEnabled: boolean;
  maxFileSizeMb: number;
  threadCount: number;
  postCount: number;
  imageCount?: number;
  lastBumpAt?: string;
}

export interface GalleryItem {
  board: string;
  threadNo: number;
  threadSubject?: string;
  postNo: number;
  postName: string;
  postComment: string;
  createdAt: string;
  attachment: Attachment;
  attachmentIndex: number;
}

export interface Report {
  id: string;
  board: string;
  postNo: number;
  threadNo: number;
  reason: string;
  snippet: string;
  status: 'open' | 'dismissed' | 'actioned';
  createdAt: string;
  resolvedBy?: string;
  resolvedAt?: string;
}

export interface Ban {
  id: string;
  ipHashPrefix: string; // Short non-reversible display tag for staff UI
  boardScope: string; // 'global' or board slug
  reason: string;
  issuedBy: string;
  role: StaffRole;
  createdAt: string;
  expiresAt: string | null; // null = permanent
  active: boolean;
}

export interface WordFilter {
  id: string;
  match: string;
  action: 'replace' | 'reject';
  replacement: string;
  enabled: boolean;
}

export interface ModlogEntry {
  id: string;
  timestamp: string;
  actor: string;
  role: StaffRole;
  action:
    | 'delete_post'
    | 'delete_thread'
    | 'sticky'
    | 'unsticky'
    | 'lock'
    | 'unlock'
    | 'ban'
    | 'unban'
    | 'dismiss_report'
    | 'create_board'
    | 'delete_board'
    | 'update_filters'
    | 'add_staff'
    | 'remove_staff'
    | 'archive_thread'
    | 'delete_archive';
  target: string;
  reason?: string;
}

export interface StaffUser {
  username: string;
  role: StaffRole;
  createdAt: string;
  createdBy: string;
}

export interface AuthSessionUser {
  username: string;
  role: StaffRole;
  viaEnvPasscode?: boolean;
}

export interface AuthStatus {
  adminClaimed: boolean;
  envPasscodeConfigured: boolean;
}

export interface ChallengePayload {
  id: string;
  question: string;
  token: string;
  expiresAt: number;
}

export interface CreatePostInput {
  name?: string;
  subject?: string;
  comment: string;
  options?: {
    sage?: boolean;
    noko?: boolean;
  };
  spoiler?: boolean;
  useCapcode?: boolean;
  honeypot?: string;
  challengeId?: string;
  challengeToken?: string;
  challengeAnswer?: string;
  postPass?: string;
  file?: {
    name: string;
    dataUrl: string;
  };
  files?: Array<{
    name: string;
    dataUrl: string;
  }>;
}

export type WsClientMessage =
  | { type: 'subscribe'; room: string }
  | { type: 'unsubscribe'; room: string }
  | { type: 'auth'; token: string }
  | { type: 'ping' };

export interface LoungeMessage {
  id: string;
  handle: string;
  color: string;
  text: string;
  createdAt: string;
}

export type WsServerMessage =
  | { type: 'connected'; viewerCount: number }
  | { type: 'presence:updated'; viewerCount: number }
  | { type: 'auth:ok'; user: AuthSessionUser }
  | { type: 'auth:error'; message: string }
  | { type: 'post:created'; board: string; threadId: number; post: Post }
  | { type: 'post:deleted'; board: string; threadId: number; postNo: number; isThread: boolean }
  | { type: 'thread:updated'; board: string; threadId: number; sticky?: boolean; locked?: boolean; bannedNotice?: string; postNo?: number }
  | { type: 'lounge:created'; message: LoungeMessage }
  | { type: 'report:created'; report: Report }
  | { type: 'report:resolved'; reportId: string; status: Report['status']; resolvedBy: string }
  | { type: 'modlog:created'; entry: ModlogEntry }
  | { type: 'boards:updated' }
  | { type: 'archive:updated' }
  | { type: 'pong' };

export interface ArchivedThreadSummary {
  id: string;
  board: string;
  threadNo: number;
  subject?: string;
  snippet: string;
  replyCount: number;
  imageCount: number;
  thumbnailUrl?: string;
  createdAt: string;
  archivedAt: string;
  archivedBy: string;
}

export interface ArchivedThread {
  id: string;
  board: string;
  threadNo: number;
  archivedAt: string;
  archivedBy: string;
  detail: ThreadDetail;
}

export interface ClientFilterRule {
  id: string;
  pattern: string;
  target: 'comment' | 'name' | 'posterId';
  enabled: boolean;
}

export interface WatchedThread {
  key: string; // `${board}:${threadNo}`
  board: string;
  threadNo: number;
  title: string;
  lastSeenCount: number;
  latestCount: number;
  addedAt: string;
}

export interface ExtensionPrefs {
  imageHoverPreview: boolean;
  youTags: boolean;
  relativeTimestamps: boolean;
  tabUnreadCount: boolean;
  compactMode: boolean;
  keyboardShortcuts: boolean;
  autoQuoteSelection: boolean;
  autoWatchOnReply: boolean;
  threadMasks: boolean;
  wideLayout: boolean;
  threadStyle: ThreadStyle;
  lurkerMode: boolean;
}

