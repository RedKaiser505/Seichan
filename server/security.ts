import crypto from 'node:crypto';
import type { ChallengePayload, StaffRole, WordFilter } from '../shared/types.js';

// Runtime-generated fallbacks prevent hardcoded secrets while keeping env vars optional in preview.
const IP_HASH_SECRET =
  process.env.IP_HASH_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const TRIPCODE_SECRET =
  process.env.TRIPCODE_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const CHALLENGE_SECRET =
  process.env.CHALLENGE_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

export function hashIp(rawIp: string): string {
  const normalized = (rawIp || 'unknown').trim().toLowerCase();
  return crypto
    .createHmac('sha256', IP_HASH_SECRET)
    .update(normalized)
    .digest('hex');
}

export function ipHashPreview(ipHash: string): string {
  return ipHash.slice(0, 8);
}

/**
 * Daily rotating board-specific anonymous poster ID (like modern vichan/4chan /b/ /pol/ IDs).
 * Never exposes the user's raw IP or cross-board identity.
 */
export function computeDailyPosterId(ipHash: string, boardSlug: string): string {
  const dayKey = new Date().toISOString().slice(0, 10);
  const digest = crypto
    .createHmac('sha256', IP_HASH_SECRET)
    .update(`${dayKey}:${boardSlug}:${ipHash}`)
    .digest('base64url');
  return digest.slice(0, 8);
}

const MASK_ADJECTIVES = [
  'Cobalt', 'Crimson', 'Amber', 'Slate', 'Silver', 'Jade',
  'Onyx', 'Coral', 'Indigo', 'Copper', 'Moss', 'Ivory',
  'Scarlet', 'Ashen', 'Violet', 'Cedar', 'Ochre', 'Teal',
  'Obsidian', 'Velvet', 'Copper', 'Frost', 'Saffron', 'Bronze',
];

const MASK_ANIMALS = [
  'Owl', 'Fox', 'Lynx', 'Otter', 'Crow', 'Heron',
  'Koi', 'Crane', 'Hare', 'Wren', 'Badger', 'Moth',
  'Falcon', 'Seal', 'Stoat', 'Newt', 'Finch', 'Ibis',
  'Raven', 'Pike', 'Vole', 'Mink', 'Swan', 'Bison',
];

const MASK_PALETTE = [
  '#38bdf8', '#f87171', '#fbbf24', '#a78bfa', '#34d399', '#fb7185',
  '#60a5fa', '#f97316', '#2dd4bf', '#c084fc', '#4ade80', '#e879f9',
];

/**
 * Everiot-style thread-scoped anonymous mask identity.
 * Consistent within a single thread so replies can be followed visually,
 * but completely uncorrelated across different threads or boards.
 */
export function computeThreadMask(
  ipHash: string,
  boardSlug: string,
  threadNo: number
): { maskName: string; maskColor: string } {
  const digest = crypto
    .createHmac('sha256', IP_HASH_SECRET)
    .update(`mask:${boardSlug}:${threadNo}:${ipHash}`)
    .digest();
  const adj = MASK_ADJECTIVES[digest[0] % MASK_ADJECTIVES.length];
  const animal = MASK_ANIMALS[digest[1] % MASK_ANIMALS.length];
  const maskColor = MASK_PALETTE[digest[2] % MASK_PALETTE.length];
  return { maskName: `${adj} ${animal}`, maskColor };
}

/**
 * Daily rotating anonymous handle for The Lounge global WebSocket chat.
 */
export function computeLoungeIdentity(ipHash: string): { handle: string; color: string } {
  const dayKey = new Date().toISOString().slice(0, 10);
  const digest = crypto
    .createHmac('sha256', IP_HASH_SECRET)
    .update(`lounge:${dayKey}:${ipHash}`)
    .digest();
  const adj = MASK_ADJECTIVES[digest[0] % MASK_ADJECTIVES.length];
  const animal = MASK_ANIMALS[digest[1] % MASK_ANIMALS.length];
  const tag = digest.subarray(3, 5).toString('hex').slice(0, 3);
  const color = MASK_PALETTE[digest[2] % MASK_PALETTE.length];
  return { handle: `${adj} ${animal} #${tag}`, color };
}

/**
 * Secure replacement for legacy single-DES 8-char crypt() tripcodes.
 * - `Name#pass` produces `!` + 10-char salted SHA-256 base64url digest.
 * - `Name##pass` produces `!!` + 10-char server-secret HMAC-SHA256 digest.
 */
export function parseNameAndTripcode(rawName?: string): {
  name: string;
  tripcode?: string;
} {
  const input = (rawName || '').trim().slice(0, 75);
  if (!input) {
    return { name: 'Anonymous' };
  }

  const secureIdx = input.indexOf('##');
  if (secureIdx !== -1) {
    const baseName = input.slice(0, secureIdx).trim() || 'Anonymous';
    const secret = input.slice(secureIdx + 2);
    if (!secret) {
      return { name: baseName };
    }
    const trip = crypto
      .createHmac('sha256', TRIPCODE_SECRET)
      .update(`secure:${secret}`)
      .digest('base64url')
      .slice(0, 10);
    return { name: baseName, tripcode: `!!${trip}` };
  }

  const stdIdx = input.indexOf('#');
  if (stdIdx !== -1) {
    const baseName = input.slice(0, stdIdx).trim() || 'Anonymous';
    const secret = input.slice(stdIdx + 1);
    if (!secret) {
      return { name: baseName };
    }
    const trip = crypto
      .createHash('sha256')
      .update(`vichan-next-trip:${secret}`)
      .digest('base64url')
      .slice(0, 10);
    return { name: baseName, tripcode: `!${trip}` };
  }

  return { name: input };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function verifyPlaintextSecret(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

const ROLE_RANK: Record<StaffRole, number> = {
  janitor: 1,
  mod: 2,
  admin: 3,
};

export function hasRole(actual: StaffRole, required: StaffRole): boolean {
  return ROLE_RANK[actual] >= ROLE_RANK[required];
}

// Stateless HMAC-signed lightweight math challenge (replaces heavy external CAPTCHAs).
const usedChallengeIds = new Map<string, number>();

export function issueChallenge(): ChallengePayload {
  const id = crypto.randomBytes(10).toString('hex');
  const a = crypto.randomInt(2, 13);
  const b = crypto.randomInt(2, 13);
  const op = crypto.randomInt(0, 2) === 0 ? '+' : '×';
  const answer = op === '+' ? a + b : a * b;
  const expiresAt = Date.now() + 10 * 60 * 1000;
  const sig = crypto
    .createHmac('sha256', CHALLENGE_SECRET)
    .update(`${id}:${answer}:${expiresAt}`)
    .digest('hex');
  return {
    id,
    question: `${a} ${op} ${b} = ?`,
    token: `${expiresAt}.${sig}`,
    expiresAt,
  };
}

export function verifyChallenge(
  id: string,
  token: string,
  answerRaw: string
): { ok: boolean; error?: string } {
  const now = Date.now();
  // Sweep expired nonces
  for (const [k, exp] of usedChallengeIds) {
    if (exp < now) usedChallengeIds.delete(k);
  }
  if (!id || !token || !answerRaw?.trim()) {
    return { ok: false, error: 'Please solve the anti-spam check.' };
  }
  if (usedChallengeIds.has(id)) {
    return { ok: false, error: 'Challenge already used. Refresh and try again.' };
  }
  const parts = token.split('.');
  if (parts.length !== 2) {
    return { ok: false, error: 'Invalid anti-spam token.' };
  }
  const expiresAt = Number(parts[0]);
  const providedSig = parts[1];
  if (!Number.isFinite(expiresAt) || expiresAt < now) {
    return { ok: false, error: 'Anti-spam check expired. Please try again.' };
  }
  const answer = Number(answerRaw.trim());
  if (!Number.isFinite(answer)) {
    return { ok: false, error: 'Answer must be a number.' };
  }
  const expectedSig = crypto
    .createHmac('sha256', CHALLENGE_SECRET)
    .update(`${id}:${answer}:${expiresAt}`)
    .digest('hex');
  const aBuf = Buffer.from(providedSig);
  const bBuf = Buffer.from(expectedSig);
  if (aBuf.length !== bBuf.length || !crypto.timingSafeEqual(aBuf, bBuf)) {
    return { ok: false, error: 'Incorrect anti-spam answer.' };
  }
  usedChallengeIds.set(id, expiresAt);
  return { ok: true };
}

// 30-minute IP-hash-bound Upload Pass issued after one solved challenge so users
// can rapidly add multiple related images to a theme without solving math every post.
const POST_PASS_TTL_MS = 30 * 60 * 1000;

export function issuePostPass(ipHash: string): string {
  const expiresAt = Date.now() + POST_PASS_TTL_MS;
  const sig = crypto
    .createHmac('sha256', CHALLENGE_SECRET)
    .update(`pass:${ipHash}:${expiresAt}`)
    .digest('hex');
  return `${expiresAt}.${sig}`;
}

export function verifyPostPass(token: string | undefined, ipHash: string): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const expiresAt = Number(parts[0]);
  const providedSig = parts[1];
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now() || !providedSig) return false;
  const expectedSig = crypto
    .createHmac('sha256', CHALLENGE_SECRET)
    .update(`pass:${ipHash}:${expiresAt}`)
    .digest('hex');
  const aBuf = Buffer.from(providedSig);
  const bBuf = Buffer.from(expectedSig);
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

// Sliding-window rate limiter + duplicate content flood check per IP hash
const actionTimestamps = new Map<string, number[]>();
const recentComments = new Map<string, { text: string; at: number }>();

export function checkRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowMs: number
): boolean {
  const now = Date.now();
  const list = (actionTimestamps.get(bucketKey) || []).filter(
    (t) => now - t < windowMs
  );
  if (list.length >= maxRequests) {
    actionTimestamps.set(bucketKey, list);
    return false;
  }
  list.push(now);
  actionTimestamps.set(bucketKey, list);
  return true;
}

export function checkDuplicateFlood(ipHash: string, comment: string): boolean {
  const normalized = comment.trim().toLowerCase().replace(/\s+/g, ' ');
  if (normalized.length < 12) return true;
  const now = Date.now();
  const prev = recentComments.get(ipHash);
  if (prev && prev.text === normalized && now - prev.at < 45_000) {
    return false;
  }
  recentComments.set(ipHash, { text: normalized, at: now });
  return true;
}

// Safe literal case-insensitive word filters (avoids ReDoS from user-entered regexes).
export function applyWordFilters(
  text: string,
  filters: WordFilter[]
): { ok: boolean; text: string; blockedBy?: string } {
  let result = text;
  for (const filter of filters) {
    if (!filter.enabled || !filter.match.trim()) continue;
    const escaped = filter.match.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(escaped, 'gi');
    if (re.test(result)) {
      if (filter.action === 'reject') {
        return { ok: false, text: result, blockedBy: filter.match };
      }
      result = result.replace(re, filter.replacement);
    }
  }
  return { ok: true, text: result };
}
