import { Router, type Request, type Response } from 'express';
import { validatePinStrength } from '../../shared/sanitize.js';
import type { AuthStatusResponse } from '../../shared/types.js';
import { AlreadyConfiguredError, type AuthStore } from '../auth/auth-store.js';
import { createSignedSessionToken, verifySignedSessionToken } from '../auth/crypto.js';
import { resolveClientIp, type LoginRateLimiter } from '../auth/rate-limit.js';
import { isLoopbackIp, type ServerConfig } from '../env.js';
import type { StorageAdapter } from '../storage/types.js';

export const SESSION_COOKIE_NAME = 'portfolio_dashboard_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const SESSION_TTL_SEC = 12 * 60 * 60;

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      try {
        result[k] = decodeURIComponent(v);
      } catch {
        result[k] = v;
      }
    }
  }
  return result;
}

function isSecureRequest(req: Request, config: ServerConfig): boolean {
  if (config.isVercel) return true;
  if (req.secure) return true;
  if (config.trustProxy && req.headers['x-forwarded-proto'] === 'https') return true;
  return false;
}

export function setSessionCookie(
  res: Response,
  req: Request,
  config: ServerConfig,
  token: string,
  maxAgeSec: number
): void {
  const secure = isSecureRequest(req, config);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (secure) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export async function isRequestAuthenticated(
  req: Request,
  authStore: AuthStore
): Promise<{ configured: boolean; authenticated: boolean; source: 'env' | 'file' | 'blob' | 'none' }> {
  const state = await authStore.resolveState();
  if (!state.configured || !state.sessionSecret || !state.authFingerprint) {
    return { configured: false, authenticated: false, source: state.source };
  }
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) {
    return { configured: true, authenticated: false, source: state.source };
  }
  const ok = verifySignedSessionToken(token, state.sessionSecret, state.authFingerprint);
  return { configured: true, authenticated: ok, source: state.source };
}

function hasUntrustedProxyHeaders(req: Request, config: ServerConfig): boolean {
  if (config.trustProxy) return false;
  const xff = req.headers['x-forwarded-for'];
  const xfh = req.headers['x-forwarded-host'];
  const forwarded = req.headers.forwarded;
  const isNonEmpty = (val: string | string[] | undefined): boolean =>
    Array.isArray(val) ? val.some((v) => v.trim().length > 0) : Boolean(val && val.trim().length > 0);
  return isNonEmpty(xff) || isNonEmpty(xfh) || isNonEmpty(forwarded);
}

export function createAuthRouter(deps: {
  config: ServerConfig;
  authStore: AuthStore;
  rateLimiter: LoginRateLimiter;
  storage: StorageAdapter;
}): Router {
  const router = Router();
  const { config, authStore, rateLimiter, storage } = deps;

  router.get('/status', async (req, res) => {
    const auth = await isRequestAuthenticated(req, authStore);
    const clientIp = resolveClientIp(req, config.trustProxy);
    const loopback = isLoopbackIp(clientIp) && !hasUntrustedProxyHeaders(req, config);
    const canWriteFile = authStore.canWriteAuthFile();
    const isVercelWithBlob = config.isVercel && storage.mode === 'blob';

    let canInteractiveSetup = false;
    let setupBlockedReason: AuthStatusResponse['setupBlockedReason'] = null;

    if (!auth.configured) {
      if (!canWriteFile) {
        setupBlockedReason = 'readonly_filesystem';
      } else if (!loopback && !config.allowRemoteSetup && !isVercelWithBlob) {
        setupBlockedReason = 'remote_host';
      } else {
        canInteractiveSetup = true;
      }
    }

    const payload: AuthStatusResponse = {
      pinConfigured: auth.configured,
      pinSource: auth.source,
      canInteractiveSetup,
      setupBlockedReason,
      storageMode: storage.mode,
      storageConfigured: storage.isConfigured(),
      authenticated: auth.authenticated,
    };

    res.setHeader('Cache-Control', 'no-store');
    res.json(payload);
  });

  router.post('/setup', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');

    const limit = rateLimiter.check(req);
    if (limit.blocked) {
      res.setHeader('Retry-After', String(limit.retryAfterSec));
      res.status(429).json({
        error: `Too many failed attempts. Please try again in ${limit.retryAfterSec} seconds.`,
      });
      return;
    }

    if (!authStore.canWriteAuthFile()) {
      res.status(503).json({
        error:
          'This deployment uses a read-only filesystem without Vercel Blob Storage. Connect a Vercel Blob Store or configure STUDIOPIN in your hosting Environment Variables and redeploy.',
      });
      return;
    }

    const clientIp = resolveClientIp(req, config.trustProxy);
    const isDirectLoopback = isLoopbackIp(clientIp) && !hasUntrustedProxyHeaders(req, config);
    const isVercelWithBlob = config.isVercel && storage.mode === 'blob';
    if (!config.allowRemoteSetup && !isDirectLoopback && !isVercelWithBlob) {
      rateLimiter.recordFailure(req);
      res.status(403).json({
        error:
          'Interactive onboarding setup is restricted to localhost for security. Set STUDIOPIN in your environment variables (or set ALLOW_REMOTE_SETUP=true temporarily).',
      });
      return;
    }

    const current = await authStore.resolveState();
    if (current.configured) {
      rateLimiter.recordFailure(req);
      res.status(409).json({
        error: 'Dashboard password is already configured. Please sign in at /admin.',
      });
      return;
    }

    const body = (req.body || {}) as { pin?: unknown; confirmPin?: unknown };
    const pin = typeof body.pin === 'string' ? body.pin : '';
    const confirmPin = typeof body.confirmPin === 'string' ? body.confirmPin : '';

    const check = validatePinStrength(pin);
    if (!check.valid) {
      rateLimiter.recordFailure(req);
      res.status(400).json({ error: check.error || 'Password does not meet security requirements.' });
      return;
    }

    if (pin !== confirmPin) {
      rateLimiter.recordFailure(req);
      res.status(400).json({ error: 'Passwords do not match.' });
      return;
    }

    try {
      const initialized = await authStore.initializePin(pin);
      rateLimiter.reset(req);
      if (initialized.sessionSecret && initialized.authFingerprint) {
        const token = createSignedSessionToken(
          initialized.sessionSecret,
          initialized.authFingerprint,
          Date.now() + SESSION_TTL_MS
        );
        setSessionCookie(res, req, config, token, SESSION_TTL_SEC);
      }

      res.status(201).json({
        ok: true,
        authenticated: true,
      });
    } catch (err) {
      if (err instanceof AlreadyConfiguredError) {
        rateLimiter.recordFailure(req);
        res.status(409).json({
          error: 'Dashboard password is already configured. Please sign in at /admin.',
        });
        return;
      }
      throw err;
    }
  });

  router.post('/login', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');

    const limit = rateLimiter.check(req);
    if (limit.blocked) {
      res.setHeader('Retry-After', String(limit.retryAfterSec));
      res.status(429).json({
        error: `Too many failed attempts. Please try again in ${limit.retryAfterSec} seconds.`,
      });
      return;
    }

    const state = await authStore.resolveState();
    if (!state.configured || !state.sessionSecret || !state.authFingerprint) {
      res.status(503).json({
        error: 'STUDIOPIN is not configured yet. Complete initial onboarding setup first.',
      });
      return;
    }

    const body = (req.body || {}) as { pin?: unknown };
    const candidate = typeof body.pin === 'string' ? body.pin : '';

    if (!candidate || !state.verifyPin(candidate)) {
      await new Promise((r) => setTimeout(r, 250));
      const failure = rateLimiter.recordFailure(req);
      res.status(401).json({
        error: failure.locked
          ? 'Too many incorrect attempts. Login locked for 60 seconds.'
          : 'Incorrect password.',
      });
      return;
    }

    rateLimiter.reset(req);
    const token = createSignedSessionToken(
      state.sessionSecret,
      state.authFingerprint,
      Date.now() + SESSION_TTL_MS
    );
    setSessionCookie(res, req, config, token, SESSION_TTL_SEC);

    res.json({ authenticated: true });
  });

  router.post('/logout', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    setSessionCookie(res, req, config, '', 0);
    res.json({ authenticated: false });
  });

  return router;
}
