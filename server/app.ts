import fs from 'node:fs';
import path from 'node:path';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { AuthStore } from './auth/auth-store.js';
import { LoginRateLimiter } from './auth/rate-limit.js';
import { resolveServerConfig, type ServerConfig } from './env.js';
import { createAdminRouter } from './routes/admin.js';
import { createAuthRouter } from './routes/auth.js';
import { createPublicRouter } from './routes/public.js';
import { createStorageAdapter } from './storage/index.js';
import { mimeTypeForUploadFilename } from './uploads/validator.js';

export interface CreateAppOptions {
  config?: Partial<ServerConfig>;
  serveStatic?: boolean;
  staticDir?: string;
}

function getExpectedHost(req: Request, trustProxy: boolean): string | null {
  if (trustProxy) {
    const xfHost = req.headers['x-forwarded-host'];
    if (typeof xfHost === 'string' && xfHost.trim()) {
      const hops = xfHost
        .split(',')
        .map((h) => h.trim())
        .filter(Boolean);
      if (hops.length > 0) {
        return hops[hops.length - 1].toLowerCase();
      }
    }
  }
  const host = req.headers.host;
  return typeof host === 'string' && host.trim() ? host.trim().toLowerCase() : null;
}

export function createApp(options: CreateAppOptions = {}): {
  app: Express;
  config: ServerConfig;
} {
  const config = resolveServerConfig(options.config);
  const app = express();

  app.disable('x-powered-by');
  if (config.trustProxy) {
    app.set('trust proxy', 1);
  }

  // Baseline security headers for every response (fixes S1 & S6)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

    // Enforce strict CSP on non-upload routes (uploads set their own sandbox CSP)
    if (!req.path.startsWith('/uploads/')) {
      res.setHeader(
        'Content-Security-Policy',
        [
          "default-src 'self'",
          "script-src 'self'",
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' https: blob: data:",
          "font-src 'self'",
          "connect-src 'self'",
          "object-src 'none'",
          "base-uri 'self'",
          "frame-ancestors 'none'",
        ].join('; ')
      );
    }
    next();
  });

  // Allow up to 10 MB JSON bodies to accommodate 5 MB base64-encoded raster images + thumb
  app.use(express.json({ limit: '10mb' }));

  // CSRF & request-intent protection on all state-changing API requests (fixes S5)
  app.use('/api', (req, res, next) => {
    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      next();
      return;
    }

    if (req.headers['x-dashboard-request'] !== '1') {
      res.status(403).json({ error: 'Missing required dashboard request header.' });
      return;
    }

    const originHeader = req.headers.origin;
    if (typeof originHeader === 'string' && originHeader.trim()) {
      try {
        const parsedOrigin = new URL(originHeader);
        const expectedHost = getExpectedHost(req, config.trustProxy);
        if (expectedHost && parsedOrigin.host.toLowerCase() !== expectedHost) {
          // In local dev, allow Vite dev server proxy origin (localhost / 127.0.0.1)
          const isDevLocalhost =
            config.nodeEnv !== 'production' &&
            (parsedOrigin.hostname === 'localhost' || parsedOrigin.hostname === '127.0.0.1');
          if (!isDevLocalhost) {
            res.status(403).json({ error: 'Cross-origin request rejected.' });
            return;
          }
        }
      } catch {
        res.status(403).json({ error: 'Invalid Origin header.' });
        return;
      }
    }

    next();
  });

  const authStore = new AuthStore(config);
  const storage = createStorageAdapter(config);
  const rateLimiter = new LoginRateLimiter({ trustProxy: config.trustProxy });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use('/api/auth', createAuthRouter({ config, authStore, rateLimiter, storage }));
  app.use('/api/public', createPublicRouter(storage));
  app.use('/api/admin', createAdminRouter({ authStore, storage }));

  // Safely serve uploaded raster images with sandbox CSP & nosniff (fixes S6)
  app.get('/uploads/:filename', async (req, res, next) => {
    try {
      const filename = String(req.params.filename || '');
      const mimeType = mimeTypeForUploadFilename(filename);
      if (!mimeType || !storage.readUpload) {
        res.status(404).end();
        return;
      }

      const data = await storage.readUpload(filename);
      if (!data) {
        res.status(404).end();
        return;
      }

      res.setHeader('Content-Type', mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.send(data);
    } catch (err) {
      next(err);
    }
  });

  // Unknown /api/* routes return JSON 404 (fixes B4 non-JSON surprises)
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Optional static SPA serving for standalone production (npm start / VPS / Docker)
  if (options.serveStatic) {
    const distDir = options.staticDir || path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir, { index: false }));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  // Centralized JSON error handler
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (err?.type === 'entity.too.large') {
      res.status(413).json({ error: 'Request payload is too large.' });
      return;
    }
    if (err?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    if (config.nodeEnv !== 'test') {
      console.error('[server-error]', err);
    }
    res.status(500).json({ error: 'Internal server error.' });
  });

  return { app, config };
}
