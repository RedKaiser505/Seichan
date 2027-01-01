import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  ArchivedThread,
  ArchivedThreadSummary,
  Attachment,
  Ban,
  Board,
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
} from '../shared/types.js';
import { computeThreadMask, hashPassword, ipHashPreview } from './security.js';
import { deleteUploadIfLocal } from './media.js';

interface InternalPost extends Post {
  ipHash: string;
}

interface InternalBan extends Ban {
  ipHash: string;
}

interface InternalStaffAccount {
  username: string;
  role: StaffRole;
  passwordHash: string;
  createdAt: string;
  createdBy: string;
}

interface StoreSnapshot {
  nextPostNo: number;
  boards: Omit<Board, 'threadCount' | 'postCount' | 'lastBumpAt'>[];
  posts: InternalPost[];
  reports: Report[];
  bans: InternalBan[];
  filters: WordFilter[];
  modlog: ModlogEntry[];
  staff: InternalStaffAccount[];
  archives: ArchivedThread[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const LEGACY_JSON_PATH = path.resolve(DATA_DIR, 'store.json');
const DB_PATH = path.resolve(DATA_DIR, 'seichan.db');

function createSeedSnapshot(): StoreSnapshot {
  const now = Date.now();
  const min = (m: number) => new Date(now - m * 60_000).toISOString();

  const boards: StoreSnapshot['boards'] = [
    {
      slug: 'tech',
      title: 'Systems & Lineage',
      subtitle: 'Imageboard architecture, security engineering, and self-hosting',
      rules: [
        'Stay on topic: software engineering, self-hosting, and board history.',
        'Do not paste raw credentials, private keys, or unredacted personal IPs.',
        'No automated flooding or duplicate spam posts.',
      ],
      bumpLimit: 250,
      imageRequired: false,
      posterIdsEnabled: true,
      maxFileSizeMb: 4,
    },
    {
      slug: 'g',
      title: 'Technology',
      subtitle: 'Hardware, custom keyboards, Unix desktops, and DIY electronics',
      rules: [
        'Include hardware or distro specs when asking for troubleshooting help.',
        'Use spoiler tags when sharing large config dumps or benchmark notes.',
        'Keep debates civil and technical.',
      ],
      bumpLimit: 300,
      imageRequired: false,
      posterIdsEnabled: false,
      maxFileSizeMb: 4,
    },
    {
      slug: 'art',
      title: 'Artwork & Critique',
      subtitle: 'Traditional ink, digital painting, pixel studies, and sketchbooks',
      rules: [
        'Original work and constructive critique are encouraged.',
        'Images or WebM/MP4 clips are required to start a new thread on /art/.',
        'Mark heavy spoilers or work-in-progress studies clearly.',
      ],
      bumpLimit: 200,
      imageRequired: true,
      posterIdsEnabled: false,
      maxFileSizeMb: 6,
    },
    {
      slug: 'meta',
      title: 'Site Discussion',
      subtitle: 'Bug reports, feature proposals, moderation transparency, and news',
      rules: [
        'Check the public modlog before opening a thread about a removed post.',
        'One topic per thread; link relevant post numbers with >>no.',
        'Constructive feedback on themes, mobile ergonomics, and security welcome.',
      ],
      bumpLimit: 150,
      imageRequired: false,
      posterIdsEnabled: true,
      maxFileSizeMb: 4,
    },
  ];

  const posts: InternalPost[] = [
    {
      no: 1001,
      board: 'meta',
      threadId: 0,
      subject: 'Welcome to Seichan — What Changed from Legacy Boards',
      name: 'Anonymous',
      posterId: 'adm7K2p1',
      ipHash: 'seed-meta-1',
      sticky: true,
      locked: false,
      createdAt: min(420),
      bumpedAt: min(25),
      options: {},
      attachment: {
        filename: 'sample_server_rack_1798677589329.jpg',
        url: '/src/assets/images/sample_server_rack_1798677589329.jpg',
        originalName: 'homelab_node.jpg',
        mime: 'image/jpeg',
        kind: 'image',
        size: 184320,
        width: 1200,
        height: 900,
        spoiler: false,
        metadataStripped: true,
      },
      comment:
        'A clean TypeScript rewrite of the classic vichan / Tinyboard workflow.\n\n>Backed by SQLite WAL with indexed queries & ACID transactions\n>Live replies pushed over WebSockets instead of hitting F5\n>Supports multi-image drops (up to 4) plus WebM/MP4 video clips\n>Generates lightweight thumbnails and strips metadata on upload\n>Raw IPs are never persisted — only daily salted HMAC hashes\n\nSwitch between Obsidian (dark) and Yotsuba B (light) anytime in the top bar.',
    },
    {
      no: 1002,
      board: 'meta',
      threadId: 1001,
      name: 'Anonymous',
      posterId: 'k9Lm3qRz',
      ipHash: 'seed-meta-2',
      createdAt: min(195),
      options: {},
      comment:
        '>>1001\nThe hover previews and backlinks feel snappy without needing a userscript. Thank you for not bloating the header with random badges.',
    },
    {
      no: 1003,
      board: 'meta',
      threadId: 1001,
      name: 'Anonymous',
      tripcode: '!9xKp2mN7qR',
      posterId: 'v4Tn8bWx',
      ipHash: 'seed-meta-3',
      createdAt: min(25),
      options: {},
      comment:
        '>>1001\n>>1002\nTesting [spoiler]spoiler text blur on Obsidian dark mode[/spoiler] and inline `GET /api/boards.json` compatibility. Also verified the mobile bottom bar stays compact.',
    },
    {
      no: 1004,
      board: 'tech',
      threadId: 0,
      subject: 'From Wakaba and Kusaba X to Tinyboard, vichan, jschan, and meguca',
      name: 'Anonymous',
      posterId: 'h2Qr6vLp',
      ipHash: 'seed-tech-1',
      createdAt: min(360),
      bumpedAt: min(14),
      options: {},
      attachment: {
        filename: 'sample_crt_workstation_1798677589386.jpg',
        url: '/src/assets/images/sample_crt_workstation_1798677589386.jpg',
        originalName: 'crt_desk_archive.jpg',
        mime: 'image/jpeg',
        kind: 'image',
        size: 162440,
        width: 1200,
        height: 900,
        spoiler: false,
        metadataStripped: true,
      },
      comment:
        'Reading through old imageboard admin forums highlights the exact same four failures every generation tried to fix:\n\n>Wakaba (Perl): rock-solid simplicity, rough bot defense & CGI setup\n>Kusaba X (PHP): pioneered multi-board & catalog, died with SQLi/XSS bugs\n>Tinyboard / vichan: fast static pages, but mod.php breaches & weak default salts bit several big sites\n>jschan / meguca: proved real-time WebSockets + JSON APIs + proper RBAC are the way forward\n\nWhat single feature from older engines do you still miss most?',
    },
    {
      no: 1005,
      board: 'tech',
      threadId: 1004,
      name: 'Anonymous',
      posterId: 'm8Xc1pDz',
      ipHash: 'seed-tech-2',
      createdAt: min(210),
      options: {},
      comment:
        '>>1004\nClassic **sage** and **noko** behavior plus read-only `.json` endpoints. Everything else is honestly just keeping uploads safe and preventing `mod.php` takeovers.',
    },
    {
      no: 1006,
      board: 'tech',
      threadId: 1004,
      name: 'Anonymous',
      posterId: 'r5Jy4nKw',
      ipHash: 'seed-tech-3',
      createdAt: min(92),
      options: {},
      comment:
        '>>1004\nDefinitely the **public modlog**. Every time a board hides moderation actions, users assume the worst. Transparent janitor/mod entries keep drama low.',
    },
    {
      no: 1007,
      board: 'tech',
      threadId: 1004,
      name: 'Anonymous',
      posterId: 'h2Qr6vLp',
      ipHash: 'seed-tech-1',
      createdAt: min(14),
      options: {},
      comment:
        '>>1005\n>>1006\nAgreed on both. Stripping JPEG/PNG/WebP and WebM/MP4 metadata on upload plus generating small thumbnails keeps galleries fast and clean.',
    },
    {
      no: 1008,
      board: 'g',
      threadId: 0,
      subject: 'Current Desk & 65% Mechanical Build Thread',
      name: 'Anonymous',
      ipHash: 'seed-g-1',
      createdAt: min(300),
      bumpedAt: min(40),
      options: {},
      attachment: {
        filename: 'sample_mech_keyboard_1798677589160.jpg',
        url: '/src/assets/images/sample_mech_keyboard_1798677589160.jpg',
        originalName: 'slate_65_build.jpg',
        mime: 'image/jpeg',
        kind: 'image',
        size: 149210,
        width: 1200,
        height: 900,
        spoiler: false,
        metadataStripped: true,
      },
      comment:
        'Finished soldering this muted slate 65% board over the weekend.\n>Aluminum case, gasket mount\n>Tactile switches, lightly lubed\n>Maroon ESC key matching classic Futaba headings\n\nPost your daily driver keyboard or minimal window manager setup.',
    },
    {
      no: 1009,
      board: 'g',
      threadId: 1008,
      name: 'Anonymous',
      ipHash: 'seed-g-2',
      createdAt: min(110),
      options: {},
      comment:
        '>>1008\nClean cable routing. Coiled cables look great when paired with neutral keycaps instead of loud neon sets.',
    },
    {
      no: 1010,
      board: 'g',
      threadId: 1008,
      name: 'Anonymous',
      ipHash: 'seed-g-3',
      createdAt: min(40),
      options: { sage: true },
      comment:
        '>>1008\nSagely noting that PBT dye-sub legends still beat ABS shine after three years of heavy typing.',
    },
    {
      no: 1011,
      board: 'art',
      threadId: 0,
      subject: 'Station Platform Linework Study (Fountain Pen)',
      name: 'sketcher',
      tripcode: '!4nVp8wLm2Q',
      ipHash: 'seed-art-1',
      createdAt: min(260),
      bumpedAt: min(55),
      options: {},
      attachment: {
        filename: 'sample_ink_sketchbook_1798677589067.jpg',
        url: '/src/assets/images/sample_ink_sketchbook_1798677589067.jpg',
        originalName: 'otsuki_station_ink.jpg',
        mime: 'image/jpeg',
        kind: 'image',
        size: 201880,
        width: 1200,
        height: 900,
        spoiler: false,
        metadataStripped: true,
      },
      comment:
        'One-point perspective practice using pigment ink in a pocket sketchbook. Tried to keep roof trusses tight while leaving the foreground platform sparse.\n\nCritique on line weight variation and shading density welcome.',
    },
    {
      no: 1012,
      board: 'art',
      threadId: 1011,
      name: 'Anonymous',
      ipHash: 'seed-art-2',
      createdAt: min(55),
      options: {},
      comment:
        '>>1011\nThe wooden beam hatching reads really well against the cleaner train body. Pushing slightly darker shadow under the eaves would separate the foreground column even more.',
    },
  ];

  const filters: WordFilter[] = [
    {
      id: 'flt-1',
      match: 'buy-cheap-spam',
      action: 'reject',
      replacement: '',
      enabled: true,
    },
    {
      id: 'flt-2',
      match: 'desu-test',
      action: 'replace',
      replacement: 'noted',
      enabled: true,
    },
  ];

  const modlog: ModlogEntry[] = [
    {
      id: 'ml-seed-1',
      timestamp: min(415),
      actor: 'system',
      role: 'admin',
      action: 'sticky',
      target: '/meta/ >>1001',
      reason: 'Pinned welcome and architecture overview',
    },
    {
      id: 'ml-seed-2',
      timestamp: min(160),
      actor: 'system',
      role: 'admin',
      action: 'update_filters',
      target: 'word filters',
      reason: 'Enabled initial anti-spam literal filter rules',
    },
  ];

  return {
    nextPostNo: 1013,
    boards,
    posts,
    reports: [],
    bans: [],
    filters,
    modlog,
    staff: [],
    archives: [],
  };
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

class ImageboardStore {
  private db: DatabaseSync;

  constructor() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    this.db = new DatabaseSync(DB_PATH);
    this.initSchema();
    this.bootstrapData();
  }

  private initSchema(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;

      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS boards (
        slug TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        subtitle TEXT NOT NULL,
        rules_json TEXT NOT NULL,
        bump_limit INTEGER NOT NULL DEFAULT 250,
        image_required INTEGER NOT NULL DEFAULT 0,
        poster_ids_enabled INTEGER NOT NULL DEFAULT 0,
        max_file_size_mb INTEGER NOT NULL DEFAULT 4,
        sort_order INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS posts (
        no INTEGER PRIMARY KEY,
        board TEXT NOT NULL REFERENCES boards(slug) ON DELETE CASCADE,
        thread_id INTEGER NOT NULL DEFAULT 0,
        subject TEXT,
        name TEXT NOT NULL DEFAULT 'Anonymous',
        tripcode TEXT,
        capcode TEXT,
        poster_id TEXT,
        mask_name TEXT,
        mask_color TEXT,
        comment TEXT NOT NULL DEFAULT '',
        options_json TEXT NOT NULL DEFAULT '{}',
        attachment_json TEXT,
        attachments_json TEXT,
        media_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        bumped_at TEXT,
        sticky INTEGER NOT NULL DEFAULT 0,
        locked INTEGER NOT NULL DEFAULT 0,
        banned_notice TEXT,
        ip_hash TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_posts_board_thread ON posts (board, thread_id, no);
      CREATE INDEX IF NOT EXISTS idx_posts_board_bump ON posts (board, thread_id, sticky DESC, bumped_at DESC);
      CREATE INDEX IF NOT EXISTS idx_posts_overboard_bump ON posts (thread_id, COALESCE(bumped_at, created_at) DESC, no DESC);
      CREATE INDEX IF NOT EXISTS idx_posts_board_media ON posts (board, media_count, created_at DESC);

      CREATE TABLE IF NOT EXISTS reports (
        id TEXT PRIMARY KEY,
        board TEXT NOT NULL,
        post_no INTEGER NOT NULL,
        thread_no INTEGER NOT NULL,
        reason TEXT NOT NULL,
        snippet TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'open',
        created_at TEXT NOT NULL,
        resolved_by TEXT,
        resolved_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_reports_status ON reports (status, created_at DESC);

      CREATE TABLE IF NOT EXISTS bans (
        id TEXT PRIMARY KEY,
        ip_hash TEXT NOT NULL,
        ip_hash_prefix TEXT NOT NULL,
        board_scope TEXT NOT NULL,
        reason TEXT NOT NULL,
        issued_by TEXT NOT NULL,
        role TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT,
        active INTEGER NOT NULL DEFAULT 1
      );

      CREATE INDEX IF NOT EXISTS idx_bans_lookup ON bans (active, ip_hash, board_scope);

      CREATE TABLE IF NOT EXISTS filters (
        id TEXT PRIMARY KEY,
        match TEXT NOT NULL,
        action TEXT NOT NULL,
        replacement TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS modlog (
        id TEXT PRIMARY KEY,
        timestamp TEXT NOT NULL,
        actor TEXT NOT NULL,
        role TEXT NOT NULL,
        action TEXT NOT NULL,
        target TEXT NOT NULL,
        reason TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_modlog_ts ON modlog (timestamp DESC);

      CREATE TABLE IF NOT EXISTS staff (
        username TEXT PRIMARY KEY,
        role TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL,
        created_by TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS archives (
        id TEXT PRIMARY KEY,
        board TEXT NOT NULL,
        thread_no INTEGER NOT NULL,
        archived_at TEXT NOT NULL,
        archived_by TEXT NOT NULL,
        detail_json TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_archives_board ON archives (board, archived_at DESC);

      CREATE TABLE IF NOT EXISTS lounge_messages (
        id TEXT PRIMARY KEY,
        ip_hash TEXT NOT NULL,
        handle TEXT NOT NULL,
        color TEXT NOT NULL,
        text TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_lounge_created ON lounge_messages (created_at DESC);
    `);

    // Non-destructive column migration for existing SQLite databases
    const postCols = this.db.prepare('PRAGMA table_info(posts)').all() as Array<{ name: string }>;
    const colSet = new Set(postCols.map((c) => c.name));
    if (!colSet.has('mask_name')) {
      this.db.exec('ALTER TABLE posts ADD COLUMN mask_name TEXT');
    }
    if (!colSet.has('mask_color')) {
      this.db.exec('ALTER TABLE posts ADD COLUMN mask_color TEXT');
    }
  }

  private runTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  private bootstrapData(): void {
    const boardCountRow = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM boards')
      .get() as { cnt: number };
    if (boardCountRow.cnt > 0) return;

    let snapshot: StoreSnapshot | null = null;
    if (fs.existsSync(LEGACY_JSON_PATH)) {
      try {
        const raw = fs.readFileSync(LEGACY_JSON_PATH, 'utf8');
        const parsed = JSON.parse(raw) as StoreSnapshot;
        if (parsed && Array.isArray(parsed.boards) && Array.isArray(parsed.posts)) {
          snapshot = parsed;
        }
      } catch {
        snapshot = null;
      }
    }

    const source = snapshot || createSeedSnapshot();
    this.importSnapshot(source);
  }

  private importSnapshot(snap: StoreSnapshot): void {
    const insertMeta = this.db.prepare(
      'INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)'
    );
    const insertBoard = this.db.prepare(`
      INSERT OR REPLACE INTO boards
        (slug, title, subtitle, rules_json, bump_limit, image_required, poster_ids_enabled, max_file_size_mb, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertPost = this.db.prepare(`
      INSERT OR REPLACE INTO posts
        (no, board, thread_id, subject, name, tripcode, capcode, poster_id, comment,
         options_json, attachment_json, attachments_json, media_count,
         created_at, bumped_at, sticky, locked, banned_notice, ip_hash)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertReport = this.db.prepare(`
      INSERT OR REPLACE INTO reports
        (id, board, post_no, thread_no, reason, snippet, status, created_at, resolved_by, resolved_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertBan = this.db.prepare(`
      INSERT OR REPLACE INTO bans
        (id, ip_hash, ip_hash_prefix, board_scope, reason, issued_by, role, created_at, expires_at, active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertFilter = this.db.prepare(`
      INSERT OR REPLACE INTO filters
        (id, match, action, replacement, enabled, sort_order)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const insertModlog = this.db.prepare(`
      INSERT OR REPLACE INTO modlog
        (id, timestamp, actor, role, action, target, reason)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const insertStaff = this.db.prepare(`
      INSERT OR REPLACE INTO staff
        (username, role, password_hash, created_at, created_by)
      VALUES (?, ?, ?, ?, ?)
    `);
    const insertArchive = this.db.prepare(`
      INSERT OR REPLACE INTO archives
        (id, board, thread_no, archived_at, archived_by, detail_json)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    this.runTransaction(() => {
      const maxPostNo = snap.posts.reduce((m, p) => Math.max(m, Number(p.no) || 0), 1000);
      const nextNo = Math.max(Number(snap.nextPostNo) || 1001, maxPostNo + 1);
      insertMeta.run('next_post_no', String(nextNo));

      snap.boards.forEach((b, idx) => {
        insertBoard.run(
          b.slug,
          b.title,
          b.subtitle,
          JSON.stringify(b.rules || []),
          Number(b.bumpLimit) || 250,
          b.imageRequired ? 1 : 0,
          b.posterIdsEnabled ? 1 : 0,
          Number(b.maxFileSizeMb) || 4,
          idx
        );
      });

      const validBoards = new Set(snap.boards.map((b) => b.slug));
      for (const p of snap.posts) {
        if (!validBoards.has(p.board)) continue;
        const atts =
          Array.isArray(p.attachments) && p.attachments.length > 0
            ? p.attachments
            : p.attachment
              ? [p.attachment]
              : [];
        insertPost.run(
          p.no,
          p.board,
          p.threadId,
          p.subject ?? null,
          p.name || 'Anonymous',
          p.tripcode ?? null,
          p.capcode ?? null,
          p.posterId ?? null,
          p.comment || '',
          JSON.stringify(p.options || {}),
          p.attachment ? JSON.stringify(p.attachment) : null,
          atts.length > 0 ? JSON.stringify(atts) : null,
          atts.length,
          p.createdAt,
          p.bumpedAt ?? (p.threadId === 0 ? p.createdAt : null),
          p.sticky ? 1 : 0,
          p.locked ? 1 : 0,
          p.bannedNotice ?? null,
          p.ipHash || 'migrated'
        );
      }

      for (const r of snap.reports || []) {
        insertReport.run(
          r.id,
          r.board,
          r.postNo,
          r.threadNo,
          r.reason,
          r.snippet,
          r.status,
          r.createdAt,
          r.resolvedBy ?? null,
          r.resolvedAt ?? null
        );
      }

      for (const ban of snap.bans || []) {
        insertBan.run(
          ban.id,
          ban.ipHash,
          ban.ipHashPrefix,
          ban.boardScope,
          ban.reason,
          ban.issuedBy,
          ban.role,
          ban.createdAt,
          ban.expiresAt ?? null,
          ban.active ? 1 : 0
        );
      }

      (snap.filters || []).forEach((f, idx) => {
        insertFilter.run(f.id, f.match, f.action, f.replacement || '', f.enabled ? 1 : 0, idx);
      });

      for (const ml of snap.modlog || []) {
        insertModlog.run(ml.id, ml.timestamp, ml.actor, ml.role, ml.action, ml.target, ml.reason ?? null);
      }

      for (const s of snap.staff || []) {
        insertStaff.run(s.username.toLowerCase(), s.role, s.passwordHash, s.createdAt, s.createdBy);
      }

      for (const a of snap.archives || []) {
        insertArchive.run(a.id, a.board, a.threadNo, a.archivedAt, a.archivedBy, JSON.stringify(a.detail));
      }
    });
  }

  private rowToInternalPost(row: Record<string, unknown>): InternalPost {
    const attachment = safeJsonParse<Attachment | undefined>(
      row.attachment_json as string | null,
      undefined
    );
    const attachments = safeJsonParse<Attachment[] | undefined>(
      row.attachments_json as string | null,
      undefined
    );
    const no = Number(row.no);
    const board = String(row.board);
    const threadId = Number(row.thread_id);
    const ipHash = String(row.ip_hash);
    const fallbackMask = computeThreadMask(ipHash, board, threadId === 0 ? no : threadId);

    return {
      no,
      board,
      threadId,
      subject: row.subject ? String(row.subject) : undefined,
      name: String(row.name || 'Anonymous'),
      tripcode: row.tripcode ? String(row.tripcode) : undefined,
      capcode: row.capcode ? (String(row.capcode) as StaffRole) : undefined,
      posterId: row.poster_id ? String(row.poster_id) : undefined,
      maskName: row.mask_name ? String(row.mask_name) : fallbackMask.maskName,
      maskColor: row.mask_color ? String(row.mask_color) : fallbackMask.maskColor,
      comment: String(row.comment || ''),
      options: safeJsonParse<Post['options']>(row.options_json as string, {}),
      attachment,
      attachments: attachments && attachments.length > 0 ? attachments : undefined,
      createdAt: String(row.created_at),
      bumpedAt: row.bumped_at ? String(row.bumped_at) : undefined,
      sticky: Boolean(row.sticky),
      locked: Boolean(row.locked),
      bannedNotice: row.banned_notice ? String(row.banned_notice) : undefined,
      ipHash,
    };
  }

  private stripPost(post: InternalPost, includeStaffPreview = false): Post {
    const { ipHash, ...rest } = post;
    if (includeStaffPreview) {
      return { ...rest, posterHashPreview: ipHashPreview(ipHash) };
    }
    return rest;
  }

  private getPostAttachments(post: InternalPost): Attachment[] {
    if (Array.isArray(post.attachments) && post.attachments.length > 0) {
      return post.attachments;
    }
    return post.attachment ? [post.attachment] : [];
  }

  private getPostImageCount(post: InternalPost): number {
    return this.getPostAttachments(post).length;
  }

  getDatabaseInfo(): { engine: string; walMode: boolean; path: string; sizeBytes: number } {
    let sizeBytes = 0;
    try {
      sizeBytes = fs.statSync(DB_PATH).size;
    } catch {
      sizeBytes = 0;
    }
    return {
      engine: 'sqlite',
      walMode: true,
      path: 'data/seichan.db',
      sizeBytes,
    };
  }

  // ---- Boards ----

  getBoards(): Board[] {
    const rows = this.db
      .prepare(`
        SELECT
          b.slug, b.title, b.subtitle, b.rules_json, b.bump_limit,
          b.image_required, b.poster_ids_enabled, b.max_file_size_mb,
          COUNT(p.no) AS post_count,
          COALESCE(SUM(CASE WHEN p.thread_id = 0 THEN 1 ELSE 0 END), 0) AS thread_count,
          COALESCE(SUM(p.media_count), 0) AS image_count,
          MAX(CASE WHEN p.thread_id = 0 THEN COALESCE(p.bumped_at, p.created_at) ELSE NULL END) AS last_bump_at
        FROM boards b
        LEFT JOIN posts p ON p.board = b.slug
        GROUP BY b.slug
        ORDER BY b.sort_order ASC, b.slug ASC
      `)
      .all() as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      slug: String(r.slug),
      title: String(r.title),
      subtitle: String(r.subtitle),
      rules: safeJsonParse<string[]>(r.rules_json as string, []),
      bumpLimit: Number(r.bump_limit),
      imageRequired: Boolean(r.image_required),
      posterIdsEnabled: Boolean(r.poster_ids_enabled),
      maxFileSizeMb: Number(r.max_file_size_mb),
      threadCount: Number(r.thread_count || 0),
      postCount: Number(r.post_count || 0),
      imageCount: Number(r.image_count || 0),
      lastBumpAt: r.last_bump_at ? String(r.last_bump_at) : undefined,
    }));
  }

  getBoard(slug: string): Board | undefined {
    const r = this.db
      .prepare(`
        SELECT
          b.slug, b.title, b.subtitle, b.rules_json, b.bump_limit,
          b.image_required, b.poster_ids_enabled, b.max_file_size_mb,
          COUNT(p.no) AS post_count,
          COALESCE(SUM(CASE WHEN p.thread_id = 0 THEN 1 ELSE 0 END), 0) AS thread_count,
          COALESCE(SUM(p.media_count), 0) AS image_count,
          MAX(CASE WHEN p.thread_id = 0 THEN COALESCE(p.bumped_at, p.created_at) ELSE NULL END) AS last_bump_at
        FROM boards b
        LEFT JOIN posts p ON p.board = b.slug
        WHERE b.slug = ?
        GROUP BY b.slug
      `)
      .get(slug) as Record<string, unknown> | undefined;

    if (!r) return undefined;
    return {
      slug: String(r.slug),
      title: String(r.title),
      subtitle: String(r.subtitle),
      rules: safeJsonParse<string[]>(r.rules_json as string, []),
      bumpLimit: Number(r.bump_limit),
      imageRequired: Boolean(r.image_required),
      posterIdsEnabled: Boolean(r.poster_ids_enabled),
      maxFileSizeMb: Number(r.max_file_size_mb),
      threadCount: Number(r.thread_count || 0),
      postCount: Number(r.post_count || 0),
      imageCount: Number(r.image_count || 0),
      lastBumpAt: r.last_bump_at ? String(r.last_bump_at) : undefined,
    };
  }

  createBoard(input: {
    slug: string;
    title: string;
    subtitle: string;
    rules: string[];
    imageRequired: boolean;
    posterIdsEnabled: boolean;
    bumpLimit?: number;
    maxFileSizeMb?: number;
  }): { ok: true; board: Board } | { ok: false; error: string } {
    const slug = input.slug.trim().toLowerCase();
    if (!/^[a-z0-9]{1,12}$/.test(slug)) {
      return { ok: false, error: 'Board slug must be 1–12 lowercase letters or digits.' };
    }
    const existing = this.db.prepare('SELECT slug FROM boards WHERE slug = ?').get(slug);
    if (existing) {
      return { ok: false, error: `Board /${slug}/ already exists.` };
    }
    const maxOrderRow = this.db
      .prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM boards')
      .get() as { m: number };

    this.db
      .prepare(`
        INSERT INTO boards
          (slug, title, subtitle, rules_json, bump_limit, image_required, poster_ids_enabled, max_file_size_mb, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        slug,
        input.title.trim().slice(0, 48) || slug,
        input.subtitle.trim().slice(0, 120) || 'Community discussion board',
        JSON.stringify(input.rules.filter(Boolean).slice(0, 10)),
        Math.min(Math.max(Number(input.bumpLimit) || 250, 20), 1000),
        input.imageRequired ? 1 : 0,
        input.posterIdsEnabled ? 1 : 0,
        Math.min(Math.max(Number(input.maxFileSizeMb) || 4, 1), 12),
        Number(maxOrderRow.m) + 1
      );

    return { ok: true, board: this.getBoard(slug)! };
  }

  deleteBoard(slug: string): boolean {
    const exists = this.db.prepare('SELECT slug FROM boards WHERE slug = ?').get(slug);
    if (!exists) return false;

    const postRows = this.db
      .prepare('SELECT attachment_json, attachments_json FROM posts WHERE board = ? AND media_count > 0')
      .all(slug) as Array<{ attachment_json: string | null; attachments_json: string | null }>;

    for (const r of postRows) {
      const atts = safeJsonParse<Attachment[]>(r.attachments_json, []);
      const single = safeJsonParse<Attachment | undefined>(r.attachment_json, undefined);
      const list = atts.length > 0 ? atts : single ? [single] : [];
      for (const att of list) deleteUploadIfLocal(att.filename);
    }

    this.runTransaction(() => {
      this.db.prepare('DELETE FROM reports WHERE board = ?').run(slug);
      this.db.prepare('DELETE FROM boards WHERE slug = ?').run(slug);
    });
    return true;
  }

  // ---- Threads & Posts ----

  getCatalog(slug: string, includeStaffPreview = false): ThreadSummary[] {
    const opRows = this.db
      .prepare(`
        SELECT * FROM posts
        WHERE board = ? AND thread_id = 0
        ORDER BY sticky DESC, COALESCE(bumped_at, created_at) DESC, no DESC
      `)
      .all(slug) as Array<Record<string, unknown>>;

    const replyStmt = this.db.prepare(`
      SELECT * FROM posts
      WHERE board = ? AND thread_id = ?
      ORDER BY no ASC
    `);

    return opRows.map((opRow) => {
      const op = this.rowToInternalPost(opRow);
      const replyRows = replyStmt.all(slug, op.no) as Array<Record<string, unknown>>;
      const replies = replyRows.map((r) => this.rowToInternalPost(r));
      const preview = replies.slice(-3);
      const totalReplyImages = replies.reduce((sum, r) => sum + this.getPostImageCount(r), 0);
      const previewReplyImages = preview.reduce((sum, r) => sum + this.getPostImageCount(r), 0);
      const imageCount = this.getPostImageCount(op) + totalReplyImages;
      const omittedPosts = Math.max(0, replies.length - preview.length);
      const omittedImages = Math.max(0, totalReplyImages - previewReplyImages);

      return {
        op: this.stripPost(op, includeStaffPreview),
        replies: preview.map((r) => this.stripPost(r, includeStaffPreview)),
        replyCount: replies.length,
        imageCount,
        omittedPosts,
        omittedImages,
      };
    });
  }

  getBoardGallery(slug: string, limit = 160): GalleryItem[] {
    const mediaRows = this.db
      .prepare(`
        SELECT p.*, op.subject AS thread_subject
        FROM posts p
        LEFT JOIN posts op
          ON op.board = p.board
          AND op.no = (CASE WHEN p.thread_id = 0 THEN p.no ELSE p.thread_id END)
        WHERE p.board = ? AND p.media_count > 0
        ORDER BY p.created_at DESC, p.no DESC
        LIMIT ?
      `)
      .all(slug, Math.min(Math.max(limit, 1), 300)) as Array<Record<string, unknown>>;

    const items: GalleryItem[] = [];
    for (const row of mediaRows) {
      const p = this.rowToInternalPost(row);
      const atts = this.getPostAttachments(p);
      const threadNo = p.threadId === 0 ? p.no : p.threadId;
      const threadSubject = row.thread_subject ? String(row.thread_subject) : undefined;
      atts.forEach((attachment, idx) => {
        if (items.length < limit) {
          items.push({
            board: slug,
            threadNo,
            threadSubject,
            postNo: p.no,
            postName: p.name,
            postComment: p.comment,
            createdAt: p.createdAt,
            attachment,
            attachmentIndex: idx,
          });
        }
      });
    }
    return items;
  }

  getOverboard(limit = 60, includeStaffPreview = false): ThreadSummary[] {
    const opRows = this.db
      .prepare(`
        SELECT * FROM posts
        WHERE thread_id = 0
        ORDER BY COALESCE(bumped_at, created_at) DESC, no DESC
        LIMIT ?
      `)
      .all(Math.min(Math.max(limit, 1), 150)) as Array<Record<string, unknown>>;

    const replyStmt = this.db.prepare(`
      SELECT * FROM posts
      WHERE board = ? AND thread_id = ?
      ORDER BY no ASC
    `);

    return opRows.map((opRow) => {
      const op = this.rowToInternalPost(opRow);
      const replyRows = replyStmt.all(op.board, op.no) as Array<Record<string, unknown>>;
      const replies = replyRows.map((r) => this.rowToInternalPost(r));
      const preview = replies.slice(-3);
      const totalReplyImages = replies.reduce((sum, r) => sum + this.getPostImageCount(r), 0);
      const previewReplyImages = preview.reduce((sum, r) => sum + this.getPostImageCount(r), 0);
      const imageCount = this.getPostImageCount(op) + totalReplyImages;
      const omittedPosts = Math.max(0, replies.length - preview.length);
      const omittedImages = Math.max(0, totalReplyImages - previewReplyImages);

      return {
        op: this.stripPost(op, includeStaffPreview),
        replies: preview.map((r) => this.stripPost(r, includeStaffPreview)),
        replyCount: replies.length,
        imageCount,
        omittedPosts,
        omittedImages,
      };
    });
  }

  getOverboardGallery(limit = 160): GalleryItem[] {
    const mediaRows = this.db
      .prepare(`
        SELECT p.*, op.subject AS thread_subject
        FROM posts p
        LEFT JOIN posts op
          ON op.board = p.board
          AND op.no = (CASE WHEN p.thread_id = 0 THEN p.no ELSE p.thread_id END)
        WHERE p.media_count > 0
        ORDER BY p.created_at DESC, p.no DESC
        LIMIT ?
      `)
      .all(Math.min(Math.max(limit, 1), 300)) as Array<Record<string, unknown>>;

    const items: GalleryItem[] = [];
    for (const row of mediaRows) {
      const p = this.rowToInternalPost(row);
      const atts = this.getPostAttachments(p);
      const threadNo = p.threadId === 0 ? p.no : p.threadId;
      const threadSubject = row.thread_subject ? String(row.thread_subject) : undefined;
      atts.forEach((attachment, idx) => {
        if (items.length < limit) {
          items.push({
            board: p.board,
            threadNo,
            threadSubject,
            postNo: p.no,
            postName: p.name,
            postComment: p.comment,
            createdAt: p.createdAt,
            attachment,
            attachmentIndex: idx,
          });
        }
      });
    }
    return items;
  }

  getThread(
    slug: string,
    threadNo: number,
    includeStaffPreview = false
  ): ThreadDetail | null {
    const board = this.getBoard(slug);
    if (!board) return null;

    const opRow = this.db
      .prepare('SELECT * FROM posts WHERE board = ? AND no = ? AND thread_id = 0')
      .get(slug, threadNo) as Record<string, unknown> | undefined;
    if (!opRow) return null;

    const op = this.rowToInternalPost(opRow);
    const replyRows = this.db
      .prepare('SELECT * FROM posts WHERE board = ? AND thread_id = ? ORDER BY no ASC')
      .all(slug, threadNo) as Array<Record<string, unknown>>;
    const replies = replyRows.map((r) => this.rowToInternalPost(r));
    const imageCount =
      this.getPostImageCount(op) +
      replies.reduce((sum, r) => sum + this.getPostImageCount(r), 0);

    return {
      board,
      op: this.stripPost(op, includeStaffPreview),
      replies: replies.map((r) => this.stripPost(r, includeStaffPreview)),
      replyCount: replies.length,
      imageCount,
    };
  }

  getPostInternal(slug: string, no: number): InternalPost | undefined {
    const row = this.db
      .prepare('SELECT * FROM posts WHERE board = ? AND no = ?')
      .get(slug, no) as Record<string, unknown> | undefined;
    return row ? this.rowToInternalPost(row) : undefined;
  }

  createPost(
    postInput: Omit<InternalPost, 'no' | 'createdAt' | 'bumpedAt'>,
    bumpLimit: number
  ): Post {
    const nowIso = new Date().toISOString();
    const atts =
      Array.isArray(postInput.attachments) && postInput.attachments.length > 0
        ? postInput.attachments
        : postInput.attachment
          ? [postInput.attachment]
          : [];

    const created = this.runTransaction(() => {
      const nextRow = this.db
        .prepare("SELECT value FROM meta WHERE key = 'next_post_no'")
        .get() as { value: string } | undefined;
      const no = Number(nextRow?.value || 1001);
      this.db
        .prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('next_post_no', ?)")
        .run(String(no + 1));

      const targetThreadNo = postInput.threadId === 0 ? no : postInput.threadId;
      const mask = computeThreadMask(postInput.ipHash, postInput.board, targetThreadNo);

      this.db
        .prepare(`
          INSERT INTO posts
            (no, board, thread_id, subject, name, tripcode, capcode, poster_id, mask_name, mask_color, comment,
             options_json, attachment_json, attachments_json, media_count,
             created_at, bumped_at, sticky, locked, banned_notice, ip_hash)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          no,
          postInput.board,
          postInput.threadId,
          postInput.subject ?? null,
          postInput.name || 'Anonymous',
          postInput.tripcode ?? null,
          postInput.capcode ?? null,
          postInput.posterId ?? null,
          mask.maskName,
          mask.maskColor,
          postInput.comment || '',
          JSON.stringify(postInput.options || {}),
          postInput.attachment ? JSON.stringify(postInput.attachment) : null,
          atts.length > 0 ? JSON.stringify(atts) : null,
          atts.length,
          nowIso,
          postInput.threadId === 0 ? nowIso : null,
          0,
          0,
          null,
          postInput.ipHash
        );

      if (postInput.threadId !== 0 && !postInput.options.sage) {
        const cntRow = this.db
          .prepare('SELECT COUNT(*) AS cnt FROM posts WHERE board = ? AND thread_id = ?')
          .get(postInput.board, postInput.threadId) as { cnt: number };
        if (cntRow.cnt <= bumpLimit) {
          this.db
            .prepare('UPDATE posts SET bumped_at = ? WHERE board = ? AND no = ? AND thread_id = 0')
            .run(nowIso, postInput.board, postInput.threadId);
        }
      }

      const internal: InternalPost = {
        ...postInput,
        no,
        maskName: mask.maskName,
        maskColor: mask.maskColor,
        createdAt: nowIso,
        ...(postInput.threadId === 0 ? { bumpedAt: nowIso, sticky: false, locked: false } : {}),
      };
      return this.stripPost(internal, false);
    });

    return created;
  }

  deletePost(
    slug: string,
    no: number
  ): { deleted: boolean; isThread: boolean; threadId: number } {
    const target = this.getPostInternal(slug, no);
    if (!target) return { deleted: false, isThread: false, threadId: 0 };

    const nowIso = new Date().toISOString();

    if (target.threadId === 0) {
      const removedRows = this.db
        .prepare('SELECT attachment_json, attachments_json FROM posts WHERE board = ? AND (no = ? OR thread_id = ?)')
        .all(slug, no, no) as Array<{ attachment_json: string | null; attachments_json: string | null }>;

      for (const r of removedRows) {
        const atts = safeJsonParse<Attachment[]>(r.attachments_json, []);
        const single = safeJsonParse<Attachment | undefined>(r.attachment_json, undefined);
        for (const att of atts.length > 0 ? atts : single ? [single] : []) {
          deleteUploadIfLocal(att.filename);
        }
      }

      this.runTransaction(() => {
        this.db
          .prepare('DELETE FROM posts WHERE board = ? AND (no = ? OR thread_id = ?)')
          .run(slug, no, no);
        this.db
          .prepare("UPDATE reports SET status = 'actioned', resolved_at = ? WHERE board = ? AND thread_no = ? AND status = 'open'")
          .run(nowIso, slug, no);
      });
      return { deleted: true, isThread: true, threadId: no };
    }

    for (const att of this.getPostAttachments(target)) {
      deleteUploadIfLocal(att.filename);
    }

    this.runTransaction(() => {
      this.db.prepare('DELETE FROM posts WHERE board = ? AND no = ?').run(slug, no);
      this.db
        .prepare("UPDATE reports SET status = 'actioned', resolved_at = ? WHERE board = ? AND post_no = ? AND status = 'open'")
        .run(nowIso, slug, no);
    });
    return { deleted: true, isThread: false, threadId: target.threadId };
  }

  toggleThreadFlag(
    slug: string,
    threadNo: number,
    flag: 'sticky' | 'locked'
  ): Post | null {
    const op = this.getPostInternal(slug, threadNo);
    if (!op || op.threadId !== 0) return null;
    const nextVal = op[flag] ? 0 : 1;
    if (flag === 'sticky') {
      this.db
        .prepare('UPDATE posts SET sticky = ? WHERE board = ? AND no = ? AND thread_id = 0')
        .run(nextVal, slug, threadNo);
    } else {
      this.db
        .prepare('UPDATE posts SET locked = ? WHERE board = ? AND no = ? AND thread_id = 0')
        .run(nextVal, slug, threadNo);
    }
    const updated = this.getPostInternal(slug, threadNo);
    return updated ? this.stripPost(updated, false) : null;
  }

  markPostBannedNotice(slug: string, postNo: number, notice: string): Post | null {
    const target = this.getPostInternal(slug, postNo);
    if (!target) return null;
    this.db
      .prepare('UPDATE posts SET banned_notice = ? WHERE board = ? AND no = ?')
      .run(notice, slug, postNo);
    const updated = this.getPostInternal(slug, postNo);
    return updated ? this.stripPost(updated, false) : null;
  }

  // ---- Reports ----

  createReport(input: {
    board: string;
    postNo: number;
    threadNo: number;
    reason: string;
    snippet: string;
  }): Report {
    const report: Report = {
      id: `rep-${crypto.randomBytes(4).toString('hex')}`,
      board: input.board,
      postNo: input.postNo,
      threadNo: input.threadNo,
      reason: input.reason.trim().slice(0, 200),
      snippet: input.snippet.trim().slice(0, 140),
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    this.db
      .prepare(`
        INSERT INTO reports (id, board, post_no, thread_no, reason, snippet, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        report.id,
        report.board,
        report.postNo,
        report.threadNo,
        report.reason,
        report.snippet,
        report.status,
        report.createdAt
      );
    return report;
  }

  getReports(): Report[] {
    const rows = this.db
      .prepare('SELECT * FROM reports ORDER BY created_at DESC LIMIT 200')
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      board: String(r.board),
      postNo: Number(r.post_no),
      threadNo: Number(r.thread_no),
      reason: String(r.reason),
      snippet: String(r.snippet),
      status: String(r.status) as Report['status'],
      createdAt: String(r.created_at),
      resolvedBy: r.resolved_by ? String(r.resolved_by) : undefined,
      resolvedAt: r.resolved_at ? String(r.resolved_at) : undefined,
    }));
  }

  resolveReport(
    id: string,
    status: 'dismissed' | 'actioned',
    resolvedBy: string
  ): Report | null {
    const row = this.db.prepare('SELECT * FROM reports WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    const nowIso = new Date().toISOString();
    this.db
      .prepare('UPDATE reports SET status = ?, resolved_by = ?, resolved_at = ? WHERE id = ?')
      .run(status, resolvedBy, nowIso, id);
    return {
      id: String(row.id),
      board: String(row.board),
      postNo: Number(row.post_no),
      threadNo: Number(row.thread_no),
      reason: String(row.reason),
      snippet: String(row.snippet),
      status,
      createdAt: String(row.created_at),
      resolvedBy,
      resolvedAt: nowIso,
    };
  }

  // ---- Bans ----

  findActiveBan(ipHash: string, boardSlug: string): Ban | null {
    const nowIso = new Date().toISOString();
    // Deactivate expired bans lazily
    this.db
      .prepare('UPDATE bans SET active = 0 WHERE active = 1 AND expires_at IS NOT NULL AND expires_at < ?')
      .run(nowIso);

    const row = this.db
      .prepare(`
        SELECT * FROM bans
        WHERE active = 1 AND ip_hash = ? AND (board_scope = 'global' OR board_scope = ?)
        ORDER BY created_at DESC
        LIMIT 1
      `)
      .get(ipHash, boardSlug) as Record<string, unknown> | undefined;

    if (!row) return null;
    return {
      id: String(row.id),
      ipHashPrefix: String(row.ip_hash_prefix),
      boardScope: String(row.board_scope),
      reason: String(row.reason),
      issuedBy: String(row.issued_by),
      role: String(row.role) as StaffRole,
      createdAt: String(row.created_at),
      expiresAt: row.expires_at ? String(row.expires_at) : null,
      active: Boolean(row.active),
    };
  }

  getBans(): Ban[] {
    const rows = this.db
      .prepare('SELECT * FROM bans ORDER BY created_at DESC LIMIT 200')
      .all() as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: String(row.id),
      ipHashPrefix: String(row.ip_hash_prefix),
      boardScope: String(row.board_scope),
      reason: String(row.reason),
      issuedBy: String(row.issued_by),
      role: String(row.role) as StaffRole,
      createdAt: String(row.created_at),
      expiresAt: row.expires_at ? String(row.expires_at) : null,
      active: Boolean(row.active),
    }));
  }

  createBan(input: {
    ipHash: string;
    boardScope: string;
    reason: string;
    issuedBy: string;
    role: StaffRole;
    durationHours: number | null;
  }): Ban {
    const expiresAt =
      input.durationHours && input.durationHours > 0
        ? new Date(Date.now() + input.durationHours * 3600_000).toISOString()
        : null;
    const ban: Ban = {
      id: `ban-${crypto.randomBytes(4).toString('hex')}`,
      ipHashPrefix: ipHashPreview(input.ipHash),
      boardScope: input.boardScope || 'global',
      reason: input.reason.trim().slice(0, 200) || 'Rule violation',
      issuedBy: input.issuedBy,
      role: input.role,
      createdAt: new Date().toISOString(),
      expiresAt,
      active: true,
    };
    this.db
      .prepare(`
        INSERT INTO bans
          (id, ip_hash, ip_hash_prefix, board_scope, reason, issued_by, role, created_at, expires_at, active)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
      `)
      .run(
        ban.id,
        input.ipHash,
        ban.ipHashPrefix,
        ban.boardScope,
        ban.reason,
        ban.issuedBy,
        ban.role,
        ban.createdAt,
        ban.expiresAt
      );
    return ban;
  }

  liftBan(id: string): Ban | null {
    const row = this.db.prepare('SELECT * FROM bans WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    this.db.prepare('UPDATE bans SET active = 0 WHERE id = ?').run(id);
    return {
      id: String(row.id),
      ipHashPrefix: String(row.ip_hash_prefix),
      boardScope: String(row.board_scope),
      reason: String(row.reason),
      issuedBy: String(row.issued_by),
      role: String(row.role) as StaffRole,
      createdAt: String(row.created_at),
      expiresAt: row.expires_at ? String(row.expires_at) : null,
      active: false,
    };
  }

  // ---- Word Filters ----

  getFilters(): WordFilter[] {
    const rows = this.db
      .prepare('SELECT * FROM filters ORDER BY sort_order ASC, id ASC')
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      match: String(r.match),
      action: r.action === 'reject' ? 'reject' : 'replace',
      replacement: String(r.replacement || ''),
      enabled: Boolean(r.enabled),
    }));
  }

  replaceFilters(filters: WordFilter[]): WordFilter[] {
    const cleaned = filters
      .filter((f) => f && typeof f.match === 'string' && f.match.trim().length > 0)
      .slice(0, 50)
      .map((f, idx) => ({
        id: f.id || `flt-${Date.now()}-${idx}`,
        match: f.match.trim().slice(0, 64),
        action: f.action === 'reject' ? ('reject' as const) : ('replace' as const),
        replacement: (f.replacement || '').slice(0, 64),
        enabled: Boolean(f.enabled),
      }));

    this.runTransaction(() => {
      this.db.prepare('DELETE FROM filters').run();
      const stmt = this.db.prepare(
        'INSERT INTO filters (id, match, action, replacement, enabled, sort_order) VALUES (?, ?, ?, ?, ?, ?)'
      );
      cleaned.forEach((f, idx) => {
        stmt.run(f.id, f.match, f.action, f.replacement, f.enabled ? 1 : 0, idx);
      });
    });

    return cleaned;
  }

  // ---- Modlog ----

  getModlog(limit = 100): ModlogEntry[] {
    const rows = this.db
      .prepare('SELECT * FROM modlog ORDER BY timestamp DESC LIMIT ?')
      .all(Math.min(Math.max(limit, 1), 500)) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      timestamp: String(r.timestamp),
      actor: String(r.actor),
      role: String(r.role) as StaffRole,
      action: String(r.action) as ModlogEntry['action'],
      target: String(r.target),
      reason: r.reason ? String(r.reason) : undefined,
    }));
  }

  addModlog(entry: Omit<ModlogEntry, 'id' | 'timestamp'>): ModlogEntry {
    const full: ModlogEntry = {
      ...entry,
      id: `ml-${crypto.randomBytes(4).toString('hex')}`,
      timestamp: new Date().toISOString(),
    };
    this.db
      .prepare(
        'INSERT INTO modlog (id, timestamp, actor, role, action, target, reason) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(full.id, full.timestamp, full.actor, full.role, full.action, full.target, full.reason ?? null);
    return full;
  }

  // ---- Staff Accounts ----

  isAdminClaimed(): boolean {
    const row = this.db
      .prepare("SELECT COUNT(*) AS cnt FROM staff WHERE role = 'admin'")
      .get() as { cnt: number };
    return row.cnt > 0;
  }

  getStaffUsers(): StaffUser[] {
    const rows = this.db
      .prepare('SELECT username, role, created_at, created_by FROM staff ORDER BY created_at ASC')
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      username: String(r.username),
      role: String(r.role) as StaffRole,
      createdAt: String(r.created_at),
      createdBy: String(r.created_by),
    }));
  }

  findStaffAccount(username: string): InternalStaffAccount | undefined {
    const clean = username.trim().toLowerCase();
    const row = this.db
      .prepare('SELECT * FROM staff WHERE username = ?')
      .get(clean) as Record<string, unknown> | undefined;
    if (!row) return undefined;
    return {
      username: String(row.username),
      role: String(row.role) as StaffRole,
      passwordHash: String(row.password_hash),
      createdAt: String(row.created_at),
      createdBy: String(row.created_by),
    };
  }

  createStaffAccount(input: {
    username: string;
    password: string;
    role: StaffRole;
    createdBy: string;
  }): { ok: true; user: StaffUser } | { ok: false; error: string } {
    const username = input.username.trim().toLowerCase();
    if (!/^[a-z0-9_-]{3,24}$/.test(username)) {
      return {
        ok: false,
        error: 'Username must be 3–24 lowercase letters, numbers, dashes, or underscores.',
      };
    }
    if (!input.password || input.password.length < 8) {
      return { ok: false, error: 'Password must be at least 8 characters.' };
    }
    if (this.findStaffAccount(username)) {
      return { ok: false, error: `Staff username "${username}" already exists.` };
    }
    const createdAt = new Date().toISOString();
    const passwordHash = hashPassword(input.password);
    this.db
      .prepare(
        'INSERT INTO staff (username, role, password_hash, created_at, created_by) VALUES (?, ?, ?, ?, ?)'
      )
      .run(username, input.role, passwordHash, createdAt, input.createdBy);
    return { ok: true, user: { username, role: input.role, createdAt, createdBy: input.createdBy } };
  }

  deleteStaffAccount(username: string, actingUsername: string): { ok: boolean; error?: string } {
    const clean = username.trim().toLowerCase();
    if (clean === actingUsername.toLowerCase()) {
      return { ok: false, error: 'You cannot delete your own active account.' };
    }
    const existing = this.findStaffAccount(clean);
    if (!existing) return { ok: false, error: 'Account not found.' };
    this.db.prepare('DELETE FROM staff WHERE username = ?').run(clean);
    return { ok: true };
  }

  // ---- Thread Archive ----

  archiveThread(
    slug: string,
    threadNo: number,
    archivedBy = 'community'
  ): ArchivedThread | null {
    const detail = this.getThread(slug, threadNo, false);
    if (!detail) return null;

    const id = `${slug}-${threadNo}`;
    const archivedAt = new Date().toISOString();
    this.db
      .prepare(`
        INSERT OR REPLACE INTO archives (id, board, thread_no, archived_at, archived_by, detail_json)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run(id, slug, threadNo, archivedAt, archivedBy, JSON.stringify(detail));

    return {
      id,
      board: slug,
      threadNo,
      archivedAt,
      archivedBy,
      detail,
    };
  }

  listArchives(board?: string, q?: string): ArchivedThreadSummary[] {
    const rows =
      board && board !== 'all'
        ? (this.db
            .prepare('SELECT * FROM archives WHERE board = ? ORDER BY archived_at DESC')
            .all(board) as Array<Record<string, unknown>>)
        : (this.db
            .prepare('SELECT * FROM archives ORDER BY archived_at DESC')
            .all() as Array<Record<string, unknown>>);

    const query = (q || '').trim().toLowerCase();
    return rows
      .map((r) => ({
        id: String(r.id),
        board: String(r.board),
        threadNo: Number(r.thread_no),
        archivedAt: String(r.archived_at),
        archivedBy: String(r.archived_by),
        detail: safeJsonParse<ThreadDetail | null>(r.detail_json as string, null),
      }))
      .filter((a): a is ArchivedThread => {
        if (!a.detail) return false;
        if (!query) return true;
        return (
          (a.detail.op.subject || '').toLowerCase().includes(query) ||
          a.detail.op.comment.toLowerCase().includes(query) ||
          String(a.threadNo).includes(query)
        );
      })
      .map((a) => ({
        id: a.id,
        board: a.board,
        threadNo: a.threadNo,
        subject: a.detail.op.subject,
        snippet: a.detail.op.comment.replace(/\s+/g, ' ').trim().slice(0, 140),
        replyCount: a.detail.replyCount,
        imageCount: a.detail.imageCount,
        thumbnailUrl: a.detail.op.attachment?.thumbnailUrl || a.detail.op.attachment?.url,
        createdAt: a.detail.op.createdAt,
        archivedAt: a.archivedAt,
        archivedBy: a.archivedBy,
      }));
  }

  getArchive(id: string): ArchivedThread | null {
    const r = this.db.prepare('SELECT * FROM archives WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!r) return null;
    const detail = safeJsonParse<ThreadDetail | null>(r.detail_json as string, null);
    if (!detail) return null;
    return {
      id: String(r.id),
      board: String(r.board),
      threadNo: Number(r.thread_no),
      archivedAt: String(r.archived_at),
      archivedBy: String(r.archived_by),
      detail,
    };
  }

  deleteArchive(id: string): boolean {
    const existing = this.db.prepare('SELECT id FROM archives WHERE id = ?').get(id);
    if (!existing) return false;
    this.db.prepare('DELETE FROM archives WHERE id = ?').run(id);
    return true;
  }

  // ---- The Lounge (Real-Time Global Chat) ----

  getLoungeMessages(limit = 80): LoungeMessage[] {
    const rows = this.db
      .prepare('SELECT id, handle, color, text, created_at FROM lounge_messages ORDER BY created_at DESC LIMIT ?')
      .all(Math.min(Math.max(limit, 1), 200)) as Array<Record<string, unknown>>;
    return rows
      .map((r) => ({
        id: String(r.id),
        handle: String(r.handle),
        color: String(r.color),
        text: String(r.text),
        createdAt: String(r.created_at),
      }))
      .reverse();
  }

  addLoungeMessage(input: {
    ipHash: string;
    handle: string;
    color: string;
    text: string;
  }): LoungeMessage {
    const msg: LoungeMessage = {
      id: `lng-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      handle: input.handle.slice(0, 48),
      color: input.color.slice(0, 24),
      text: input.text.trim().slice(0, 400),
      createdAt: new Date().toISOString(),
    };
    this.runTransaction(() => {
      this.db
        .prepare(`
          INSERT INTO lounge_messages (id, ip_hash, handle, color, text, created_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `)
        .run(msg.id, input.ipHash, msg.handle, msg.color, msg.text, msg.createdAt);

      // Keep recent 200 messages in SQLite
      this.db.exec(`
        DELETE FROM lounge_messages
        WHERE id NOT IN (
          SELECT id FROM lounge_messages ORDER BY created_at DESC LIMIT 200
        )
      `);
    });
    return msg;
  }
}

export const store = new ImageboardStore();
