import crypto from 'node:crypto';

export const SCRYPT_PARAMS = {
  N: 16384,
  r: 8,
  p: 1,
  keyLen: 64,
} as const;

export interface ScryptHashRecord {
  algorithm: 'scrypt-v1';
  salt: string;
  hash: string;
  N: number;
  r: number;
  p: number;
}

export function generateSessionSecret(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function hashPinScrypt(pin: string): ScryptHashRecord {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, SCRYPT_PARAMS.keyLen, {
    N: SCRYPT_PARAMS.N,
    r: SCRYPT_PARAMS.r,
    p: SCRYPT_PARAMS.p,
  });
  return {
    algorithm: 'scrypt-v1',
    salt,
    hash: derived.toString('hex'),
    N: SCRYPT_PARAMS.N,
    r: SCRYPT_PARAMS.r,
    p: SCRYPT_PARAMS.p,
  };
}

export function verifyPinScrypt(candidate: string, record: ScryptHashRecord): boolean {
  if (!candidate || !record?.salt || !record?.hash) return false;
  try {
    const expected = Buffer.from(record.hash, 'hex');
    const derived = crypto.scryptSync(candidate, record.salt, expected.length, {
      N: record.N || SCRYPT_PARAMS.N,
      r: record.r || SCRYPT_PARAMS.r,
      p: record.p || SCRYPT_PARAMS.p,
    });
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/**
 * Constant-time comparison for environment-provided plaintext PINs without leaking length.
 */
export function verifyEnvPinConstantTime(candidate: string, expectedPin: string): boolean {
  if (!candidate || !expectedPin) return false;
  const key = crypto.randomBytes(32);
  const a = crypto.createHmac('sha256', key).update(candidate).digest();
  const b = crypto.createHmac('sha256', key).update(expectedPin).digest();
  return crypto.timingSafeEqual(a, b);
}

/**
 * Computes a non-reversible fingerprint of the current auth material so rotating
 * STUDIOPIN automatically invalidates existing sessions.
 */
export function computeAuthFingerprint(secret: string, authMaterial: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`dashboard-fp-v1:${authMaterial}`)
    .digest('hex')
    .slice(0, 32);
}

export function createSignedSessionToken(
  sessionSecret: string,
  authFingerprint: string,
  expiresAtMs: number
): string {
  const nonce = crypto.randomBytes(12).toString('hex');
  const payload = `${expiresAtMs}.${nonce}`;
  const sig = crypto
    .createHmac('sha256', sessionSecret)
    .update(`dashboard-session-v2:${payload}:${authFingerprint}`)
    .digest('hex');
  return `${payload}.${sig}`;
}

export function verifySignedSessionToken(
  token: string,
  sessionSecret: string,
  authFingerprint: string,
  nowMs = Date.now()
): boolean {
  if (!token || !sessionSecret || !authFingerprint) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;

  const [expiresRaw, nonce, providedSig] = parts;
  if (!/^\d+$/.test(expiresRaw) || !/^[a-f0-9]{24}$/.test(nonce) || !/^[a-f0-9]{64}$/.test(providedSig)) {
    return false;
  }

  const expiresAtMs = Number(expiresRaw);
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs) {
    return false;
  }

  const expectedSig = crypto
    .createHmac('sha256', sessionSecret)
    .update(`dashboard-session-v2:${expiresRaw}.${nonce}:${authFingerprint}`)
    .digest('hex');

  const a = Buffer.from(providedSig, 'hex');
  const b = Buffer.from(expectedSig, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
