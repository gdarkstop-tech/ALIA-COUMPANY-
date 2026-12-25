import { createHash } from 'node:crypto';
import * as jpeg from 'jpeg-js';
import { PROFILE_PHOTO_MAX_BYTES, PROFILE_PHOTO_SIDE } from '@ghayarly/shared';
import { PNG } from 'pngjs';
import { inspectImage } from './images';
import { downscale, orient, stripJpeg, stripPng, WoundImageError, type Rgba } from './wound-images';

const MAX_MEGAPIXELS = 16;
const MIN_SIDE = 64;
/** The database refuses anything larger (migration 0036). */
const MAX_STORED_BYTES = 200 * 1024;

/**
 * Profile photo (ADR 0028): the centre square, at most 512 px, re-encoded from the pixels. Nothing of the
 * uploaded file survives, so no location, device name or hidden data can be stored or shown to others.
 */
export function processProfilePhoto(buf: Buffer): { bytes: Buffer; sha256: string; side: number } {
  if (buf.length > PROFILE_PHOTO_MAX_BYTES) throw new WoundImageError('IMAGE_TOO_LARGE');
  const info = inspectImage(buf);
  if (!info || (info.type !== 'image/jpeg' && info.type !== 'image/png')) throw new WoundImageError('IMAGE_TYPE_INVALID');
  if (!info.width || !info.height || info.width * info.height > MAX_MEGAPIXELS * 1_000_000) throw new WoundImageError('IMAGE_TOO_LARGE');
  if (Math.min(info.width, info.height) < MIN_SIDE) throw new WoundImageError('IMAGE_TOO_SMALL');

  let pixels: Rgba;
  let orientation = 1;
  try {
    if (info.type === 'image/jpeg') {
      const stripped = stripJpeg(buf);
      orientation = stripped.orientation;
      pixels = jpeg.decode(stripped.bytes, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: MAX_MEGAPIXELS, maxMemoryUsageInMB: 400 });
    } else {
      const png = PNG.sync.read(stripPng(buf).bytes);
      pixels = { width: png.width, height: png.height, data: png.data };
    }
  } catch {
    throw new WoundImageError('IMAGE_UNREADABLE');
  }

  const crop = centreSquare(pixels);
  const side = Math.min(PROFILE_PHOTO_SIDE, crop.width);
  const square = orient(downscale(crop, side, side), orientation);
  for (const quality of [84, 72, 55]) {
    const bytes = Buffer.from(jpeg.encode({ data: square.data, width: side, height: side }, quality).data);
    if (bytes.length <= MAX_STORED_BYTES) return { bytes, sha256: createHash('sha256').update(bytes).digest('hex'), side };
  }
  throw new WoundImageError('IMAGE_TOO_LARGE');
}

function centreSquare(src: Rgba): Rgba {
  const side = Math.min(src.width, src.height);
  if (src.width === src.height) return src;
  const x0 = Math.floor((src.width - side) / 2);
  const y0 = Math.floor((src.height - side) / 2);
  const data = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++) {
    const from = ((y0 + y) * src.width + x0) * 4;
    data.set(src.data.subarray(from, from + side * 4), y * side * 4);
  }
  return { width: side, height: side, data };
}
