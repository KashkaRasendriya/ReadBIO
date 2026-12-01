import crypto from 'node:crypto';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export type AllowedImageExt = 'jpg' | 'png' | 'webp' | 'avif';
export type AllowedImageMime = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/avif';

export interface ValidatedUpload {
  buffer: Buffer;
  ext: AllowedImageExt;
  mimeType: AllowedImageMime;
  filename: string;
}

export class UploadValidationError extends Error {
  readonly statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'UploadValidationError';
    this.statusCode = statusCode;
  }
}

/**
 * Inspects actual binary magic bytes to determine image type.
 * Strictly allows JPEG, PNG, WebP, and AVIF only.
 * Rejects SVG, HTML, polyglots, scripts, and unsupported formats (fixes S6).
 */
export function detectRasterImageType(
  buffer: Buffer
): { ext: AllowedImageExt; mimeType: AllowedImageMime } | null {
  if (buffer.length < 12) return null;

  // Reject any text/XML/SVG/HTML preamble explicitly
  const headText = buffer.subarray(0, 256).toString('utf8').trimStart().toLowerCase();
  if (
    headText.startsWith('<svg') ||
    headText.startsWith('<?xml') ||
    headText.startsWith('<!doctype') ||
    headText.startsWith('<html') ||
    headText.startsWith('<script')
  ) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mimeType: 'image/jpeg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: 'png', mimeType: 'image/png' };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mimeType: 'image/webp' };
  }

  // AVIF: ISO BMFF `ftyp` box with major brand `avif`/`avis`, or `mif1`/`msf1` listing `avif`/`avis` in compatible brands
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    const majorBrand = buffer.subarray(8, 12).toString('ascii');
    if (majorBrand === 'avif' || majorBrand === 'avis') {
      return { ext: 'avif', mimeType: 'image/avif' };
    }
    if (majorBrand === 'mif1' || majorBrand === 'msf1') {
      const boxSize = buffer.readUInt32BE(0);
      const limit = Math.min(boxSize >= 16 ? boxSize : buffer.length, buffer.length, 64);
      for (let offset = 16; offset + 4 <= limit; offset += 4) {
        const compat = buffer.subarray(offset, offset + 4).toString('ascii');
        if (compat === 'avif' || compat === 'avis') {
          return { ext: 'avif', mimeType: 'image/avif' };
        }
      }
    }
  }

  return null;
}

export function validateBase64ImageUpload(rawDataUrlOrBase64: string): ValidatedUpload {
  if (typeof rawDataUrlOrBase64 !== 'string' || !rawDataUrlOrBase64.trim()) {
    throw new UploadValidationError('Image payload is empty.');
  }

  const trimmed = rawDataUrlOrBase64.trim();
  let declaredMime: string | null = null;
  let base64Part = trimmed;

  const dataUrlMatch = trimmed.match(/^data:([^;,]+);base64,(.+)$/s);
  if (dataUrlMatch) {
    declaredMime = dataUrlMatch[1].toLowerCase().trim();
    base64Part = dataUrlMatch[2];
    if (declaredMime === 'image/svg+xml' || declaredMime.includes('svg') || declaredMime.includes('html')) {
      throw new UploadValidationError('SVG and HTML uploads are not permitted for security reasons.');
    }
  }

  const normalizedB64 = base64Part.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(normalizedB64)) {
    throw new UploadValidationError('Invalid base64 image data.');
  }

  // Quick pre-check before decoding oversized payloads
  const estimatedBytes = Math.floor((normalizedB64.length * 3) / 4);
  if (estimatedBytes > MAX_UPLOAD_BYTES + 64) {
    throw new UploadValidationError('Image exceeds the 5 MB maximum upload size.', 413);
  }

  const buffer = Buffer.from(normalizedB64, 'base64');
  if (buffer.length === 0) {
    throw new UploadValidationError('Decoded image is empty.');
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new UploadValidationError('Image exceeds the 5 MB maximum upload size.', 413);
  }

  const detected = detectRasterImageType(buffer);
  if (!detected) {
    throw new UploadValidationError(
      'Unsupported image format. Allowed formats: WebP, JPEG, PNG, and AVIF.'
    );
  }

  if (
    declaredMime &&
    declaredMime !== detected.mimeType &&
    !(declaredMime === 'image/jpg' && detected.mimeType === 'image/jpeg')
  ) {
    throw new UploadValidationError(
      'Declared MIME type does not match actual image file signature.'
    );
  }

  const filename = `${crypto.randomUUID()}.${detected.ext}`;
  return {
    buffer,
    ext: detected.ext,
    mimeType: detected.mimeType,
    filename,
  };
}

export const SAFE_UPLOAD_FILENAME_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|avif)$/;

export function mimeTypeForUploadFilename(filename: string): AllowedImageMime | null {
  if (!SAFE_UPLOAD_FILENAME_REGEX.test(filename)) return null;
  if (filename.endsWith('.webp')) return 'image/webp';
  if (filename.endsWith('.png')) return 'image/png';
  if (filename.endsWith('.avif')) return 'image/avif';
  if (filename.endsWith('.jpg')) return 'image/jpeg';
  return null;
}
