const ALLOWED_UPLOAD_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
]);

export interface OptimizedImagePayload {
  fullDataUrl: string;
  thumbDataUrl: string;
}

/**
 * Optimizes an uploaded raster image in the browser (max 1600px full + 320x180 WebP cover thumb).
 * Strictly closes ImageBitmap inside try/finally to prevent GPU memory leaks (fixes B10).
 */
export async function optimizeImageInBrowser(file: File): Promise<OptimizedImagePayload> {
  if (file.type && !ALLOWED_UPLOAD_TYPES.has(file.type.toLowerCase())) {
    throw new Error(
      'Unsupported file type. Only JPEG, PNG, WebP, and AVIF images are allowed (SVG is blocked for security).'
    );
  }

  const bitmap = await createImageBitmap(file);
  try {
    // 1. Full lightbox image (max 1600px wide)
    const scale = bitmap.width > 1600 ? 1600 / bitmap.width : 1;
    const fullW = Math.max(1, Math.round(bitmap.width * scale));
    const fullH = Math.max(1, Math.round(bitmap.height * scale));
    const fullCanvas = document.createElement('canvas');
    fullCanvas.width = fullW;
    fullCanvas.height = fullH;
    const fullCtx = fullCanvas.getContext('2d');
    if (!fullCtx) throw new Error('Canvas 2D context is unavailable.');
    fullCtx.drawImage(bitmap, 0, 0, fullW, fullH);
    const fullDataUrl = fullCanvas.toDataURL('image/jpeg', 0.85);

    // 2. 320x180 cover thumbnail in WebP (falls back to JPEG if browser lacks WebP encode)
    const thumbW = 320;
    const thumbH = 180;
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = thumbW;
    thumbCanvas.height = thumbH;
    const thumbCtx = thumbCanvas.getContext('2d');
    if (!thumbCtx) throw new Error('Canvas 2D context is unavailable.');

    const targetRatio = thumbW / thumbH;
    const srcRatio = bitmap.width / bitmap.height;
    let sx = 0;
    let sy = 0;
    let sw = bitmap.width;
    let sh = bitmap.height;
    if (srcRatio > targetRatio) {
      sw = bitmap.height * targetRatio;
      sx = (bitmap.width - sw) / 2;
    } else {
      sh = bitmap.width / targetRatio;
      sy = (bitmap.height - sh) / 2;
    }
    thumbCtx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, thumbW, thumbH);

    let thumbDataUrl = thumbCanvas.toDataURL('image/webp', 0.8);
    if (!thumbDataUrl.startsWith('data:image/webp')) {
      thumbDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.8);
    }

    return { fullDataUrl, thumbDataUrl };
  } finally {
    bitmap.close();
  }
}
