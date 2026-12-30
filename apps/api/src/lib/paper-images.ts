import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import * as jpeg from 'jpeg-js';
import { PAPER_MAX_BYTES } from '@ghayarly/shared';
import { PNG } from 'pngjs';
import { inspectImage } from './images';
import { downscale, orient, stripJpeg, stripPng, WoundImageError, type Rgba } from './wound-images';

const MAX_MEGAPIXELS = 24;
const MAX_SIDE = 2000;
/** Below this nothing on a card or certificate can be read. */
const MIN_SHORT_SIDE = 300;
const MAX_STORED_BYTES = 1_500_000;
const MAX_TEXT_BYTES = 2_000_000;

export type ProcessedPaper = { bytes: Buffer; sha256: string; originalSha256: string; width: number; height: number; signals: string[] };
const sha256 = (b: Buffer) => createHash('sha256').update(b).digest('hex');

/**
 * A picture of a clinician's paper (ADR 0031): re-encoded from the pixels at a size that stays readable, so nothing
 * of the uploaded file itself (location, device, hidden data) is stored or shown. What the file said about how it
 * was made is read first and kept as short signals for the reviewer.
 */
export function processPaper(buf: Buffer): ProcessedPaper {
  if (buf.length > PAPER_MAX_BYTES) throw new WoundImageError('IMAGE_TOO_LARGE');
  const info = inspectImage(buf);
  if (!info || (info.type !== 'image/jpeg' && info.type !== 'image/png')) throw new WoundImageError('IMAGE_TYPE_INVALID');
  if (!info.width || !info.height || info.width * info.height > MAX_MEGAPIXELS * 1_000_000) throw new WoundImageError('IMAGE_TOO_LARGE');
  if (Math.min(info.width, info.height) < MIN_SHORT_SIDE) throw new WoundImageError('IMAGE_TOO_SMALL');

  let pixels: Rgba;
  let orientation = 1;
  try {
    if (info.type === 'image/jpeg') {
      const stripped = stripJpeg(buf);
      orientation = stripped.orientation;
      pixels = jpeg.decode(stripped.bytes, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: MAX_MEGAPIXELS, maxMemoryUsageInMB: 500 });
    } else {
      const png = PNG.sync.read(stripPng(buf).bytes);
      pixels = { width: png.width, height: png.height, data: png.data };
    }
  } catch {
    throw new WoundImageError('IMAGE_UNREADABLE');
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(pixels.width, pixels.height));
  const small = orient(downscale(pixels, Math.max(1, Math.round(pixels.width * scale)), Math.max(1, Math.round(pixels.height * scale))), orientation);
  for (const quality of [86, 76, 64, 50]) {
    const bytes = Buffer.from(jpeg.encode({ data: small.data, width: small.width, height: small.height }, quality).data);
    if (bytes.length <= MAX_STORED_BYTES) {
      return { bytes, sha256: sha256(bytes), originalSha256: sha256(buf), width: small.width, height: small.height, signals: fileSignals(buf, info.type) };
    }
  }
  throw new WoundImageError('IMAGE_TOO_LARGE');
}

/** The standard mark for a generated picture (also inside C2PA records), and generators that sign their files. */
const AI_MARK = /trainedAlgorithmicMedia|midjourney|stable[ -]?diffusion|dall[-·. ]?e\b|comfyui|automatic1111|novelai|invokeai|adobe firefly|chatgpt|made with google ai/i;
/** PNG text fields only image generators write. */
const AI_PNG_KEYS = new Set(['parameters', 'prompt', 'workflow', 'sd-metadata', 'invokeai_metadata', 'dream']);
const EDITORS: [string, RegExp][] = [
  // "Photoshop 3.0" alone is only the name of a data block many cameras write.
  ['Photoshop', /adobe photoshop|photoshop (?:cs|cc|express|20\d\d)/i],
  ['Illustrator', /adobe illustrator/i],
  ['GIMP', /\bGIMP\b/],
  ['Canva', /\bCanva\b/],
  ['PicsArt', /picsart/i],
  ['Photopea', /photopea/i],
  ['Affinity', /affinity (?:photo|designer)/i],
  ['Snapseed', /snapseed/i],
  ['Pixelmator', /pixelmator/i],
  ['CorelDRAW', /corel ?draw/i],
  ['Inkscape', /inkscape/i],
  ['Paint.NET', /paint\.net/i],
];

/**
 * What the file says about its own making. Its absence proves nothing (a screenshot or a chat app removes it),
 * and an editor's name does not prove forgery (people crop their pictures): both are only shown to the reviewer.
 */
export function fileSignals(buf: Buffer, type: 'image/jpeg' | 'image/png'): string[] {
  const { text, keys } = type === 'image/jpeg' ? jpegText(buf) : pngText(buf);
  const signals: string[] = [];
  if (AI_MARK.test(text) || keys.some((k) => AI_PNG_KEYS.has(k.toLowerCase()))) signals.push('AI_MARK');
  for (const [name, re] of EDITORS) if (re.test(text)) signals.push(`EDITOR:${name}`);
  return signals.slice(0, 10);
}

/** Readable text of every metadata segment before the picture data. */
function jpegText(b: Buffer): { text: string; keys: string[] } {
  const parts: string[] = [];
  let size = 0;
  let i = 2;
  while (i + 4 <= b.length && b[i] === 0xff && size < MAX_TEXT_BYTES) {
    const m = b[i + 1]!;
    if (m === 0xff) {
      i += 1;
      continue;
    }
    if (m === 0xda || m === 0xd9) break;
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd8)) {
      i += 2;
      continue;
    }
    const len = b.readUInt16BE(i + 2);
    if (len < 2) break;
    if ((m >= 0xe1 && m <= 0xef) || m === 0xfe) {
      parts.push(readable(b.subarray(i + 4, i + 2 + len)));
      size += len;
    }
    i += 2 + len;
  }
  return { text: parts.join('\n'), keys: [] };
}

function pngText(b: Buffer): { text: string; keys: string[] } {
  const parts: string[] = [];
  const keys: string[] = [];
  let size = 0;
  let i = 8;
  while (i + 12 <= b.length && size < MAX_TEXT_BYTES) {
    const len = b.readUInt32BE(i);
    const type = b.toString('latin1', i + 4, i + 8);
    const data = b.subarray(i + 8, Math.min(b.length, i + 8 + len));
    if (type === 'IEND') break;
    if (!['IHDR', 'PLTE', 'IDAT', 'tRNS', 'iCCP'].includes(type)) {
      size += data.length;
      parts.push(readable(data));
      if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt') {
        const end = data.indexOf(0);
        if (end > 0) keys.push(data.toString('latin1', 0, end));
        const packed = type === 'zTXt' ? data.subarray(end + 2) : type === 'iTXt' && data[end + 1] === 1 ? data.subarray(afterItxtHeader(data, end)) : null;
        if (packed) {
          try {
            parts.push(readable(inflateSync(packed, { maxOutputLength: MAX_TEXT_BYTES })));
          } catch {
            /* not readable: no signal */
          }
        }
      }
    }
    i += 12 + len;
  }
  return { text: parts.join('\n'), keys };
}
/** iTXt: keyword, 0, compressed flag, method, language, 0, translated keyword, 0, text. */
function afterItxtHeader(d: Buffer, end: number): number {
  const lang = d.indexOf(0, end + 3);
  const translated = lang < 0 ? -1 : d.indexOf(0, lang + 1);
  return translated < 0 ? d.length : translated + 1;
}
/** Runs of printable characters only, so chance matches inside binary data stay out. */
const readable = (b: Buffer) => (b.toString('latin1').match(/[\x20-\x7e\xa0-\xff]{4,}/g) ?? []).join('\n');
