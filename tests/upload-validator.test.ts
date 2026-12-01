import { describe, expect, it } from 'vitest';
import {
  MAX_UPLOAD_BYTES,
  SAFE_UPLOAD_FILENAME_REGEX,
  UploadValidationError,
  validateBase64ImageUpload,
} from '../server/uploads/validator';

// Minimal valid magic-byte payloads
const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const VALID_JPEG_BYTES = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);
const INVALID_WEBP_BYTES = Buffer.from([
  0x52, 0x49, 0x46, 0x46, 0x14, 0x00, 0x00, 0x00, 0x57, 0x45, 0x50, 0x50, // "WEPP" (invalid)
]);
const REAL_WEBP_BYTES = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x14, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP'),
  Buffer.from('VP8 '),
]);
const VALID_AVIF_BYTES = Buffer.concat([
  Buffer.from([0x00, 0x00, 0x00, 0x18]),
  Buffer.from('ftypavif'),
  Buffer.from([0x00, 0x00, 0x00, 0x00]),
  Buffer.from('avifmif1'),
]);
const VALID_AVIF_MIF1_BYTES = Buffer.concat([
  Buffer.from([0x00, 0x00, 0x00, 0x18]),
  Buffer.from('ftypmif1'),
  Buffer.from([0x00, 0x00, 0x00, 0x00]),
  Buffer.from('miafavif'),
]);
const INVALID_HEIC_MIF1_BYTES = Buffer.concat([
  Buffer.from([0x00, 0x00, 0x00, 0x18]),
  Buffer.from('ftypmif1'),
  Buffer.from([0x00, 0x00, 0x00, 0x00]),
  Buffer.from('heicheix'),
]);

describe('Upload Magic-Byte & SVG Rejection Validator (S6)', () => {
  it('accepts valid PNG, JPEG, and WebP images with random UUID filenames', () => {
    const png = validateBase64ImageUpload(
      `data:image/png;base64,${VALID_PNG_BYTES.toString('base64')}`
    );
    expect(png.mimeType).toBe('image/png');
    expect(png.ext).toBe('png');
    expect(SAFE_UPLOAD_FILENAME_REGEX.test(png.filename)).toBe(true);

    const jpg = validateBase64ImageUpload(
      `data:image/jpeg;base64,${VALID_JPEG_BYTES.toString('base64')}`
    );
    expect(jpg.mimeType).toBe('image/jpeg');
    expect(jpg.ext).toBe('jpg');

    const webp = validateBase64ImageUpload(
      `data:image/webp;base64,${REAL_WEBP_BYTES.toString('base64')}`
    );
    expect(webp.mimeType).toBe('image/webp');
    expect(webp.ext).toBe('webp');

    const avif = validateBase64ImageUpload(
      `data:image/avif;base64,${VALID_AVIF_BYTES.toString('base64')}`
    );
    expect(avif.mimeType).toBe('image/avif');
    expect(avif.ext).toBe('avif');

    const avifMif1 = validateBase64ImageUpload(
      `data:image/avif;base64,${VALID_AVIF_MIF1_BYTES.toString('base64')}`
    );
    expect(avifMif1.mimeType).toBe('image/avif');
  });

  it('blocks SVG uploads even when disguised with an image/png MIME prefix', () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>');

    expect(() =>
      validateBase64ImageUpload(`data:image/svg+xml;base64,${svg.toString('base64')}`)
    ).toThrow(UploadValidationError);

    expect(() =>
      validateBase64ImageUpload(`data:image/png;base64,${svg.toString('base64')}`)
    ).toThrow(UploadValidationError);
  });

  it('rejects mismatched MIME declarations and unrecognized signatures', () => {
    expect(() =>
      validateBase64ImageUpload(`data:image/webp;base64,${VALID_PNG_BYTES.toString('base64')}`)
    ).toThrow(UploadValidationError);

    expect(() =>
      validateBase64ImageUpload(`data:image/webp;base64,${INVALID_WEBP_BYTES.toString('base64')}`)
    ).toThrow(UploadValidationError);

    expect(() =>
      validateBase64ImageUpload(
        `data:image/avif;base64,${INVALID_HEIC_MIF1_BYTES.toString('base64')}`
      )
    ).toThrow(UploadValidationError);
  });

  it('rejects uploads exceeding the 5 MB limit with HTTP 413', () => {
    const oversized = Buffer.alloc(MAX_UPLOAD_BYTES + 100);
    VALID_PNG_BYTES.copy(oversized);
    try {
      validateBase64ImageUpload(oversized.toString('base64'));
      expect.unreachable('Expected UploadValidationError');
    } catch (err) {
      expect(err).toBeInstanceOf(UploadValidationError);
      expect((err as UploadValidationError).statusCode).toBe(413);
    }
  });
});
