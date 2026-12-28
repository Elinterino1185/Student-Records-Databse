import { FIELD_LIMITS, LOGO_DATA_URL_PATTERN } from '../types';

export const SCHOOL_LOGO_CACHE_KEY = 'tnhs_school_logo_cache_v1';

export function getCachedSchoolLogo(): string {
  try {
    const val = localStorage.getItem(SCHOOL_LOGO_CACHE_KEY) || '';
    if (!val) return '';
    return val.length <= FIELD_LIMITS.logoUrlMax && LOGO_DATA_URL_PATTERN.test(val)
      ? val
      : '';
  } catch {
    return '';
  }
}

export function setCachedSchoolLogo(logoUrl: string): void {
  try {
    if (!logoUrl) {
      localStorage.removeItem(SCHOOL_LOGO_CACHE_KEY);
    } else if (
      logoUrl.length <= FIELD_LIMITS.logoUrlMax &&
      LOGO_DATA_URL_PATTERN.test(logoUrl)
    ) {
      localStorage.setItem(SCHOOL_LOGO_CACHE_KEY, logoUrl);
    }
  } catch {
    // localStorage unavailable
  }
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read the selected image file.'));
    };
    img.src = objectUrl;
  });
}

function renderToDataUrl(
  img: HTMLImageElement,
  maxDim: number,
  mime: 'image/webp' | 'image/png' | 'image/jpeg',
  quality?: number
): string {
  const srcW = img.naturalWidth || img.width || maxDim;
  const srcH = img.naturalHeight || img.height || maxDim;
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas image processing is unavailable in this browser.');
  }

  if (mime === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
  } else {
    ctx.clearRect(0, 0, targetW, targetH);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetW, targetH);

  return canvas.toDataURL(mime, quality);
}

/**
 * Resizes and compresses any uploaded school logo image into a crisp square-friendly
 * WebP/PNG/JPEG data URL guaranteed to stay well within Firestore's field limit.
 */
export async function processSchoolLogoFile(file: File): Promise<string> {
  const isImage =
    file.type.startsWith('image/') ||
    /\.(png|jpe?g|webp|svg|gif|bmp)$/i.test(file.name);

  if (!isImage) {
    throw new Error('Please choose a valid image file (PNG, JPG, WebP, or SVG).');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Logo image must be smaller than 15 MB.');
  }

  const img = await loadImageFromFile(file);

  const attempts: Array<{
    dim: number;
    mime: 'image/webp' | 'image/png' | 'image/jpeg';
    quality?: number;
  }> = [
    { dim: 280, mime: 'image/webp', quality: 0.9 },
    { dim: 240, mime: 'image/webp', quality: 0.82 },
    { dim: 220, mime: 'image/png' },
    { dim: 180, mime: 'image/webp', quality: 0.75 },
    { dim: 160, mime: 'image/png' },
    { dim: 200, mime: 'image/jpeg', quality: 0.82 },
    { dim: 140, mime: 'image/jpeg', quality: 0.75 },
  ];

  for (const attempt of attempts) {
    const dataUrl = renderToDataUrl(img, attempt.dim, attempt.mime, attempt.quality);
    if (
      dataUrl.length <= FIELD_LIMITS.logoUrlMax &&
      LOGO_DATA_URL_PATTERN.test(dataUrl)
    ) {
      return dataUrl;
    }
  }

  throw new Error('Uploaded logo could not be compressed small enough. Please use a simpler PNG or JPG image.');
}
