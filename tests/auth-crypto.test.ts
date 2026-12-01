import { describe, expect, it } from 'vitest';
import {
  computeAuthFingerprint,
  createSignedSessionToken,
  generateSessionSecret,
  hashPinScrypt,
  verifyEnvPinConstantTime,
  verifyPinScrypt,
  verifySignedSessionToken,
} from '../server/auth/crypto';

describe('Auth Cryptography (S5)', () => {
  it('hashes PIN with unique random salt via scrypt and verifies accurately', () => {
    const pin = 'MySecurePin#2026';
    const h1 = hashPinScrypt(pin);
    const h2 = hashPinScrypt(pin);

    expect(h1.salt).not.toBe(h2.salt);
    expect(h1.hash).not.toBe(h2.hash);
    expect(JSON.stringify(h1)).not.toContain(pin);

    expect(verifyPinScrypt(pin, h1)).toBe(true);
    expect(verifyPinScrypt(pin, h2)).toBe(true);
    expect(verifyPinScrypt('WrongPin#2026', h1)).toBe(false);
    expect(verifyPinScrypt('', h1)).toBe(false);
  });

  it('verifies environment PINs in constant time', () => {
    expect(verifyEnvPinConstantTime('AlphaBeta99!', 'AlphaBeta99!')).toBe(true);
    expect(verifyEnvPinConstantTime('AlphaBeta99', 'AlphaBeta99!')).toBe(false);
    expect(verifyEnvPinConstantTime('', 'AlphaBeta99!')).toBe(false);
  });

  it('signs and verifies session cookies with independent 256-bit secret and invalidates on rotation or expiry', () => {
    const secret = generateSessionSecret();
    expect(secret).toHaveLength(64); // 256 bits hex

    const fp = computeAuthFingerprint(secret, 'hash-v1');
    const now = 1_700_000_000_000;
    const token = createSignedSessionToken(secret, fp, now + 60_000);

    expect(verifySignedSessionToken(token, secret, fp, now + 10_000)).toBe(true);
    // Expired
    expect(verifySignedSessionToken(token, secret, fp, now + 61_000)).toBe(false);
    // Tampered
    const tampered = token.slice(0, -1) + (token.endsWith('a') ? 'b' : 'a');
    expect(verifySignedSessionToken(tampered, secret, fp, now + 10_000)).toBe(false);
    // Rotated PIN fingerprint invalidates old sessions
    const rotatedFp = computeAuthFingerprint(secret, 'hash-v2');
    expect(verifySignedSessionToken(token, secret, rotatedFp, now + 10_000)).toBe(false);
  });
});
