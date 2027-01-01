import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response, type NextFunction } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import type {
  AuthSessionUser,
  CreatePostInput,
  StaffRole,
  WsClientMessage,
  WsServerMessage,
} from './shared/types.js';
import {
  applyWordFilters,
  checkDuplicateFlood,
  checkRateLimit,
  computeDailyPosterId,
  computeLoungeIdentity,
  createSessionToken,
  hasRole,
  hashIp,
  issueChallenge,
  issuePostPass,
  parseNameAndTripcode,
  verifyChallenge,
  verifyPassword,
  verifyPlaintextSecret,
  verifyPostPass,
} from './server/security.js';
import {
  ensureUploadsDir,
  processAndSaveUpload,
  resolveSafeUploadPath,
} from './server/media.js';
import {
  renderNoscriptBoard,
  renderNoscriptDirectory,
  renderNoscriptThread,
} from './server/noscript.js';
import { store } from './server/store.js';

dotenv.config();
ensureUploadsDir();

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

// In-memory staff sessions (Bearer tokens held only in client JS memory).
interface StaffSession {
  user: AuthSessionUser;
  expiresAt: number;
}
const sessions = new Map<string, StaffSession>();
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

function extractBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

function getSessionFromToken(token: string | null): AuthSessionUser | null {
  if (!token) return null;
  const sess = sessions.get(token);
  if (!sess) return null;
  if (sess.expiresAt < Date.now()) {
    sessions.delete(token);
    return null;
  }
  return sess.user;
}

function getRequestIpHash(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  const raw = Array.isArray(forwarded)
    ? forwarded[0]
    : typeof forwarded === 'string'
      ? forwarded.split(',')[0]
      : req.socket.remoteAddress || '127.0.0.1';
  return hashIp(raw);
}

interface AuthedRequest extends Request {
  staffUser?: AuthSessionUser;
}

function requireRole(minRole: StaffRole) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const user = getSessionFromToken(extractBearer(req));
    if (!user) {
      res.status(401).json({ error: 'Staff authentication required.' });
      return;
    }
    if (!hasRole(user.role, minRole)) {
      res.status(403).json({ error: `Requires ${minRole} role or higher.` });
      return;
    }
    req.staffUser = user;
    next();
  };
}

// ---- Express App ----
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Security response headers (without X-Frame-Options so preview iframe stays happy)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

app.use(express.json({ limit: '24mb' }));

// Confined static serving for sanitized user uploads (supports HTTP Range for WebM/MP4 seeking)
app.get('/uploads/:filename', (req, res) => {
  const filename = String(req.params.filename || '');
  const safePath = resolveSafeUploadPath(filename);
  if (!safePath || !fs.existsSync(safePath)) {
    res.status(404).end();
    return;
  }
  const ext = path.extname(filename).toLowerCase();
  const mimeMap: Record<string, string> = {
    '.jpg': 'image/jpeg',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.webm': 'video/webm',
    '.mp4': 'video/mp4',
  };
  res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
  res.sendFile(safePath);
});

app.get('/api/stats.json', (_req, res) => {
  const boards = store.getBoards();
  res.json({
    db: store.getDatabaseInfo(),
    boards: boards.length,
    threads: boards.reduce((sum, b) => sum + b.threadCount, 0),
    posts: boards.reduce((sum, b) => sum + b.postCount, 0),
    media: boards.reduce((sum, b) => sum + (b.imageCount ?? 0), 0),
  });
});

// ---- WebSocket Setup (same port 3000) ----
interface WsClientState {
  rooms: Set<string>;
  staffUser: AuthSessionUser | null;
  alive: boolean;
}
const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });
const wsClients = new Map<WebSocket, WsClientState>();

server.on('upgrade', (req, socket, head) => {
  try {
    const pathname = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`).pathname;
    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }
  } catch {
    socket.destroy();
  }
});

function sendWs(ws: WebSocket, payload: WsServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room: string, payload: WsServerMessage): void {
  for (const [ws, state] of wsClients) {
    if (state.rooms.has(room)) {
      sendWs(ws, payload);
    }
  }
}

function broadcastAll(payload: WsServerMessage): void {
  for (const ws of wsClients.keys()) {
    sendWs(ws, payload);
  }
}

function broadcastStaff(payload: WsServerMessage): void {
  for (const [ws, state] of wsClients) {
    if (state.staffUser && state.rooms.has('staff')) {
      sendWs(ws, payload);
    }
  }
}

wss.on('connection', (ws) => {
  const state: WsClientState = {
    rooms: new Set(['global']),
    staffUser: null,
    alive: true,
  };
  wsClients.set(ws, state);

  sendWs(ws, { type: 'connected', viewerCount: wsClients.size });
  broadcastAll({ type: 'presence:updated', viewerCount: wsClients.size });

  ws.on('pong', () => {
    state.alive = true;
  });

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(String(raw)) as WsClientMessage;
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'ping') {
        sendWs(ws, { type: 'pong' });
        return;
      }

      if (msg.type === 'subscribe' && typeof msg.room === 'string') {
        if (msg.room === 'staff' && !state.staffUser) {
          sendWs(ws, { type: 'auth:error', message: 'Staff auth required for staff room.' });
          return;
        }
        if (msg.room.length <= 64) {
          state.rooms.add(msg.room);
        }
        return;
      }

      if (msg.type === 'unsubscribe' && typeof msg.room === 'string') {
        state.rooms.delete(msg.room);
        return;
      }

      if (msg.type === 'auth' && typeof msg.token === 'string') {
        const user = getSessionFromToken(msg.token);
        if (user) {
          state.staffUser = user;
          state.rooms.add('staff');
          sendWs(ws, { type: 'auth:ok', user });
        } else {
          state.staffUser = null;
          state.rooms.delete('staff');
          sendWs(ws, { type: 'auth:error', message: 'Invalid or expired staff token.' });
        }
      }
    } catch {
      // Ignore malformed client frames
    }
  });

  ws.on('close', () => {
    wsClients.delete(ws);
    broadcastAll({ type: 'presence:updated', viewerCount: wsClients.size });
  });
});

// Keep-alive ping every 30s
const wsHeartbeat = setInterval(() => {
  for (const [ws, state] of wsClients) {
    if (!state.alive) {
      ws.terminate();
      wsClients.delete(ws);
      continue;
    }
    state.alive = false;
    ws.ping();
  }
}, 30_000);
wsHeartbeat.unref();

// ---- Public vichan-compatible Read-Only JSON API ----
app.get('/api/boards.json', (_req, res) => {
  res.json({ boards: store.getBoards() });
});

app.get('/api/overboard.json', (req: AuthedRequest, res) => {
  const staff = getSessionFromToken(extractBearer(req));
  res.json({
    boards: store.getBoards(),
    threads: store.getOverboard(60, Boolean(staff)),
    items: store.getOverboardGallery(160),
  });
});

// ---- The Lounge (Real-Time WebSocket + SQLite Global Chat) ----
app.get('/api/lounge', (req, res) => {
  const ipHash = getRequestIpHash(req);
  res.json({
    messages: store.getLoungeMessages(80),
    identity: computeLoungeIdentity(ipHash),
    viewerCount: wsClients.size,
  });
});

app.post('/api/lounge', (req, res) => {
  const ipHash = getRequestIpHash(req);
  const activeBan = store.findActiveBan(ipHash, 'global');
  if (activeBan) {
    res.status(403).json({ error: `You are banned globally: ${activeBan.reason}` });
    return;
  }
  if (!checkRateLimit(`lounge:${ipHash}`, 15, 30_000)) {
    res.status(429).json({ error: 'Slow down a little in The Lounge.' });
    return;
  }

  const rawText = String(req.body?.text || '').replace(/\s+/g, ' ').trim();
  if (!rawText) {
    res.status(400).json({ error: 'Write a short message to send.' });
    return;
  }
  if (rawText.length > 400) {
    res.status(400).json({ error: 'Lounge messages are limited to 400 characters.' });
    return;
  }

  const filtered = applyWordFilters(rawText, store.getFilters());
  if (!filtered.ok) {
    res.status(400).json({ error: 'Message blocked by a word filter.' });
    return;
  }

  const identity = computeLoungeIdentity(ipHash);
  const message = store.addLoungeMessage({
    ipHash,
    handle: identity.handle,
    color: identity.color,
    text: filtered.text,
  });

  broadcastAll({ type: 'lounge:created', message });
  res.status(201).json({ message, identity });
});

// ---- Pure Static No-JS HTML Reader (/noscript) ----
function setNoscriptHeaders(res: Response): void {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; style-src 'unsafe-inline'; img-src 'self'; media-src 'self'; script-src 'none'"
  );
}

app.get('/noscript', (_req, res) => {
  setNoscriptHeaders(res);
  res.send(renderNoscriptDirectory(store.getBoards(), store.getOverboard(20, false)));
});

app.get('/noscript/:board', (req, res) => {
  const board = store.getBoard(req.params.board);
  if (!board) {
    res.status(404).type('text/plain').send('Board not found.');
    return;
  }
  setNoscriptHeaders(res);
  res.send(renderNoscriptBoard(board, store.getBoards(), store.getCatalog(board.slug, false)));
});

app.get('/noscript/:board/thread/:id', (req, res) => {
  const threadId = Number(req.params.id);
  if (!Number.isInteger(threadId) || threadId <= 0) {
    res.status(400).type('text/plain').send('Invalid thread ID.');
    return;
  }
  const detail = store.getThread(req.params.board, threadId, false);
  if (!detail) {
    res.status(404).type('text/plain').send('Thread not found.');
    return;
  }
  setNoscriptHeaders(res);
  res.send(renderNoscriptThread(detail, store.getBoards()));
});

app.get('/api/:board/catalog.json', (req: AuthedRequest, res) => {
  const board = store.getBoard(req.params.board);
  if (!board) {
    res.status(404).json({ error: 'Board not found.' });
    return;
  }
  const staff = getSessionFromToken(extractBearer(req));
  res.json({
    board,
    threads: store.getCatalog(board.slug, Boolean(staff)),
  });
});

app.get('/api/:board/gallery.json', (req, res) => {
  const board = store.getBoard(req.params.board);
  if (!board) {
    res.status(404).json({ error: 'Board not found.' });
    return;
  }
  res.json({
    board,
    items: store.getBoardGallery(board.slug, 180),
  });
});

app.get('/api/:board/threads.json', (req, res) => {
  const board = store.getBoard(req.params.board);
  if (!board) {
    res.status(404).json({ error: 'Board not found.' });
    return;
  }
  const threads = store.getCatalog(board.slug, false).map((t) => ({
    no: t.op.no,
    last_modified: Math.floor(new Date(t.op.bumpedAt || t.op.createdAt).getTime() / 1000),
    replies: t.replyCount,
  }));
  res.json([{ page: 0, threads }]);
});

app.get('/api/:board/thread/:id.json', (req: AuthedRequest, res) => {
  const threadId = Number(req.params.id);
  if (!Number.isInteger(threadId) || threadId <= 0) {
    res.status(400).json({ error: 'Invalid thread ID.' });
    return;
  }
  const staff = getSessionFromToken(extractBearer(req));
  const detail = store.getThread(req.params.board, threadId, Boolean(staff));
  if (!detail) {
    res.status(404).json({ error: 'Thread not found.' });
    return;
  }
  res.json(detail);
});

app.get('/api/modlog', (_req, res) => {
  res.json({ entries: store.getModlog(100) });
});

app.get('/api/challenge', (_req, res) => {
  res.json(issueChallenge());
});

// ---- Local Thread Archive ----
app.get('/api/archive', (req, res) => {
  const board = typeof req.query.board === 'string' ? req.query.board : undefined;
  const q = typeof req.query.q === 'string' ? req.query.q : undefined;
  res.json({ archives: store.listArchives(board, q) });
});

app.get('/api/archive/:id', (req, res) => {
  const id = String(req.params.id || '');
  if (!/^[a-z0-9]{1,12}-\d{1,12}$/.test(id)) {
    res.status(400).json({ error: 'Invalid archive ID.' });
    return;
  }
  const archive = store.getArchive(id);
  if (!archive) {
    res.status(404).json({ error: 'Archived thread not found.' });
    return;
  }
  res.json({ archive });
});

app.post('/api/:board/thread/:id/archive', (req, res) => {
  const ipHash = getRequestIpHash(req);
  if (!checkRateLimit(`archive:${ipHash}`, 10, 60_000)) {
    res.status(429).json({ error: 'Please wait a moment before archiving another thread.' });
    return;
  }
  const threadId = Number(req.params.id);
  if (!Number.isInteger(threadId) || threadId <= 0) {
    res.status(400).json({ error: 'Invalid thread ID.' });
    return;
  }
  const staff = getSessionFromToken(extractBearer(req));
  const actor = staff ? `${staff.username} (${staff.role})` : 'community';
  const snapshot = store.archiveThread(req.params.board, threadId, actor);
  if (!snapshot) {
    res.status(404).json({ error: 'Thread not found.' });
    return;
  }
  if (staff) {
    emitModlog(
      store.addModlog({
        actor: staff.username,
        role: staff.role,
        action: 'archive_thread',
        target: `/${snapshot.board}/ >>${snapshot.threadNo}`,
        reason: 'Saved read-only snapshot to archive',
      })
    );
  }
  broadcastAll({ type: 'archive:updated' });
  res.status(201).json({ archive: snapshot });
});

// ---- Strictly Allowlisted Read-Only 4chan API Reader Proxy (No Arbitrary SSRF) ----
function stripExternalHtmlToPlain(rawHtml?: string): string {
  if (!rawHtml) return '';
  return rawHtml
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<wbr\s*\/?>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}

app.get('/api/reader/4chan/:board/catalog.json', async (req, res) => {
  const board = String(req.params.board || '').toLowerCase();
  if (!/^[a-z0-9]{1,8}$/.test(board)) {
    res.status(400).json({ error: 'Invalid board slug.' });
    return;
  }
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    const upstream = await fetch(`https://a.4cdn.org/${board}/catalog.json`, {
      signal: ctrl.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(timer);
    if (!upstream.ok) {
      res.status(upstream.status).json({ error: `Board /${board}/ returned HTTP ${upstream.status}.` });
      return;
    }
    const pages = (await upstream.json()) as Array<{ threads?: Array<Record<string, unknown>> }>;
    const threads = pages.flatMap((p) => p.threads || []).slice(0, 60).map((t) => ({
      no: Number(t.no),
      subject: stripExternalHtmlToPlain(typeof t.sub === 'string' ? t.sub : ''),
      comment: stripExternalHtmlToPlain(typeof t.com === 'string' ? t.com : ''),
      replyCount: Number(t.replies || 0),
      imageCount: Number(t.images || 0),
      tim: typeof t.tim === 'number' ? t.tim : undefined,
      ext: typeof t.ext === 'string' ? t.ext : undefined,
      createdAt: new Date(Number(t.time || 0) * 1000).toISOString(),
      name: stripExternalHtmlToPlain(typeof t.name === 'string' ? t.name : 'Anonymous'),
    }));
    res.json({ board, source: '4chan', threads });
  } catch {
    res.status(502).json({
      error: 'Unable to reach a.4cdn.org from this server environment. You can still browse the local Archive or import any exported .json thread file.',
    });
  }
});

app.get('/api/reader/4chan/:board/thread/:id.json', async (req, res) => {
  const board = String(req.params.board || '').toLowerCase();
  const id = String(req.params.id || '');
  if (!/^[a-z0-9]{1,8}$/.test(board) || !/^\d{1,12}$/.test(id)) {
    res.status(400).json({ error: 'Invalid board or thread ID.' });
    return;
  }
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    const upstream = await fetch(`https://a.4cdn.org/${board}/thread/${id}.json`, {
      signal: ctrl.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(timer);
    if (!upstream.ok) {
      res.status(upstream.status).json({ error: `Thread No.${id} returned HTTP ${upstream.status}.` });
      return;
    }
    const data = (await upstream.json()) as { posts?: Array<Record<string, unknown>> };
    const posts = (data.posts || []).map((p) => ({
      no: Number(p.no),
      board,
      threadId: Number(p.resto || 0),
      subject: stripExternalHtmlToPlain(typeof p.sub === 'string' ? p.sub : '') || undefined,
      name: stripExternalHtmlToPlain(typeof p.name === 'string' ? p.name : 'Anonymous'),
      tripcode: typeof p.trip === 'string' ? p.trip : undefined,
      posterId: typeof p.id === 'string' ? p.id : undefined,
      comment: stripExternalHtmlToPlain(typeof p.com === 'string' ? p.com : ''),
      options: {},
      createdAt: new Date(Number(p.time || 0) * 1000).toISOString(),
      originalFilename:
        typeof p.filename === 'string' && typeof p.ext === 'string'
          ? `${p.filename}${p.ext}`
          : undefined,
    }));
    res.json({ board, source: '4chan', threadNo: Number(id), posts });
  } catch {
    res.status(502).json({
      error: 'Unable to reach a.4cdn.org from this server environment. You can still import an exported .json thread file to read offline.',
    });
  }
});

// ---- Public Write Endpoints (Threads, Replies, Reports) ----
function handleCreatePost(
  req: Request,
  res: Response,
  boardSlug: string,
  threadId: number
): void {
  const board = store.getBoard(boardSlug);
  if (!board) {
    res.status(404).json({ error: 'Board not found.' });
    return;
  }

  const ipHash = getRequestIpHash(req);

  // Active ban check
  const activeBan = store.findActiveBan(ipHash, board.slug);
  if (activeBan) {
    const expiry = activeBan.expiresAt
      ? `until ${new Date(activeBan.expiresAt).toLocaleString()}`
      : 'permanently';
    res.status(403).json({
      error: `You are banned on ${activeBan.boardScope === 'global' ? 'all boards' : `/${activeBan.boardScope}/`} ${expiry}. Reason: ${activeBan.reason}`,
    });
    return;
  }

  // Rate limit: 12 posts per 60s per IP hash (supports active photo thread sharing)
  if (!checkRateLimit(`post:${ipHash}`, 12, 60_000)) {
    res.status(429).json({ error: 'Posting too fast. Please wait a few seconds before trying again.' });
    return;
  }

  const body = (req.body || {}) as Partial<CreatePostInput>;

  // Honeypot trap
  if (body.honeypot && String(body.honeypot).trim().length > 0) {
    res.status(400).json({ error: 'Submission rejected.' });
    return;
  }

  // Thread lock check
  if (threadId !== 0) {
    const op = store.getPostInternal(board.slug, threadId);
    if (!op || op.threadId !== 0) {
      res.status(404).json({ error: 'Thread not found.' });
      return;
    }
    if (op.locked) {
      res.status(403).json({ error: 'This thread is locked.' });
      return;
    }
  }

  // Accept either a valid 30-minute IP-bound Upload Pass OR a fresh math challenge.
  const hasValidPass = verifyPostPass(body.postPass, ipHash);
  if (!hasValidPass) {
    const challengeCheck = verifyChallenge(
      String(body.challengeId || ''),
      String(body.challengeToken || ''),
      String(body.challengeAnswer || '')
    );
    if (!challengeCheck.ok) {
      res.status(400).json({ error: challengeCheck.error, refreshChallenge: true, clearPass: Boolean(body.postPass) });
      return;
    }
  }

  const rawComment = String(body.comment || '').replace(/\r\n/g, '\n').trim();
  const incomingFiles: Array<{ name: string; dataUrl: string }> = Array.isArray(body.files)
    ? body.files.filter((f) => f && typeof f.dataUrl === 'string' && f.dataUrl.length > 0)
    : body.file && body.file.dataUrl
      ? [body.file]
      : [];

  if (incomingFiles.length > 4) {
    res.status(400).json({ error: 'You can attach up to 4 images or videos per post.' });
    return;
  }

  const hasFile = incomingFiles.length > 0;

  if (threadId === 0 && board.imageRequired && !hasFile) {
    res.status(400).json({ error: `An image or WebM/MP4 clip is required to start a thread on /${board.slug}/.`, refreshChallenge: !hasValidPass });
    return;
  }
  if (!rawComment && !hasFile) {
    res.status(400).json({ error: 'Drop media or write a comment to post.', refreshChallenge: !hasValidPass });
    return;
  }
  if (rawComment.length > 4000) {
    res.status(400).json({ error: 'Comment must be 4,000 characters or fewer.', refreshChallenge: !hasValidPass });
    return;
  }

  // Duplicate flood check (skip when attaching fresh images)
  if (rawComment && !hasFile && !checkDuplicateFlood(ipHash, rawComment)) {
    res.status(429).json({ error: 'Duplicate post detected. Please avoid repeating the same message.', refreshChallenge: !hasValidPass });
    return;
  }

  // Safe literal word filters
  const filtered = applyWordFilters(rawComment, store.getFilters());
  if (!filtered.ok) {
    res.status(400).json({
      error: 'Post rejected by a board word filter.',
      refreshChallenge: !hasValidPass,
    });
    return;
  }

  const attachments: import('./shared/types.js').Attachment[] = [];
  for (const rawFile of incomingFiles) {
    const upload = processAndSaveUpload(
      String(rawFile.name || 'image'),
      String(rawFile.dataUrl || ''),
      board.maxFileSizeMb * 1024 * 1024,
      Boolean(body.spoiler)
    );
    if (!upload.ok) {
      res.status(400).json({ error: upload.error, refreshChallenge: !hasValidPass });
      return;
    }
    attachments.push(upload.attachment);
  }

  const { name, tripcode } = parseNameAndTripcode(body.name);
  const subject =
    threadId === 0 && body.subject ? String(body.subject).trim().slice(0, 90) : undefined;

  const staffSession = getSessionFromToken(extractBearer(req));
  const capcode = body.useCapcode && staffSession ? staffSession.role : undefined;

  const created = store.createPost(
    {
      board: board.slug,
      threadId,
      subject,
      name,
      tripcode,
      capcode,
      posterId: board.posterIdsEnabled ? computeDailyPosterId(ipHash, board.slug) : undefined,
      comment: filtered.text,
      options: {
        sage: Boolean(body.options?.sage),
        noko: body.options?.noko !== false,
      },
      attachment: attachments[0],
      attachments: attachments.length > 0 ? attachments : undefined,
      ipHash,
    },
    board.bumpLimit
  );

  const postPass = issuePostPass(ipHash);

  // Real-time WebSocket broadcasts to overboard, board & thread rooms
  broadcastRoom('overboard', {
    type: 'post:created',
    board: board.slug,
    threadId: threadId === 0 ? created.no : threadId,
    post: created,
  });
  broadcastRoom(`board:${board.slug}`, {
    type: 'post:created',
    board: board.slug,
    threadId: threadId === 0 ? created.no : threadId,
    post: created,
  });
  if (threadId !== 0) {
    broadcastRoom(`thread:${board.slug}:${threadId}`, {
      type: 'post:created',
      board: board.slug,
      threadId,
      post: created,
    });
  }
  broadcastAll({ type: 'boards:updated' });

  res.status(201).json({
    post: created,
    threadNo: threadId === 0 ? created.no : threadId,
    postPass,
  });
}

app.post('/api/:board/threads', (req, res) => {
  handleCreatePost(req, res, req.params.board, 0);
});

app.post('/api/:board/thread/:id/reply', (req, res) => {
  const threadId = Number(req.params.id);
  if (!Number.isInteger(threadId) || threadId <= 0) {
    res.status(400).json({ error: 'Invalid thread ID.' });
    return;
  }
  handleCreatePost(req, res, req.params.board, threadId);
});

app.post('/api/reports', (req, res) => {
  const ipHash = getRequestIpHash(req);
  if (!checkRateLimit(`report:${ipHash}`, 5, 60_000)) {
    res.status(429).json({ error: 'Too many reports submitted recently.' });
    return;
  }
  const board = String(req.body?.board || '').trim();
  const postNo = Number(req.body?.postNo);
  const reason = String(req.body?.reason || '').trim();
  if (!board || !Number.isInteger(postNo) || reason.length < 3) {
    res.status(400).json({ error: 'Please include a short reason for reporting this post.' });
    return;
  }
  const post = store.getPostInternal(board, postNo);
  if (!post) {
    res.status(404).json({ error: 'Target post not found.' });
    return;
  }
  const report = store.createReport({
    board,
    postNo,
    threadNo: post.threadId === 0 ? post.no : post.threadId,
    reason,
    snippet: post.comment || post.attachment?.originalName || '(image post)',
  });
  broadcastStaff({ type: 'report:created', report });
  res.status(201).json({ report });
});

// ---- Staff Authentication (First-Run Claim or ADMIN_PASSCODE Override) ----
function envAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

app.get('/api/auth/status', (_req, res) => {
  res.json({
    adminClaimed: store.isAdminClaimed(),
    envPasscodeConfigured: envAdminPasscode().length > 0,
  });
});

app.post('/api/auth/claim-admin', (req, res) => {
  if (envAdminPasscode().length > 0) {
    res.status(403).json({ error: 'Admin passcode is managed via server environment settings.' });
    return;
  }
  if (store.isAdminClaimed()) {
    res.status(409).json({ error: 'Admin account has already been claimed.' });
    return;
  }
  const username = String(req.body?.username || 'admin').trim();
  const password = String(req.body?.password || '');
  const result = store.createStaffAccount({
    username,
    password,
    role: 'admin',
    createdBy: 'first-run-claim',
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  const token = createSessionToken();
  const user: AuthSessionUser = { username: result.user.username, role: 'admin' };
  sessions.set(token, { user, expiresAt: Date.now() + SESSION_TTL_MS });
  res.status(201).json({ token, user });
});

app.post('/api/auth/login', (req, res) => {
  const ipHash = getRequestIpHash(req);
  if (!checkRateLimit(`login:${ipHash}`, 10, 60_000)) {
    res.status(429).json({ error: 'Too many sign-in attempts. Please wait a minute.' });
    return;
  }

  const username = String(req.body?.username || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!password) {
    res.status(400).json({ error: 'Password is required.' });
    return;
  }

  // Env ADMIN_PASSCODE overrides claimed admin hash for predictable deployment config.
  const envPass = envAdminPasscode();
  if (
    envPass.length > 0 &&
    (username === 'admin' || username === '') &&
    verifyPlaintextSecret(password, envPass)
  ) {
    const token = createSessionToken();
    const user: AuthSessionUser = { username: 'admin', role: 'admin', viaEnvPasscode: true };
    sessions.set(token, { user, expiresAt: Date.now() + SESSION_TTL_MS });
    res.json({ token, user });
    return;
  }

  const account = store.findStaffAccount(username);
  if (!account || !verifyPassword(password, account.passwordHash)) {
    res.status(401).json({ error: 'Invalid staff username or password.' });
    return;
  }

  const token = createSessionToken();
  const user: AuthSessionUser = { username: account.username, role: account.role };
  sessions.set(token, { user, expiresAt: Date.now() + SESSION_TTL_MS });
  res.json({ token, user });
});

app.post('/api/auth/logout', (req, res) => {
  const token = extractBearer(req);
  if (token) sessions.delete(token);
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  const user = getSessionFromToken(extractBearer(req));
  if (!user) {
    res.status(401).json({ error: 'Not signed in.' });
    return;
  }
  res.json({ user });
});

// ---- Moderation Routes (Janitor < Mod < Admin) ----
function emitModlog(entry: ReturnType<typeof store.addModlog>): void {
  broadcastAll({ type: 'modlog:created', entry });
}

app.get('/api/mod/reports', requireRole('janitor'), (_req, res) => {
  res.json({ reports: store.getReports() });
});

app.post('/api/mod/reports/:id/resolve', requireRole('janitor'), (req: AuthedRequest, res) => {
  const status = req.body?.status === 'actioned' ? 'actioned' : 'dismissed';
  const rep = store.resolveReport(req.params.id, status, req.staffUser!.username);
  if (!rep) {
    res.status(404).json({ error: 'Report not found.' });
    return;
  }
  if (status === 'dismissed') {
    emitModlog(
      store.addModlog({
        actor: req.staffUser!.username,
        role: req.staffUser!.role,
        action: 'dismiss_report',
        target: `/${rep.board}/ >>${rep.postNo}`,
        reason: 'Report dismissed',
      })
    );
  }
  broadcastStaff({
    type: 'report:resolved',
    reportId: rep.id,
    status: rep.status,
    resolvedBy: req.staffUser!.username,
  });
  res.json({ report: rep });
});

app.delete('/api/mod/posts/:board/:no', requireRole('janitor'), (req: AuthedRequest, res) => {
  const board = req.params.board;
  const no = Number(req.params.no);
  const reason = String(req.body?.reason || req.query?.reason || 'Removed by staff').slice(0, 160);
  if (!Number.isInteger(no)) {
    res.status(400).json({ error: 'Invalid post number.' });
    return;
  }
  const result = store.deletePost(board, no);
  if (!result.deleted) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }
  emitModlog(
    store.addModlog({
      actor: req.staffUser!.username,
      role: req.staffUser!.role,
      action: result.isThread ? 'delete_thread' : 'delete_post',
      target: `/${board}/ >>${no}`,
      reason,
    })
  );
  broadcastRoom('overboard', {
    type: 'post:deleted',
    board,
    threadId: result.threadId,
    postNo: no,
    isThread: result.isThread,
  });
  broadcastRoom(`board:${board}`, {
    type: 'post:deleted',
    board,
    threadId: result.threadId,
    postNo: no,
    isThread: result.isThread,
  });
  broadcastRoom(`thread:${board}:${result.threadId}`, {
    type: 'post:deleted',
    board,
    threadId: result.threadId,
    postNo: no,
    isThread: result.isThread,
  });
  broadcastAll({ type: 'boards:updated' });
  res.json({ ok: true, ...result });
});

app.post('/api/mod/threads/:board/:id/toggle', requireRole('mod'), (req: AuthedRequest, res) => {
  const board = req.params.board;
  const threadId = Number(req.params.id);
  const flag = req.body?.flag === 'sticky' ? 'sticky' : req.body?.flag === 'locked' ? 'locked' : null;
  if (!flag || !Number.isInteger(threadId)) {
    res.status(400).json({ error: 'Invalid toggle parameters.' });
    return;
  }
  const updated = store.toggleThreadFlag(board, threadId, flag);
  if (!updated) {
    res.status(404).json({ error: 'Thread not found.' });
    return;
  }
  const active = Boolean(updated[flag]);
  const action = flag === 'sticky' ? (active ? 'sticky' : 'unsticky') : active ? 'lock' : 'unlock';
  emitModlog(
    store.addModlog({
      actor: req.staffUser!.username,
      role: req.staffUser!.role,
      action,
      target: `/${board}/ >>${threadId}`,
    })
  );
  const msg: WsServerMessage = {
    type: 'thread:updated',
    board,
    threadId,
    sticky: updated.sticky,
    locked: updated.locked,
  };
  broadcastRoom(`board:${board}`, msg);
  broadcastRoom(`thread:${board}:${threadId}`, msg);
  res.json({ op: updated });
});

app.get('/api/mod/bans', requireRole('mod'), (_req, res) => {
  res.json({ bans: store.getBans() });
});

app.post('/api/mod/bans', requireRole('mod'), (req: AuthedRequest, res) => {
  const board = String(req.body?.board || '').trim();
  const postNo = Number(req.body?.postNo);
  const reason = String(req.body?.reason || 'Rule violation').trim();
  const boardScope = req.body?.boardScope === 'global' ? 'global' : board || 'global';
  const durationHours =
    req.body?.durationHours === null || req.body?.durationHours === 0
      ? null
      : Number(req.body?.durationHours) || 24;

  const targetPost = store.getPostInternal(board, postNo);
  if (!targetPost) {
    res.status(404).json({ error: 'Target post not found.' });
    return;
  }
  const ban = store.createBan({
    ipHash: targetPost.ipHash,
    boardScope,
    reason,
    issuedBy: req.staffUser!.username,
    role: req.staffUser!.role,
    durationHours,
  });

  if (req.body?.publicNotice !== false) {
    const notice = `(USER WAS BANNED FOR THIS POST: ${reason})`;
    store.markPostBannedNotice(board, postNo, notice);
    const threadId = targetPost.threadId === 0 ? targetPost.no : targetPost.threadId;
    const msg: WsServerMessage = {
      type: 'thread:updated',
      board,
      threadId,
      postNo,
      bannedNotice: notice,
    };
    broadcastRoom(`board:${board}`, msg);
    broadcastRoom(`thread:${board}:${threadId}`, msg);
  }

  emitModlog(
    store.addModlog({
      actor: req.staffUser!.username,
      role: req.staffUser!.role,
      action: 'ban',
      target: `/${board}/ >>${postNo} (${boardScope})`,
      reason,
    })
  );
  res.status(201).json({ ban });
});

app.delete('/api/mod/bans/:id', requireRole('mod'), (req: AuthedRequest, res) => {
  const ban = store.liftBan(req.params.id);
  if (!ban) {
    res.status(404).json({ error: 'Ban not found.' });
    return;
  }
  emitModlog(
    store.addModlog({
      actor: req.staffUser!.username,
      role: req.staffUser!.role,
      action: 'unban',
      target: `ban ${ban.id} (${ban.ipHashPrefix})`,
    })
  );
  res.json({ ban });
});

// ---- Admin-Only Routes ----
app.post('/api/mod/boards', requireRole('admin'), (req: AuthedRequest, res) => {
  const result = store.createBoard({
    slug: String(req.body?.slug || ''),
    title: String(req.body?.title || ''),
    subtitle: String(req.body?.subtitle || ''),
    rules: Array.isArray(req.body?.rules)
      ? req.body.rules.map((r: unknown) => String(r).trim()).filter(Boolean)
      : String(req.body?.rules || '')
          .split('\n')
          .map((r) => r.trim())
          .filter(Boolean),
    imageRequired: Boolean(req.body?.imageRequired),
    posterIdsEnabled: Boolean(req.body?.posterIdsEnabled),
    bumpLimit: Number(req.body?.bumpLimit) || 250,
    maxFileSizeMb: Number(req.body?.maxFileSizeMb) || 4,
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  emitModlog(
    store.addModlog({
      actor: req.staffUser!.username,
      role: req.staffUser!.role,
      action: 'create_board',
      target: `/${result.board.slug}/`,
      reason: result.board.title,
    })
  );
  broadcastAll({ type: 'boards:updated' });
  res.status(201).json({ board: result.board });
});

app.delete('/api/mod/boards/:slug', requireRole('admin'), (req: AuthedRequest, res) => {
  const slug = req.params.slug;
  if (!store.deleteBoard(slug)) {
    res.status(404).json({ error: 'Board not found.' });
    return;
  }
  emitModlog(
    store.addModlog({
      actor: req.staffUser!.username,
      role: req.staffUser!.role,
      action: 'delete_board',
      target: `/${slug}/`,
    })
  );
  broadcastAll({ type: 'boards:updated' });
  res.json({ ok: true });
});

app.get('/api/mod/filters', requireRole('admin'), (_req, res) => {
  res.json({ filters: store.getFilters() });
});

app.put('/api/mod/filters', requireRole('admin'), (req: AuthedRequest, res) => {
  if (!Array.isArray(req.body?.filters)) {
    res.status(400).json({ error: 'Filters array is required.' });
    return;
  }
  const updated = store.replaceFilters(req.body.filters);
  emitModlog(
    store.addModlog({
      actor: req.staffUser!.username,
      role: req.staffUser!.role,
      action: 'update_filters',
      target: `${updated.length} active rule(s)`,
    })
  );
  res.json({ filters: updated });
});

app.get('/api/mod/staff', requireRole('admin'), (_req, res) => {
  res.json({ staff: store.getStaffUsers() });
});

app.post('/api/mod/staff', requireRole('admin'), (req: AuthedRequest, res) => {
  const role: StaffRole =
    req.body?.role === 'admin'
      ? 'admin'
      : req.body?.role === 'mod'
        ? 'mod'
        : 'janitor';
  const result = store.createStaffAccount({
    username: String(req.body?.username || ''),
    password: String(req.body?.password || ''),
    role,
    createdBy: req.staffUser!.username,
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  emitModlog(
    store.addModlog({
      actor: req.staffUser!.username,
      role: req.staffUser!.role,
      action: 'add_staff',
      target: `${result.user.username} (${result.user.role})`,
    })
  );
  res.status(201).json({ user: result.user });
});

app.delete('/api/mod/staff/:username', requireRole('admin'), (req: AuthedRequest, res) => {
  const result = store.deleteStaffAccount(req.params.username, req.staffUser!.username);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  emitModlog(
    store.addModlog({
      actor: req.staffUser!.username,
      role: req.staffUser!.role,
      action: 'remove_staff',
      target: req.params.username,
    })
  );
  res.json({ ok: true });
});

app.delete('/api/mod/archive/:id', requireRole('mod'), (req: AuthedRequest, res) => {
  const id = String(req.params.id || '');
  if (!store.deleteArchive(id)) {
    res.status(404).json({ error: 'Archived thread not found.' });
    return;
  }
  emitModlog(
    store.addModlog({
      actor: req.staffUser!.username,
      role: req.staffUser!.role,
      action: 'delete_archive',
      target: `archive ${id}`,
    })
  );
  broadcastAll({ type: 'archive:updated' });
  res.json({ ok: true });
});

// ---- Vite Middleware (dev) or Static Dist (prod) ----
async function start(): Promise<void> {
  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: {
          server,
          path: '/__vite_hmr',
        },
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Seichan listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start Seichan server:', err);
  process.exit(1);
});
