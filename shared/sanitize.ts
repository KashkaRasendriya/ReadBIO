import { FIELD_LIMITS } from './field-limits.js';
import type { ImageEntry, LinkItem, PinCheckResult } from './types.js';

const ALLOWED_HREF_PROTOCOLS = new Set(['https:', 'http:', 'mailto:', 'tel:']);
const ALLOWED_IMAGE_PROTOCOLS = new Set(['https:', 'http:']);

const COMMON_WEAK_PINS = new Set([
  '12345678',
  '123456789',
  '1234567890',
  'password',
  'password1',
  'password123',
  'admin123',
  'admin1234',
  'qwerty123',
  'letmein1',
  'welcome1',
  'studiopin',
  'changeme',
  'passw0rd',
  '00000000',
  '11111111',
]);

/**
 * Strips ASCII control chars & leading/trailing whitespace used to bypass scheme checks.
 */
function normalizeUrlInput(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  // Remove ASCII control chars (0x00-0x1F, 0x7F)
  let cleaned = '';
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code > 31 && code !== 127) {
      cleaned += raw[i];
    }
  }
  return cleaned.trim();
}

/**
 * Allowlists safe navigation URLs only:
 * - https:, http:, mailto:, tel:
 * - single-slash relative paths ("/...") — explicitly rejects protocol-relative "//..."
 * Rejects javascript:, data:, vbscript:, file:, blob:, etc.
 */
export function sanitizeHref(raw: unknown): string | null {
  const cleaned = normalizeUrlInput(raw);
  if (!cleaned) return null;

  // Reject backslashes disguised as slashes
  if (cleaned.startsWith('/') && !cleaned.startsWith('//') && !cleaned.startsWith('/\\')) {
    return cleaned;
  }

  // Allow pure hash anchors
  if (cleaned.startsWith('#')) {
    return cleaned;
  }

  try {
    const parsed = new URL(cleaned);
    if (!ALLOWED_HREF_PROTOCOLS.has(parsed.protocol.toLowerCase())) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

/**
 * Allowlists safe image URLs for persisted content:
 * - single-slash relative paths ("/uploads/...", "/default-avatar.svg")
 * - https: / http:
 * Rejects javascript:, data:, vbscript:, protocol-relative "//...", and traversal "..".
 */
export function sanitizeImageSrc(raw: unknown): string | null {
  const cleaned = normalizeUrlInput(raw);
  if (!cleaned) return null;

  if (cleaned.startsWith('/') && !cleaned.startsWith('//') && !cleaned.startsWith('/\\')) {
    if (cleaned.includes('..') || cleaned.includes('\\')) return null;
    return cleaned;
  }

  try {
    const parsed = new URL(cleaned);
    if (!ALLOWED_IMAGE_PROTOCOLS.has(parsed.protocol.toLowerCase())) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

export function sanitizeLinksList(links: unknown): LinkItem[] {
  if (!Array.isArray(links)) return [];
  const out: LinkItem[] = [];
  for (const item of links) {
    if (!item || typeof item !== 'object') continue;
    const rawUrl = (item as LinkItem).url;
    const safeUrl = sanitizeHref(rawUrl);
    if (!safeUrl) continue;
    const rawLabel = typeof (item as LinkItem).label === 'string' ? (item as LinkItem).label!.trim() : '';
    out.push({
      ...(rawLabel ? { label: rawLabel.slice(0, FIELD_LIMITS.linkRowLabel) } : {}),
      url: safeUrl,
    });
  }
  return out;
}

export function sanitizeImagesList(images: unknown): ImageEntry[] {
  if (!Array.isArray(images)) return [];
  const out: ImageEntry[] = [];
  for (const item of images) {
    if (!item || typeof item !== 'object') continue;
    const safeSrc = sanitizeImageSrc((item as ImageEntry).src);
    if (!safeSrc) continue;
    const safeThumb = (item as ImageEntry).thumbSrc
      ? sanitizeImageSrc((item as ImageEntry).thumbSrc)
      : null;
    const alt =
      typeof (item as ImageEntry).alt === 'string'
        ? (item as ImageEntry).alt!.trim().slice(0, FIELD_LIMITS.imageAlt)
        : '';
    out.push({
      src: safeSrc,
      ...(safeThumb ? { thumbSrc: safeThumb } : {}),
      ...(alt ? { alt } : {}),
    });
  }
  return out;
}

const ITEM_ID_REGEX = /^[a-z0-9](?:[a-z0-9/_-]{0,118}[a-z0-9])?$/;

export function isValidItemId(id: unknown): id is string {
  if (typeof id !== 'string') return false;
  if (!ITEM_ID_REGEX.test(id)) return false;
  if (id.includes('..') || id.includes('//')) return false;
  return true;
}

export function isValidSectionId(id: unknown): id is string {
  if (typeof id !== 'string') return false;
  return /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/.test(id);
}

/**
 * Strong Studio PIN / password validator shared by onboarding UI & backend.
 * Requirements:
 * - 8 to 128 characters
 * - At least one lowercase letter
 * - At least one uppercase letter
 * - At least one digit
 * - Not in common weak password/PIN denylist
 */
export function validatePinStrength(rawPin: string): PinCheckResult {
  const pin = typeof rawPin === 'string' ? rawPin : '';
  const checks = {
    minLength: pin.length >= 8,
    maxLength: pin.length <= 128,
    hasLowercase: /[a-z]/.test(pin),
    hasUppercase: /[A-Z]/.test(pin),
    hasDigit: /\d/.test(pin),
    notCommon:
      pin.length > 0 &&
      !COMMON_WEAK_PINS.has(pin.toLowerCase()) &&
      !/^(.)\1+$/.test(pin),
  };

  let score = 0;
  if (checks.minLength) score++;
  if (checks.hasLowercase && checks.hasUppercase) score++;
  if (checks.hasDigit) score++;
  if (pin.length >= 12 || /[^a-zA-Z0-9]/.test(pin)) score++;

  const label: PinCheckResult['label'] =
    score <= 1 ? 'Weak' : score === 2 ? 'Fair' : score === 3 ? 'Good' : 'Strong';

  const valid =
    checks.minLength &&
    checks.maxLength &&
    checks.hasLowercase &&
    checks.hasUppercase &&
    checks.hasDigit &&
    checks.notCommon;

  let error: string | undefined;
  if (!checks.minLength) {
    error = 'Password must be at least 8 characters long.';
  } else if (!checks.maxLength) {
    error = 'Password must be 128 characters or fewer.';
  } else if (!checks.hasUppercase || !checks.hasLowercase) {
    error = 'Password must include both uppercase and lowercase letters.';
  } else if (!checks.hasDigit) {
    error = 'Password must include at least one number.';
  } else if (!checks.notCommon) {
    error = 'This password is too common or repetitive. Choose a stronger one.';
  }

  return { valid, score, label, checks, error };
}
