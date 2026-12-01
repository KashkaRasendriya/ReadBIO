import { describe, expect, it } from 'vitest';
import {
  isValidItemId,
  sanitizeHref,
  sanitizeImageSrc,
  validatePinStrength,
} from '../shared/sanitize';
import { formatDate, getSafeThumbSrc, normalizeItemLinks } from '../shared/utils';

describe('URL & Input Sanitization (S3)', () => {
  it('allows safe navigation schemes and relative paths', () => {
    expect(sanitizeHref('https://example.com/path?a=1')).toBe('https://example.com/path?a=1');
    expect(sanitizeHref('http://localhost:3001/test')).toBe('http://localhost:3001/test');
    expect(sanitizeHref('mailto:hello@example.com')).toBe('mailto:hello@example.com');
    expect(sanitizeHref('tel:+1234567890')).toBe('tel:+1234567890');
    expect(sanitizeHref('/writing/hello-world')).toBe('/writing/hello-world');
    expect(sanitizeHref('#section')).toBe('#section');
  });

  it('rejects javascript:, data:, vbscript:, protocol-relative, and obfuscated URLs', () => {
    expect(sanitizeHref('javascript:alert(1)')).toBeNull();
    expect(sanitizeHref('  JaVaScRiPt:alert(1)  ')).toBeNull();
    expect(sanitizeHref('\t\njavascript:alert(1)')).toBeNull();
    expect(sanitizeHref('java\x00script:alert(1)')).toBeNull();
    expect(sanitizeHref('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeHref('vbscript:msgbox(1)')).toBeNull();
    expect(sanitizeHref('//evil.example.com/phish')).toBeNull();
    expect(sanitizeHref('/\\evil.example.com')).toBeNull();
    expect(sanitizeHref('')).toBeNull();
  });

  it('sanitizes image sources and rejects traversal or executable URIs', () => {
    expect(sanitizeImageSrc('/uploads/abc.webp')).toBe('/uploads/abc.webp');
    expect(sanitizeImageSrc('https://cdn.example.com/photo.jpg')).toBe(
      'https://cdn.example.com/photo.jpg'
    );
    expect(sanitizeImageSrc('javascript:alert(1)')).toBeNull();
    expect(sanitizeImageSrc('data:image/svg+xml,<svg onload=alert(1)>')).toBeNull();
    expect(sanitizeImageSrc('/uploads/../../etc/passwd')).toBeNull();
    expect(sanitizeImageSrc('//evil.com/x.png')).toBeNull();
  });

  it('strips dangerous links in normalizeItemLinks', () => {
    const links = normalizeItemLinks({
      links: [
        { label: 'Evil', url: 'javascript:alert(1)' },
        { label: 'GitHub', url: 'https://github.com/example' },
      ],
    });
    expect(links).toHaveLength(1);
    expect(links[0]).toEqual({ label: 'GitHub', url: 'https://github.com/example' });
  });

  it('validates opaque item IDs safely (S4)', () => {
    expect(isValidItemId('my-project-1')).toBe(true);
    expect(isValidItemId('projects/demo-app')).toBe(true);
    expect(isValidItemId('../secrets')).toBe(false);
    expect(isValidItemId('/etc/passwd')).toBe(false);
    expect(isValidItemId('a//b')).toBe(false);
    expect(isValidItemId('')).toBe(false);
  });
});

describe('PIN Strength Validation (Track 3)', () => {
  it('rejects weak, short, or common PINs', () => {
    expect(validatePinStrength('1234').valid).toBe(false);
    expect(validatePinStrength('password').valid).toBe(false);
    expect(validatePinStrength('Password').valid).toBe(false); // missing digit
    expect(validatePinStrength('PASSWORD1').valid).toBe(false); // missing lowercase
    expect(validatePinStrength('password1').valid).toBe(false); // missing uppercase
    expect(validatePinStrength('Password1').valid).toBe(false); // in common list
    expect(validatePinStrength('AAAAAAAA').valid).toBe(false);
  });

  it('accepts strong mixed-case alphanumeric or symbol passwords', () => {
    const res = validatePinStrength('StudioGuard2026!');
    expect(res.valid).toBe(true);
    expect(res.label).toBe('Strong');
  });
});

describe('Utility Safety Fixes (B10)', () => {
  it('never throws RangeError on invalid dates in formatDate', () => {
    expect(formatDate('2026-03-15')).toBe('Mar 15, 2026');
    expect(formatDate('not-a-valid-date')).toBe('not-a-valid-date');
    expect(formatDate('')).toBe('');
    expect(formatDate(null)).toBe('');
    expect(formatDate(undefined)).toBe('');
  });

  it('returns explicit thumbSrc or falls back directly to src without /_thumbs rewrite', () => {
    expect(getSafeThumbSrc({ src: '/uploads/full.jpg', thumbSrc: '/uploads/thumb.webp' })).toBe(
      '/uploads/thumb.webp'
    );
    expect(getSafeThumbSrc({ src: '/uploads/full.jpg' })).toBe('/uploads/full.jpg');
  });
});
