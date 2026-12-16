import jsQR from 'jsqr';

/** Reads a QR code out of camera pixels. Pure, so it is testable without a camera. */
export function decodeQr(image: ImageData): string | null {
  return jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' })?.data ?? null;
}

/** Reads a QR code from a photo or screenshot (the fallback when the camera is blocked or unavailable). */
export async function decodeQrFile(file: Blob, maxSide = 1400): Promise<string | null> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bmp.width * scale));
  canvas.height = Math.max(1, Math.round(bmp.height * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return decodeQr(ctx.getImageData(0, 0, canvas.width, canvas.height));
}

/** The ticket code inside whatever the QR held: our ticket link, or a bare code. */
export function codeFromScan(raw: string): string {
  const last = raw.trim().split(/[?#]/)[0]!.split('/').filter(Boolean).pop() ?? '';
  return last.toUpperCase().replace(/[^A-Z0-9]/g, '');
}
