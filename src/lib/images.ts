import { ClientPhoto } from '../types';

export const MAX_PHOTO_DATA_URL_LENGTH = 700_000;
export const MAX_PHOTOS_PER_RECORD = 10;

/**
 * Computes proportionally scaled dimensions so neither side exceeds maxDimension.
 * Never upscales images that are already smaller than maxDimension.
 */
export function computeScaledDimensions(
  width: number,
  height: number,
  maxDimension = 1280
): { width: number; height: number } {
  if (width <= 0 || height <= 0) {
    return { width: 0, height: 0 };
  }
  const longest = Math.max(width, height);
  if (longest <= maxDimension) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const scale = maxDimension / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Estimates the decoded byte length of a base64 data URL payload.
 */
export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const base64 = dataUrl.slice(commaIdx + 1).trim();
  if (!base64) return 0;
  let padding = 0;
  if (base64.endsWith('==')) padding = 2;
  else if (base64.endsWith('=')) padding = 1;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

export function isHeicFileNameOrType(file: Pick<File, 'name' | 'type'>): boolean {
  return (
    /(^image\/heic|^image\/heif)/i.test(file.type || '') ||
    /\.(heic|heif)$/i.test(file.name || '')
  );
}

function loadImageFromBlob(blob: Blob, displayName: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`Could not read image "${displayName}".`));
    };
    img.src = objectUrl;
  });
}

async function decodeImageWithHeicFallback(file: File): Promise<HTMLImageElement> {
  try {
    return await loadImageFromBlob(file, file.name);
  } catch (nativeErr) {
    // Dynamically import heic-to so the WASM decoder is only fetched when needed
    const { heicTo, isHeic } = await import('heic-to');
    const looksLikeHeic = isHeicFileNameOrType(file) || (await isHeic(file).catch(() => false));
    if (looksLikeHeic) {
      const jpegBlob = await heicTo({
        blob: file,
        type: 'image/jpeg',
        quality: 0.9,
      });
      return loadImageFromBlob(jpegBlob, file.name);
    }
    throw new Error(
      `Could not read image "${file.name}". Supported formats include JPEG, PNG, WebP, and HEIC.`
    );
  }
}

function encodeCanvas(
  img: HTMLImageElement,
  width: number,
  height: number,
  quality: number
): { dataUrl: string; mimeType: string } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image compression is not supported in this browser.');
  }
  ctx.drawImage(img, 0, 0, width, height);

  // Prefer WebP when supported by the browser for best quality/size ratio
  let dataUrl = canvas.toDataURL('image/webp', quality);
  let mimeType = 'image/webp';
  if (!dataUrl.startsWith('data:image/webp')) {
    dataUrl = canvas.toDataURL('image/jpeg', quality);
    mimeType = 'image/jpeg';
  }
  return { dataUrl, mimeType };
}

/**
 * Compresses an uploaded image file client-side to WebP (or JPEG fallback),
 * ensuring the resulting data URL stays comfortably below Firestore's 1 MiB doc limit.
 * Automatically decodes HEIC/HEIF photos when the browser cannot read them natively.
 */
export async function compressImageFile(
  file: File,
  opts?: { maxDimension?: number; quality?: number }
): Promise<Omit<ClientPhoto, 'id' | 'createdAt' | 'createdBy'>> {
  const maxDimension = opts?.maxDimension ?? 1280;
  const quality = opts?.quality ?? 0.75;

  const img = await decodeImageWithHeicFallback(file);
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;

  let { width, height } = computeScaledDimensions(srcWidth, srcHeight, maxDimension);
  let encoded = encodeCanvas(img, width, height, quality);

  if (encoded.dataUrl.length > MAX_PHOTO_DATA_URL_LENGTH) {
    encoded = encodeCanvas(img, width, height, 0.55);
  }

  if (encoded.dataUrl.length > MAX_PHOTO_DATA_URL_LENGTH) {
    const smaller = computeScaledDimensions(srcWidth, srcHeight, 960);
    width = smaller.width;
    height = smaller.height;
    encoded = encodeCanvas(img, width, height, 0.55);
  }

  if (encoded.dataUrl.length > MAX_PHOTO_DATA_URL_LENGTH) {
    throw new Error(
      `Photo "${file.name}" is still too large after compression. Please choose a smaller photo.`
    );
  }

  return {
    dataUrl: encoded.dataUrl,
    mimeType: encoded.mimeType,
    width,
    height,
    sizeBytes: estimateDataUrlBytes(encoded.dataUrl),
  };
}
