import type { Request } from 'express';

/**
 * Resolves the effective client IP safely:
 * - When trustProxy is false (default): strictly uses req.socket.remoteAddress so
 *   attackers cannot spoof X-Forwarded-For.
 * - When trustProxy is true (behind 1 trusted proxy like Vercel / Nginx with `trust proxy = 1`):
 *   prefers Express's `req.ip` (which extracts the rightmost proxy-appended hop) rather than
 *   the spoofable leftmost entry of X-Forwarded-For.
 */
export function resolveClientIp(req: Request, trustProxy: boolean): string {
  if (trustProxy) {
    if (typeof req.ip === 'string' && req.ip.trim()) {
      return req.ip.trim();
    }
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
      const hops = forwarded
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean);
      if (hops.length > 0) {
        return hops[hops.length - 1];
      }
    }
  }
  return req.socket?.remoteAddress || 'unknown';
}

interface AttemptEntry {
  count: number;
  lockoutCount: number;
  lockedUntil: number;
  lastSeen: number;
}

export class LoginRateLimiter {
  private readonly attempts = new Map<string, AttemptEntry>();
  private readonly maxAttempts: number;
  private readonly lockoutMs: number;
  private readonly maxLockoutMs: number;
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly trustProxy: boolean;

  constructor(options: {
    maxAttempts?: number;
    lockoutMs?: number;
    maxLockoutMs?: number;
    ttlMs?: number;
    maxEntries?: number;
    trustProxy?: boolean;
  } = {}) {
    this.maxAttempts = options.maxAttempts ?? 5;
    this.lockoutMs = options.lockoutMs ?? 60_000;
    this.maxLockoutMs = options.maxLockoutMs ?? 15 * 60_000;
    this.ttlMs = options.ttlMs ?? 15 * 60_000;
    this.maxEntries = options.maxEntries ?? 10_000;
    this.trustProxy = options.trustProxy ?? false;
  }

  /**
   * Keys rate limiting off socket.remoteAddress by default, or Express's rightmost
   * trusted-proxy `req.ip` when TRUST_PROXY=true (fixes S5).
   */
  getClientKey(req: Request): string {
    return resolveClientIp(req, this.trustProxy);
  }

  private pruneExpired(now: number, force = false) {
    if (!force && this.attempts.size < 256) return;
    for (const [key, entry] of this.attempts.entries()) {
      if (entry.lockedUntil <= now && now - entry.lastSeen > this.ttlMs) {
        this.attempts.delete(key);
      }
    }
  }

  private evictIfAtCapacity(key: string, now: number) {
    if (this.attempts.has(key) || this.attempts.size < this.maxEntries) return;
    this.pruneExpired(now, true);
    while (this.attempts.size >= this.maxEntries) {
      const oldestKey = this.attempts.keys().next().value;
      if (oldestKey === undefined) break;
      this.attempts.delete(oldestKey);
    }
  }

  check(req: Request, now = Date.now()): { blocked: boolean; retryAfterSec: number } {
    this.pruneExpired(now);
    const key = this.getClientKey(req);
    const entry = this.attempts.get(key);
    if (entry && entry.lockedUntil > now) {
      return {
        blocked: true,
        retryAfterSec: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)),
      };
    }
    return { blocked: false, retryAfterSec: 0 };
  }

  recordFailure(
    req: Request,
    now = Date.now()
  ): { locked: boolean; attemptsRemaining: number; retryAfterSec: number } {
    const key = this.getClientKey(req);
    const prev = this.attempts.get(key);
    const withinWindow = Boolean(prev && now - prev.lastSeen <= this.ttlMs);
    const prevCount = withinWindow && prev ? prev.count : 0;
    const prevLockoutCount = withinWindow && prev ? prev.lockoutCount : 0;
    const nextCount = prevCount + 1;
    const locked = nextCount >= this.maxAttempts;
    const nextLockoutCount = locked ? prevLockoutCount + 1 : prevLockoutCount;
    const currentLockoutMs = locked
      ? Math.min(this.lockoutMs * 2 ** prevLockoutCount, this.maxLockoutMs)
      : 0;

    this.evictIfAtCapacity(key, now);
    // Refresh insertion order for LRU/oldest eviction
    this.attempts.delete(key);
    this.attempts.set(key, {
      count: locked ? 0 : nextCount,
      lockoutCount: nextLockoutCount,
      lockedUntil: locked ? now + currentLockoutMs : 0,
      lastSeen: now,
    });

    return {
      locked,
      attemptsRemaining: locked ? 0 : this.maxAttempts - nextCount,
      retryAfterSec: locked ? Math.max(1, Math.ceil(currentLockoutMs / 1000)) : 0,
    };
  }

  reset(req: Request): void {
    const key = this.getClientKey(req);
    this.attempts.delete(key);
  }
}
