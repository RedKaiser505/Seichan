import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Attachment } from '../shared/types.js';

export const UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'uploads');

export function ensureUploadsDir(): void {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

export function resolveSafeUploadPath(filename: string): string | null {
  if (!/^[a-zA-Z0-9_-]+\.(jpg|png|gif|webp|webm|mp4)$/.test(filename)) {
    return null;
  }
  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

type AllowedMime =
  | 'image/jpeg'
  | 'image/png'
  | 'image/gif'
  | 'image/webp'
  | 'video/webm'
  | 'video/mp4';

const ALLOWED_MP4_BRANDS = new Set([
  'isom',
  'iso2',
  'iso4',
  'iso5',
  'iso6',
  'mp41',
  'mp42',
  'mp4v',
  'avc1',
  'M4V ',
  'qt  ',
  'dash',
]);

export function isVideoMime(mime: string): boolean {
  return mime === 'video/webm' || mime === 'video/mp4';
}

function detectMagicMime(buf: Buffer): { mime: AllowedMime; ext: string; kind: 'image' | 'video' } | null {
  if (buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg', kind: 'image' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png', kind: 'image' };
  }
  // GIF: GIF87a or GIF89a
  const gifSig = buf.subarray(0, 6).toString('ascii');
  if (gifSig === 'GIF87a' || gifSig === 'GIF89a') {
    return { mime: 'image/gif', ext: 'gif', kind: 'image' };
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp', kind: 'image' };
  }
  // WebM / EBML: 1A 45 DF A3 ... "webm"
  if (
    buf[0] === 0x1a &&
    buf[1] === 0x45 &&
    buf[2] === 0xdf &&
    buf[3] === 0xa3 &&
    buf.subarray(4, Math.min(buf.length, 64)).includes(Buffer.from('webm', 'ascii'))
  ) {
    return { mime: 'video/webm', ext: 'webm', kind: 'video' };
  }
  // MP4 / ISO BMFF: ....ftyp<brand>
  if (buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('ascii');
    if (ALLOWED_MP4_BRANDS.has(brand)) {
      return { mime: 'video/mp4', ext: 'mp4', kind: 'video' };
    }
  }

  return null;
}

/**
 * Pure-TypeScript EXIF/APP1-15/COM segment stripper for JPEG.
 */
function stripJpegMetadata(buf: Buffer): Buffer {
  const chunks: Buffer[] = [buf.subarray(0, 2)]; // SOI
  let offset = 2;

  while (offset < buf.length - 1) {
    if (buf[offset] !== 0xff) {
      chunks.push(buf.subarray(offset));
      break;
    }
    const marker = buf[offset + 1];
    if (marker === 0xda) {
      chunks.push(buf.subarray(offset));
      break;
    }
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      chunks.push(buf.subarray(offset, offset + 2));
      offset += 2;
      continue;
    }
    if (offset + 4 > buf.length) break;
    const len = buf.readUInt16BE(offset + 2);
    const segmentEnd = offset + 2 + len;
    if (segmentEnd > buf.length || len < 2) break;

    const isMetadata = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!isMetadata) {
      chunks.push(buf.subarray(offset, segmentEnd));
    }
    offset = segmentEnd;
  }

  return Buffer.concat(chunks);
}

/**
 * Pure-TypeScript metadata chunk stripper for PNG.
 */
function stripPngMetadata(buf: Buffer): Buffer {
  const dropTypes = new Set(['tEXt', 'iTXt', 'zTXt', 'eXIf', 'tIME']);
  const chunks: Buffer[] = [buf.subarray(0, 8)];
  let offset = 8;

  while (offset + 8 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const total = 12 + length;
    if (offset + total > buf.length) break;

    if (!dropTypes.has(type)) {
      chunks.push(buf.subarray(offset, offset + total));
    }
    offset += total;
    if (type === 'IEND') break;
  }

  return Buffer.concat(chunks);
}

/**
 * Drops EXIF / XMP chunks from WebP containers.
 */
function stripWebpMetadata(buf: Buffer): Buffer {
  if (buf.length < 12) return buf;
  const kept: Buffer[] = [];
  let offset = 12;
  const dropFourCC = new Set(['EXIF', 'XMP ']);

  while (offset + 8 <= buf.length) {
    const fourcc = buf.subarray(offset, offset + 4).toString('ascii');
    const size = buf.readUInt32LE(offset + 4);
    const padded = size + (size % 2);
    const end = offset + 8 + padded;
    if (end > buf.length) break;
    if (!dropFourCC.has(fourcc)) {
      kept.push(buf.subarray(offset, end));
    }
    offset = end;
  }

  const body = Buffer.concat(kept);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(4 + body.length, 4);
  header.write('WEBP', 8, 'ascii');
  return Buffer.concat([header, body]);
}

function getImageDimensions(buf: Buffer, mime: AllowedMime): { width: number; height: number } {
  try {
    if (mime === 'image/png' && buf.length >= 24) {
      return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    }
    if (mime === 'image/gif' && buf.length >= 10) {
      return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
    }
    if (mime === 'image/jpeg') {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) break;
        const marker = buf[i + 1];
        if (marker === 0xc0 || marker === 0xc2) {
          return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
        }
        const len = buf.readUInt16BE(i + 2);
        if (len < 2) break;
        i += 2 + len;
      }
    }
  } catch {
    // Fallback below if malformed header
  }
  return { width: 800, height: 600 };
}

function sanitizeDisplayName(name: string): string {
  const base = path.basename(name || 'upload')
    .replace(/[\r\n\t\0<>:"/\\|?*]/g, '_')
    .trim();
  return (base || 'media').slice(0, 64);
}

function safeUnlink(filePath: string | null | undefined): void {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // Non-fatal cleanup
  }
}

function generateImageThumbnail(
  srcPath: string,
  baseId: string,
  isGif: boolean
): string | undefined {
  const thumbName = `${baseId}_thumb.jpg`;
  const thumbPath = resolveSafeUploadPath(thumbName);
  if (!thumbPath) return undefined;
  try {
    const inputSpec = isGif ? `${srcPath}[0]` : srcPath;
    execFileSync(
      'convert',
      [
        inputSpec,
        '-auto-orient',
        '-strip',
        '-background',
        '#090b0f',
        '-flatten',
        '-thumbnail',
        '420x420>',
        '-quality',
        '80',
        thumbPath,
      ],
      { stdio: 'ignore', timeout: 8_000 }
    );
    if (fs.existsSync(thumbPath) && fs.statSync(thumbPath).size > 0) {
      return `/uploads/${thumbName}`;
    }
  } catch {
    safeUnlink(thumbPath);
  }
  return undefined;
}

function probeVideo(srcPath: string): { width: number; height: number; durationSec: number } | null {
  try {
    const raw = execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-print_format',
        'json',
        '-show_format',
        '-show_streams',
        srcPath,
      ],
      { encoding: 'utf8', timeout: 10_000, maxBuffer: 1024 * 1024 }
    );
    const parsed = JSON.parse(raw) as {
      streams?: Array<{ codec_type?: string; width?: number; height?: number }>;
      format?: { duration?: string };
    };
    const vStream = parsed.streams?.find((s) => s.codec_type === 'video');
    if (!vStream || !vStream.width || !vStream.height) return null;
    const durationNum = Number(parsed.format?.duration || 0);
    return {
      width: vStream.width,
      height: vStream.height,
      durationSec: Number.isFinite(durationNum) && durationNum > 0 ? Math.round(durationNum) : 0,
    };
  } catch {
    return null;
  }
}

function stripVideoMetadata(srcPath: string, ext: 'webm' | 'mp4'): boolean {
  const cleanTmp = `${srcPath}.clean.${ext}`;
  try {
    const args = ['-y', '-v', 'error', '-i', srcPath, '-map_metadata', '-1', '-c', 'copy'];
    if (ext === 'mp4') {
      args.push('-movflags', '+faststart');
    }
    args.push(cleanTmp);
    execFileSync('ffmpeg', args, { stdio: 'ignore', timeout: 15_000 });
    if (fs.existsSync(cleanTmp) && fs.statSync(cleanTmp).size > 0) {
      fs.renameSync(cleanTmp, srcPath);
      return true;
    }
  } catch {
    // Keep original file only if container copy failed cleanly — remove tmp
  }
  safeUnlink(cleanTmp);
  return false;
}

function generateVideoPoster(srcPath: string, baseId: string, durationSec: number): string | undefined {
  const thumbName = `${baseId}_thumb.jpg`;
  const thumbPath = resolveSafeUploadPath(thumbName);
  if (!thumbPath) return undefined;

  const seekPoints = durationSec >= 2 ? ['0.5', '0'] : ['0'];
  for (const ss of seekPoints) {
    try {
      execFileSync(
        'ffmpeg',
        [
          '-y',
          '-v',
          'error',
          '-ss',
          ss,
          '-i',
          srcPath,
          '-frames:v',
          '1',
          '-vf',
          "scale='min(420,iw)':-2",
          '-map_metadata',
          '-1',
          '-q:v',
          '4',
          thumbPath,
        ],
        { stdio: 'ignore', timeout: 10_000 }
      );
      if (fs.existsSync(thumbPath) && fs.statSync(thumbPath).size > 0) {
        return `/uploads/${thumbName}`;
      }
    } catch {
      safeUnlink(thumbPath);
    }
  }
  return undefined;
}

export const MAX_VIDEO_BYTES = 12 * 1024 * 1024; // 12 MB ceiling for WebM/MP4
const MAX_VIDEO_DURATION_SEC = 180;
const MAX_VIDEO_DIMENSION = 3840;

export function processAndSaveUpload(
  originalName: string,
  dataUrl: string,
  maxImageBytes: number,
  spoiler: boolean
): { ok: true; attachment: Attachment } | { ok: false; error: string } {
  if (!dataUrl || typeof dataUrl !== 'string') {
    return { ok: false, error: 'Missing media payload.' };
  }
  const commaIdx = dataUrl.indexOf(',');
  const isImageUrl = dataUrl.startsWith('data:image/');
  const isVideoUrl =
    dataUrl.startsWith('data:video/webm') || dataUrl.startsWith('data:video/mp4');
  if ((!isImageUrl && !isVideoUrl) || commaIdx === -1) {
    return {
      ok: false,
      error: 'Only PNG, JPEG, GIF, WebP images and WebM/MP4 videos are allowed.',
    };
  }

  const ceiling = isVideoUrl ? Math.max(maxImageBytes, MAX_VIDEO_BYTES) : maxImageBytes;
  const base64Part = dataUrl.slice(commaIdx + 1);
  if (base64Part.length > Math.ceil((ceiling * 4) / 3) + 32) {
    return {
      ok: false,
      error: `File exceeds the ${(ceiling / (1024 * 1024)).toFixed(0)} MB limit.`,
    };
  }

  const rawBuffer = Buffer.from(base64Part, 'base64');
  if (rawBuffer.length > ceiling) {
    return {
      ok: false,
      error: `File exceeds the ${(ceiling / (1024 * 1024)).toFixed(0)} MB limit.`,
    };
  }

  const detected = detectMagicMime(rawBuffer);
  if (!detected) {
    return {
      ok: false,
      error:
        'File signature rejected. Only genuine PNG, JPEG, GIF, WebP, WebM, and MP4 files are accepted.',
    };
  }

  if (detected.kind === 'image' && rawBuffer.length > maxImageBytes) {
    return {
      ok: false,
      error: `Image exceeds the ${(maxImageBytes / (1024 * 1024)).toFixed(0)} MB limit.`,
    };
  }

  const baseId = crypto.randomUUID().replace(/-/g, '');
  const storedName = `${baseId}.${detected.ext}`;
  ensureUploadsDir();
  const destPath = resolveSafeUploadPath(storedName);
  if (!destPath) {
    return { ok: false, error: 'Invalid upload destination path.' };
  }

  if (detected.kind === 'video') {
    fs.writeFileSync(destPath, rawBuffer);
    const info = probeVideo(destPath);
    if (!info) {
      safeUnlink(destPath);
      return {
        ok: false,
        error: 'Video file could not be validated. Upload a valid WebM or MP4 clip.',
      };
    }
    if (info.width > MAX_VIDEO_DIMENSION || info.height > MAX_VIDEO_DIMENSION) {
      safeUnlink(destPath);
      return {
        ok: false,
        error: `Video resolution exceeds ${MAX_VIDEO_DIMENSION}px maximum.`,
      };
    }
    if (info.durationSec > MAX_VIDEO_DURATION_SEC) {
      safeUnlink(destPath);
      return {
        ok: false,
        error: `Video duration exceeds ${MAX_VIDEO_DURATION_SEC} seconds.`,
      };
    }

    const stripped = stripVideoMetadata(destPath, detected.ext as 'webm' | 'mp4');
    const thumbnailUrl = generateVideoPoster(destPath, baseId, info.durationSec);
    const finalSize = fs.statSync(destPath).size;

    return {
      ok: true,
      attachment: {
        filename: storedName,
        url: `/uploads/${storedName}`,
        thumbnailUrl,
        originalName: sanitizeDisplayName(originalName),
        mime: detected.mime,
        kind: 'video',
        durationSec: info.durationSec,
        size: finalSize,
        width: info.width,
        height: info.height,
        spoiler,
        metadataStripped: stripped,
      },
    };
  }

  // Image path: pure-TS metadata stripping + lightweight JPEG thumbnail generation
  let cleaned: Buffer = rawBuffer;
  let stripped = false;
  if (detected.mime === 'image/jpeg') {
    cleaned = stripJpegMetadata(rawBuffer);
    stripped = true;
  } else if (detected.mime === 'image/png') {
    cleaned = stripPngMetadata(rawBuffer);
    stripped = true;
  } else if (detected.mime === 'image/webp') {
    cleaned = stripWebpMetadata(rawBuffer);
    stripped = true;
  }

  const dims = getImageDimensions(cleaned, detected.mime);
  fs.writeFileSync(destPath, cleaned);
  const thumbnailUrl = generateImageThumbnail(
    destPath,
    baseId,
    detected.mime === 'image/gif'
  );

  return {
    ok: true,
    attachment: {
      filename: storedName,
      url: `/uploads/${storedName}`,
      thumbnailUrl,
      originalName: sanitizeDisplayName(originalName),
      mime: detected.mime,
      kind: 'image',
      size: cleaned.length,
      width: dims.width,
      height: dims.height,
      spoiler,
      metadataStripped: stripped,
    },
  };
}

export function deleteUploadIfLocal(filename?: string): void {
  if (!filename) return;
  const target = resolveSafeUploadPath(filename);
  safeUnlink(target);

  // Also clean up companion generated thumbnail (<id>_thumb.jpg)
  const ext = path.extname(filename);
  const base = path.basename(filename, ext);
  if (base && !base.endsWith('_thumb')) {
    const thumbTarget = resolveSafeUploadPath(`${base}_thumb.jpg`);
    safeUnlink(thumbTarget);
  }
}
