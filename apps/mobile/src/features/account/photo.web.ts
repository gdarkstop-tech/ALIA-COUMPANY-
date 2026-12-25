import { PROFILE_PHOTO_SIDE } from '@ghayarly/shared';
import type { PickedPhoto } from './photo';

export const canPickPhoto = () => true;

/** Asks the browser for a picture, cuts the middle square (a little higher for a standing person) and shrinks it. */
export async function pickPhoto(): Promise<PickedPhoto> {
  const file = await choose();
  if (!file) return null;
  const url = URL.createObjectURL(file);
  try {
    const img = await decode(url);
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    if (!side) throw new Error('PHOTO_INVALID');
    const out = Math.min(PROFILE_PHOTO_SIDE, side);
    const canvas = document.createElement('canvas');
    canvas.width = out;
    canvas.height = out;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('PHOTO_INVALID');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, out, out);
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) * 0.35, side, side, 0, 0, out, out);
    // Drawing again also drops everything hidden in the file (place, device, date).
    return canvas.toDataURL('image/jpeg', 0.86).split(',')[1] ?? null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function choose(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp';
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

function decode(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('PHOTO_INVALID'));
    img.src = url;
  });
}
