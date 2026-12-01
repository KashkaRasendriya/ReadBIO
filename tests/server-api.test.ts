import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app';
import { LoginRateLimiter } from '../server/auth/rate-limit';
import { resolveServerConfig } from '../server/env';
import { FIELD_LIMITS } from '../shared/field-limits';

const VALID_PNG_BASE64 =
  'data:image/png;base64,' +
  Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  ]).toString('base64');

async function startTestServer(configOverrides: Record<string, any> = {}) {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'portfolio-react-test-'));
  const { app } = createApp({
    config: {
      dataDir,
      envPin: null,
      envSessionSecret: null,
      blobToken: null,
      blobStoreId: null,
      isVercel: false,
      trustProxy: false,
      allowRemoteSetup: false,
      nodeEnv: 'test',
      ...configOverrides,
    },
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind ephemeral port.');
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    baseUrl,
    dataDir,
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await fs.rm(dataDir, { recursive: true, force: true });
    },
  };
}

function extractCookie(res: Response): string {
  const setCookie = res.headers.get('set-cookie') || '';
  return setCookie.split(';')[0] || '';
}

describe('Express API Integration: Onboarding, Security (S1-S6), and Concurrency (B7/B8)', () => {
  let ctx: Awaited<ReturnType<typeof startTestServer>> | null = null;

  beforeEach(async () => {
    ctx = await startTestServer();
  });

  afterEach(async () => {
    if (ctx) {
      await ctx.close();
      ctx = null;
    }
  });

  it('auto-detects missing STUDIOPIN, enforces strong PIN onboarding, writes salted scrypt hash (no plaintext), and locks write-once', async () => {
    const { baseUrl, dataDir } = ctx!;

    // 1. Fresh state reports pinConfigured: false
    const statusRes = await fetch(`${baseUrl}/api/auth/status`);
    expect(statusRes.status).toBe(200);
    const status = (await statusRes.json()) as any;
    expect(status.pinConfigured).toBe(false);
    expect(status.canInteractiveSetup).toBe(true);
    expect(status.authenticated).toBe(false);

    // 2. Weak PIN rejected
    const weakRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Dashboard-Request': '1' },
      body: JSON.stringify({ pin: '1234', confirmPin: '1234' }),
    });
    expect(weakRes.status).toBe(400);

    // 3. Strong PIN succeeds & sets HttpOnly cookie
    const strongPin = 'OnboardingPass2026!';
    const setupRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Dashboard-Request': '1' },
      body: JSON.stringify({ pin: strongPin, confirmPin: strongPin }),
    });
    expect(setupRes.status).toBe(201);
    const setCookie = setupRes.headers.get('set-cookie') || '';
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');

    // 4. Verify data/auth.json exists and NEVER contains plaintext PIN
    const authFileRaw = await fs.readFile(path.join(dataDir, 'auth.json'), 'utf8');
    expect(authFileRaw).not.toContain(strongPin);
    const authJson = JSON.parse(authFileRaw);
    expect(authJson.pinHash.algorithm).toBe('scrypt-v1');
    expect(authJson.sessionSecret).toHaveLength(64);

    // 5. Second onboarding attempt returns 409 Conflict
    const secondRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Dashboard-Request': '1' },
      body: JSON.stringify({ pin: 'AnotherPass2026!', confirmPin: 'AnotherPass2026!' }),
    });
    expect(secondRes.status).toBe(409);

    // 6. Status now reports configured & authenticated with cookie
    const authedStatusRes = await fetch(`${baseUrl}/api/auth/status`, {
      headers: { Cookie: extractCookie(setupRes) },
    });
    const authedStatus = (await authedStatusRes.json()) as any;
    expect(authedStatus.pinConfigured).toBe(true);
    expect(authedStatus.pinSource).toBe('file');
    expect(authedStatus.authenticated).toBe(true);
  });

  it('enforces CSRF header, Origin validation, and non-spoofable socket rate limiting (S5)', async () => {
    const { baseUrl } = ctx!;
    const pin = 'GuardSecret2026!';

    // Missing CSRF header rejected
    const noHeader = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin, confirmPin: pin }),
    });
    expect(noHeader.status).toBe(403);

    // Setup PIN properly
    await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Dashboard-Request': '1' },
      body: JSON.stringify({ pin, confirmPin: pin }),
    });

    // Cross-origin request rejected in production-like check
    const crossOrigin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Dashboard-Request': '1',
        Origin: 'https://attacker.evil.example',
      },
      body: JSON.stringify({ pin }),
    });
    expect(crossOrigin.status).toBe(403);

    // 5 wrong passwords lock out client even when rotating spoofed X-Forwarded-For headers
    for (let i = 0; i < 5; i++) {
      const failRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Dashboard-Request': '1',
          'X-Forwarded-For': `203.0.113.${i + 10}`,
        },
        body: JSON.stringify({ pin: 'WrongPassword99' }),
      });
      expect(failRes.status).toBe(401);
    }

    const lockedRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Dashboard-Request': '1',
        'X-Forwarded-For': '198.51.100.77',
      },
      body: JSON.stringify({ pin }),
    });
    expect(lockedRes.status).toBe(429);
  });

  it('isolates hidden sections from public API (S5), rejects XSS URLs (S3), blocks IDOR deletes (S4), supports atomic duplicate (B7), and prevents lost concurrent updates (B8)', async () => {
    const { baseUrl } = ctx!;
    const pin = 'AdminSecure2026!';

    const setupRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Dashboard-Request': '1' },
      body: JSON.stringify({ pin, confirmPin: pin }),
    });
    const cookie = extractCookie(setupRes);
    const adminHeaders = {
      'Content-Type': 'application/json',
      'X-Dashboard-Request': '1',
      Cookie: cookie,
    };

    // Public portfolio starts completely blank (clean state)
    const blankRes = await fetch(`${baseUrl}/api/public/portfolio`);
    const blankBundle = (await blankRes.json()) as any;
    expect(blankBundle.items.jobs).toEqual([]);
    expect(blankBundle.items.links).toEqual([]);
    expect(blankBundle.items.posts).toEqual([]);
    expect(blankBundle.about.body).toBe('');

    // S3: Reject javascript: URL in contact links
    const xssLinkRes = await fetch(`${baseUrl}/api/admin/items`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        collection: 'links',
        frontmatter: { label: 'Bad', name: 'Click', url: 'javascript:alert(1)' },
        body: '',
      }),
    });
    expect(xssLinkRes.status).toBe(400);

    // Fetch full admin sections (includes hidden sections such as talks), add hidden custom section, and enable talks
    const initialAdminRes = await fetch(`${baseUrl}/api/admin/bundle`, {
      headers: { Cookie: cookie },
    });
    const initialAdminBundle = (await initialAdminRes.json()) as any;
    expect(initialAdminBundle.categories.sections).toHaveLength(14);

    const catRes = await fetch(`${baseUrl}/api/admin/categories`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({
        categories: {
          sections: [
            ...initialAdminBundle.categories.sections.map((s: any) =>
              s.id === 'talks' ? { ...s, visible: true } : s
            ),
            {
              id: 'secret-notes',
              label: 'Private Notes',
              kind: 'custom',
              visible: false,
              layout: 'list',
            },
          ],
          itemOrders: {},
        },
      }),
    });
    expect(catRes.status).toBe(200);

    await fetch(`${baseUrl}/api/admin/items`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        collection: 'custom',
        category: 'secret-notes',
        frontmatter: { title: 'Hidden Draft Item' },
        body: 'Top secret draft',
      }),
    });

    const talkRes = await fetch(`${baseUrl}/api/admin/items`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        collection: 'talks',
        frontmatter: {
          title: 'Keynote Talk',
          year: 2026,
          event: 'DevConf',
          location: 'Remote',
          links: [{ label: 'Slides', url: 'https://example.com/slides' }],
        },
        body: 'Great talk',
      }),
    });
    expect(talkRes.status).toBe(200);
    const createdTalk = (await talkRes.json()) as any;

    // S5: Public endpoint MUST NOT expose hidden section or its item
    const pubRes = await fetch(`${baseUrl}/api/public/portfolio`);
    const pubData = (await pubRes.json()) as any;
    expect(pubData.categories.sections.some((s: any) => s.id === 'secret-notes')).toBe(false);
    expect(pubData.items.custom).toHaveLength(0);
    expect(pubData.items.talks).toHaveLength(1);

    // Admin bundle DOES include hidden section & item
    const adminBundleRes = await fetch(`${baseUrl}/api/admin/bundle`, {
      headers: { Cookie: cookie },
    });
    const adminBundle = (await adminBundleRes.json()) as any;
    expect(adminBundle.items.custom).toHaveLength(1);

    // B7: Atomic duplicate creates copy and updates itemOrders in one call
    const dupRes = await fetch(`${baseUrl}/api/admin/items/duplicate`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        collection: 'talks',
        id: createdTalk.id,
        tabKey: 'talks',
      }),
    });
    expect(dupRes.status).toBe(201);
    const dupData = (await dupRes.json()) as any;
    expect(dupData.item.frontmatter.title).toBe('Keynote Talk (Copy)');
    expect(dupData.bundle.categories.itemOrders.talks).toEqual([createdTalk.id, dupData.item.id]);

    // S4: Cross-collection IDOR delete attempt fails with 404 and leaves talk intact
    const idorDeleteRes = await fetch(`${baseUrl}/api/admin/items`, {
      method: 'DELETE',
      headers: adminHeaders,
      body: JSON.stringify({
        collection: 'awards', // wrong collection!
        id: createdTalk.id,
      }),
    });
    expect(idorDeleteRes.status).toBe(404);

    // B8: Optimistic revision check rejects stale expectedRevision with 409
    const staleRes = await fetch(`${baseUrl}/api/admin/site`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({
        site: { author: { name: 'Stale Name' } },
        expectedRevision: 1,
      }),
    });
    expect(staleRes.status).toBe(409);

    // B8: 8 concurrent writes all persist without lost updates
    await Promise.all(
      Array.from({ length: 8 }, (_, idx) =>
        fetch(`${baseUrl}/api/admin/items`, {
          method: 'POST',
          headers: adminHeaders,
          body: JSON.stringify({
            collection: 'awards',
            id: `award-${idx}`,
            frontmatter: {
              title: `Award ${idx}`,
              year: 2026,
              event: 'Event',
              location: 'City',
            },
            body: '',
          }),
        }).then((r) => expect(r.status).toBe(200))
      )
    );

    const afterConcurrentRes = await fetch(`${baseUrl}/api/admin/bundle`, {
      headers: { Cookie: cookie },
    });
    const afterConcurrent = (await afterConcurrentRes.json()) as any;
    expect(afterConcurrent.items.awards).toHaveLength(8);

    // S6: Upload rejects SVG, accepts valid PNG, and serves with nosniff + sandbox CSP
    const svgUploadRes = await fetch(`${baseUrl}/api/admin/upload`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        dataBase64:
          'data:image/svg+xml;base64,' +
          Buffer.from('<svg onload="alert(1)"></svg>').toString('base64'),
      }),
    });
    expect(svgUploadRes.status).toBe(400);

    const pngUploadRes = await fetch(`${baseUrl}/api/admin/upload`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ dataBase64: VALID_PNG_BASE64 }),
    });
    expect(pngUploadRes.status).toBe(201);
    const uploaded = (await pngUploadRes.json()) as any;
    expect(uploaded.src).toMatch(/^\/uploads\/[0-9a-f-]+\.png$/);

    const serveRes = await fetch(`${baseUrl}${uploaded.src}`);
    expect(serveRes.status).toBe(200);
    expect(serveRes.headers.get('content-type')).toContain('image/png');
    expect(serveRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(serveRes.headers.get('content-security-policy')).toContain('sandbox');

    // Path traversal blocked
    const travRes = await fetch(`${baseUrl}/uploads/..%2Fauth.json`);
    expect(travRes.status).toBe(404);
  });

  it('gives STUDIOPIN env var top priority over file auth and handles read-only Vercel serverless mode safely', async () => {
    // 1. Env var STUDIOPIN takes top priority
    const envCtx = await startTestServer({ envPin: 'EnvTopPriority2026!' });
    try {
      const statusRes = await fetch(`${envCtx.baseUrl}/api/auth/status`);
      const status = (await statusRes.json()) as any;
      expect(status.pinConfigured).toBe(true);
      expect(status.pinSource).toBe('env');

      // Setup returns 409 because env PIN is already configured
      const setupRes = await fetch(`${envCtx.baseUrl}/api/auth/setup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Dashboard-Request': '1' },
        body: JSON.stringify({ pin: 'AnotherPass2026!', confirmPin: 'AnotherPass2026!' }),
      });
      expect(setupRes.status).toBe(409);

      // Login with env PIN works
      const loginRes = await fetch(`${envCtx.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Dashboard-Request': '1' },
        body: JSON.stringify({ pin: 'EnvTopPriority2026!' }),
      });
      expect(loginRes.status).toBe(200);
    } finally {
      await envCtx.close();
    }

    // 2. Read-only Vercel runtime without env STUDIOPIN or Blob token
    const vercelCtx = await startTestServer({ isVercel: true, envPin: null, blobToken: null });
    try {
      const statusRes = await fetch(`${vercelCtx.baseUrl}/api/auth/status`);
      const status = (await statusRes.json()) as any;
      expect(status.pinConfigured).toBe(false);
      expect(status.canInteractiveSetup).toBe(false);
      expect(status.setupBlockedReason).toBe('readonly_filesystem');
      expect(status.storageConfigured).toBe(false);

      const setupRes = await fetch(`${vercelCtx.baseUrl}/api/auth/setup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Dashboard-Request': '1' },
        body: JSON.stringify({ pin: 'StrongPass2026!', confirmPin: 'StrongPass2026!' }),
      });
      expect(setupRes.status).toBe(503);

      // Unknown API route returns clean JSON 404 (fixes B4)
      const notFoundRes = await fetch(`${vercelCtx.baseUrl}/api/unknown-route`);
      expect(notFoundRes.status).toBe(404);
      const notFoundBody = (await notFoundRes.json()) as any;
      expect(notFoundBody.error).toBeDefined();
    } finally {
      await vercelCtx.close();
    }
  });

  it('prevents TRUST_PROXY=true X-Forwarded-For spoofing on login rate limiter and enforces remote setup guard behind local reverse proxy (S5)', async () => {
    const proxyCtx = await startTestServer({
      trustProxy: true,
      allowRemoteSetup: false,
      envPin: null,
    });
    try {
      // Remote client behind local Nginx/proxy (socket=127.0.0.1, XFF ends with 203.0.113.50) MUST be blocked from onboarding
      const remoteStatusRes = await fetch(`${proxyCtx.baseUrl}/api/auth/status`, {
        headers: { 'X-Forwarded-For': '127.0.0.1, 203.0.113.50' },
      });
      const remoteStatus = (await remoteStatusRes.json()) as any;
      expect(remoteStatus.canInteractiveSetup).toBe(false);
      expect(remoteStatus.setupBlockedReason).toBe('remote_host');

      const remoteSetupRes = await fetch(`${proxyCtx.baseUrl}/api/auth/setup`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Dashboard-Request': '1',
          'X-Forwarded-For': '127.0.0.1, 203.0.113.50',
        },
        body: JSON.stringify({ pin: 'HijackPass2026!', confirmPin: 'HijackPass2026!' }),
      });
      expect(remoteSetupRes.status).toBe(403);

      // Localhost request without remote XFF succeeds
      const localSetupRes = await fetch(`${proxyCtx.baseUrl}/api/auth/setup`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Dashboard-Request': '1',
        },
        body: JSON.stringify({ pin: 'ProxyGuard2026!', confirmPin: 'ProxyGuard2026!' }),
      });
      expect(localSetupRes.status).toBe(201);

      // Attacker rotates leftmost spoofed XFF hop while proxy appends real client IP 198.51.100.42
      for (let i = 0; i < 5; i++) {
        const failRes = await fetch(`${proxyCtx.baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Dashboard-Request': '1',
            'X-Forwarded-For': `10.0.0.${i + 1}, 198.51.100.42`,
          },
          body: JSON.stringify({ pin: 'WrongPass999' }),
        });
        expect(failRes.status).toBe(401);
      }

      // 6th attempt from same real IP with new spoofed leftmost IP MUST be rate-limited (429)
      const blockedRes = await fetch(`${proxyCtx.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Dashboard-Request': '1',
          'X-Forwarded-For': '10.0.0.99, 198.51.100.42',
        },
        body: JSON.stringify({ pin: 'ProxyGuard2026!' }),
      });
      expect(blockedRes.status).toBe(429);
    } finally {
      await proxyCtx.close();
    }

    // ALLOW_REMOTE_SETUP=true explicitly permits remote bootstrap
    const allowRemoteCtx = await startTestServer({
      trustProxy: true,
      allowRemoteSetup: true,
      envPin: null,
    });
    try {
      const setupRes = await fetch(`${allowRemoteCtx.baseUrl}/api/auth/setup`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Dashboard-Request': '1',
          'X-Forwarded-For': '203.0.113.50',
        },
        body: JSON.stringify({ pin: 'RemoteSetup2026!', confirmPin: 'RemoteSetup2026!' }),
      });
      expect(setupRes.status).toBe(201);
    } finally {
      await allowRemoteCtx.close();
    }
  });

  it('prevents slug collision overwrites, enforces custom delete category ownership (S4), ignores client tabKey on duplicate, and prevents orphan uploads', async () => {
    const { baseUrl, dataDir } = ctx!;
    const setupRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Dashboard-Request': '1' },
      body: JSON.stringify({ pin: 'CollisionSafe2026!', confirmPin: 'CollisionSafe2026!' }),
    });
    const cookie = extractCookie(setupRes);
    const adminHeaders = {
      'Content-Type': 'application/json',
      'X-Dashboard-Request': '1',
      Cookie: cookie,
    };

    // Create two jobs with the EXACT SAME title -> must NOT overwrite the first
    const job1Res = await fetch(`${baseUrl}/api/admin/items`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        collection: 'jobs',
        frontmatter: { title: 'Software Engineer', company: 'Company A', location: 'NYC', from: 2024 },
        body: 'First role',
      }),
    });
    expect(job1Res.status).toBe(200);
    const job1 = (await job1Res.json()) as any;

    const job2Res = await fetch(`${baseUrl}/api/admin/items`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        collection: 'jobs',
        frontmatter: { title: 'Software Engineer', company: 'Company B', location: 'SF', from: 2025 },
        body: 'Second role',
      }),
    });
    expect(job2Res.status).toBe(200);
    const job2 = (await job2Res.json()) as any;

    expect(job1.id).toBe('software-engineer');
    expect(job2.id).toBe('software-engineer-2');

    // Editing job2 with title colliding with job1 must keep BOTH jobs intact
    const renameRes = await fetch(`${baseUrl}/api/admin/items`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        collection: 'jobs',
        previousId: job2.id,
        id: 'software-engineer',
        frontmatter: { title: 'Software Engineer', company: 'Company B Updated', location: 'SF', from: 2025 },
        body: 'Updated second role',
      }),
    });
    expect(renameRes.status).toBe(200);
    const bundleAfterEdit = (await (
      await fetch(`${baseUrl}/api/admin/bundle`, { headers: { Cookie: cookie } })
    ).json()) as any;
    expect(bundleAfterEdit.items.jobs).toHaveLength(2);
    expect(bundleAfterEdit.items.jobs.find((j: any) => j.id === 'software-engineer').frontmatter.company).toBe(
      'Company A'
    );

    // Duplicate ignores malicious client tabKey
    const dupRes = await fetch(`${baseUrl}/api/admin/items/duplicate`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        collection: 'jobs',
        id: job1.id,
        tabKey: 'awards', // malicious cross-collection key
      }),
    });
    expect(dupRes.status).toBe(201);
    const dupData = (await dupRes.json()) as any;
    expect(dupData.bundle.categories.itemOrders.awards).toBeUndefined();
    expect(dupData.bundle.categories.itemOrders.jobs).toContain(dupData.item.id);

    // Custom category delete requires matching category (S4)
    await fetch(`${baseUrl}/api/admin/categories`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({
        categories: {
          sections: [
            ...bundleAfterEdit.categories.sections,
            { id: 'certs', label: 'Certs', kind: 'custom', visible: true, layout: 'certification' },
          ],
          itemOrders: bundleAfterEdit.categories.itemOrders,
        },
      }),
    });
    const customCreateRes = await fetch(`${baseUrl}/api/admin/items`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        collection: 'custom',
        category: 'certs',
        frontmatter: { title: 'AWS SAA' },
        body: '',
      }),
    });
    const customItem = (await customCreateRes.json()) as any;

    // Omitting category on custom delete returns 400
    const delNoCat = await fetch(`${baseUrl}/api/admin/items`, {
      method: 'DELETE',
      headers: adminHeaders,
      body: JSON.stringify({ collection: 'custom', id: customItem.id }),
    });
    expect(delNoCat.status).toBe(400);

    // Wrong category returns 404
    const delWrongCat = await fetch(`${baseUrl}/api/admin/items`, {
      method: 'DELETE',
      headers: adminHeaders,
      body: JSON.stringify({ collection: 'custom', id: customItem.id, category: 'other-cat' }),
    });
    expect(delWrongCat.status).toBe(404);

    // Matching category deletes cleanly
    const delRightCat = await fetch(`${baseUrl}/api/admin/items`, {
      method: 'DELETE',
      headers: adminHeaders,
      body: JSON.stringify({ collection: 'custom', id: customItem.id, category: 'certs' }),
    });
    expect(delRightCat.status).toBe(200);

    // Upload with valid main image + malicious SVG thumb MUST reject with 400 and leave ZERO orphan files
    const badThumbUpload = await fetch(`${baseUrl}/api/admin/upload`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        dataBase64: VALID_PNG_BASE64,
        thumbBase64:
          'data:image/svg+xml;base64,' + Buffer.from('<svg onload="alert(1)"></svg>').toString('base64'),
      }),
    });
    expect(badThumbUpload.status).toBe(400);
    const uploadsDirExists = await fs
      .readdir(path.join(dataDir, 'uploads'))
      .catch(() => [] as string[]);
    expect(uploadsDirExists).toHaveLength(0);
  });

  it('enforces shared FIELD_LIMITS caps on site profile, categories, and item mutations', async () => {
    const { baseUrl } = ctx!;
    const setupRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Dashboard-Request': '1' },
      body: JSON.stringify({ pin: 'FieldLimitGuard2026!', confirmPin: 'FieldLimitGuard2026!' }),
    });
    const adminHeaders = {
      'Content-Type': 'application/json',
      'X-Dashboard-Request': '1',
      Cookie: extractCookie(setupRes),
    };

    const oversizedSiteRes = await fetch(`${baseUrl}/api/admin/site`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({
        site: {
          author: {
            name: 'N'.repeat(300),
            headline: 'H'.repeat(300),
            location: 'L'.repeat(300),
            pronouns: 'P'.repeat(100),
          },
          seo: {
            description: 'D'.repeat(400),
          },
        },
        about: { body: 'B'.repeat(FIELD_LIMITS.aboutBody + 500) },
      }),
    });
    expect(oversizedSiteRes.status).toBe(200);
    const siteJson = (await oversizedSiteRes.json()) as any;
    expect(siteJson.bundle.site.author.name).toHaveLength(FIELD_LIMITS.authorName);
    expect(siteJson.bundle.site.author.headline).toHaveLength(FIELD_LIMITS.authorHeadline);
    expect(siteJson.bundle.site.author.location).toHaveLength(FIELD_LIMITS.authorLocation);
    expect(siteJson.bundle.site.author.pronouns).toHaveLength(FIELD_LIMITS.authorPronouns);
    expect(siteJson.bundle.site.seo.description).toHaveLength(FIELD_LIMITS.seoDescription);
    expect(siteJson.bundle.about.body).toHaveLength(FIELD_LIMITS.aboutBody);

    const longJobRes = await fetch(`${baseUrl}/api/admin/items`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        collection: 'jobs',
        frontmatter: {
          title: 'T'.repeat(250),
          company: 'C'.repeat(250),
          location: 'L'.repeat(250),
          from: 2025,
        },
        body: 'M'.repeat(FIELD_LIMITS.itemBody + 400),
      }),
    });
    expect(longJobRes.status).toBe(200);
    const jobJson = (await longJobRes.json()) as any;
    expect(jobJson.item.frontmatter.title).toHaveLength(FIELD_LIMITS.itemTitle);
    expect(jobJson.item.frontmatter.company).toHaveLength(FIELD_LIMITS.itemCompany);
    expect(jobJson.item.frontmatter.location).toHaveLength(FIELD_LIMITS.itemLocation);
    expect(jobJson.item.body).toHaveLength(FIELD_LIMITS.itemBody);
  });

  it('atomically publishes full draft via PUT /api/admin/bundle with flexible optional dates, enforces 409 revision conflicts, and rejects XSS URLs', async () => {
    const { baseUrl } = ctx!;
    const setupRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Dashboard-Request': '1' },
      body: JSON.stringify({ pin: 'BundlePublish2026!', confirmPin: 'BundlePublish2026!' }),
    });
    const cookie = extractCookie(setupRes);
    const adminHeaders = {
      'Content-Type': 'application/json',
      'X-Dashboard-Request': '1',
      Cookie: cookie,
    };

    const initialRes = await fetch(`${baseUrl}/api/admin/bundle`, {
      headers: { Cookie: cookie },
    });
    const initial = (await initialRes.json()) as any;

    // Publish full draft with flexible date formats & optional omitted dates
    const publishRes = await fetch(`${baseUrl}/api/admin/bundle`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({
        site: {
          ...initial.site,
          author: {
            ...initial.site.author,
            name: 'Alex Rivera',
            headline: 'Product Engineer',
          },
        },
        about: { frontmatter: {}, body: 'Building resilient systems.' },
        categories: initial.categories,
        items: {
          ...initial.items,
          jobs: [
            {
              id: 'mentor-role',
              collection: 'jobs',
              frontmatter: {
                title: 'Lead Mentor',
                company: 'Open Labs',
                location: 'Remote',
                from: 'Agu 2024',
                to: 'Des 2025',
              },
              body: 'Mentored students.',
            },
            {
              id: 'undated-role',
              collection: 'jobs',
              frontmatter: {
                title: 'Community Helper',
                company: 'Tech Guild',
                location: 'Jakarta',
              },
              body: '',
            },
          ],
          awards: [
            {
              id: 'best-hack',
              collection: 'awards',
              frontmatter: {
                title: 'Best Hack',
                year: '12 Jan 2025',
                event: 'HackFest',
                location: 'Online',
              },
              body: '',
            },
          ],
        },
        expectedRevision: initial.revision,
      }),
    });
    expect(publishRes.status).toBe(200);
    const published = (await publishRes.json()) as any;
    expect(published.bundle.site.author.name).toBe('Alex Rivera');
    expect(published.bundle.items.jobs[0].frontmatter.from).toBe('Agu 2024');
    expect(published.bundle.items.jobs[0].frontmatter.to).toBe('Des 2025');
    expect(published.bundle.items.jobs[1].frontmatter.from).toBeUndefined();
    expect(published.bundle.items.awards[0].frontmatter.year).toBe('12 Jan 2025');

    // Stale expectedRevision returns 409 Conflict
    const staleRes = await fetch(`${baseUrl}/api/admin/bundle`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({
        site: initial.site,
        expectedRevision: initial.revision,
      }),
    });
    expect(staleRes.status).toBe(409);

    // Malicious javascript: link inside draft items is rejected with 400
    const badRes = await fetch(`${baseUrl}/api/admin/bundle`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({
        items: {
          links: [
            {
              id: 'bad',
              collection: 'links',
              frontmatter: { label: 'XSS', name: 'Click', url: 'javascript:alert(1)' },
              body: '',
            },
          ],
        },
        expectedRevision: published.revision,
      }),
    });
    expect(badRes.status).toBe(400);
  });

  it('H1: fails closed on /api/auth/status and /api/auth/setup when forwarded headers arrive with trustProxy=false', async () => {
    const srv = await startTestServer({ trustProxy: false, allowRemoteSetup: false });
    try {
      const origin = srv.baseUrl;

      const forwardedHeaderCases: Array<Record<string, string>> = [
        { 'X-Forwarded-For': '203.0.113.42' },
        { 'X-Forwarded-Host': 'evil.example.com' },
        { Forwarded: 'for=203.0.113.42' },
      ];

      for (const headerPair of forwardedHeaderCases) {
        const statusRes = await fetch(`${srv.baseUrl}/api/auth/status`, {
          headers: headerPair,
        });
        expect(statusRes.status).toBe(200);
        const status = (await statusRes.json()) as any;
        expect(status.canInteractiveSetup).toBe(false);
        expect(status.setupBlockedReason).toBe('remote_host');

        const setupRes = await fetch(`${srv.baseUrl}/api/auth/setup`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Dashboard-Request': '1',
            Origin: origin,
            ...headerPair,
          },
          body: JSON.stringify({ pin: 'StrongPass123', confirmPin: 'StrongPass123' }),
        });
        expect(setupRes.status).toBe(403);
      }
    } finally {
      await srv.close();
    }
  });

  it('H2: defaults trustProxy to true on Vercel and enforces rate-limiter exponential backoff & max-entry cap', () => {
    const prevTrustProxy = process.env.TRUST_PROXY;
    try {
      delete process.env.TRUST_PROXY;
      expect(resolveServerConfig({ isVercel: true }).trustProxy).toBe(true);
      expect(resolveServerConfig({ isVercel: false }).trustProxy).toBe(false);
      expect(resolveServerConfig({ isVercel: true, trustProxy: false }).trustProxy).toBe(false);
    } finally {
      if (prevTrustProxy !== undefined) process.env.TRUST_PROXY = prevTrustProxy;
    }

    const limiter = new LoginRateLimiter({
      maxAttempts: 2,
      lockoutMs: 1000,
      maxLockoutMs: 10_000,
      ttlMs: 60_000,
      maxEntries: 3,
    });
    const fakeReq = (ip: string) => ({ socket: { remoteAddress: ip }, headers: {} }) as any;

    // First lockout: 1000ms (1s)
    limiter.recordFailure(fakeReq('1.1.1.1'), 1000);
    const firstLock = limiter.recordFailure(fakeReq('1.1.1.1'), 1000);
    expect(firstLock.locked).toBe(true);
    expect(firstLock.retryAfterSec).toBe(1);

    // Second lockout within TTL window: exponential backoff -> 2000ms (2s)
    limiter.recordFailure(fakeReq('1.1.1.1'), 2500);
    const secondLock = limiter.recordFailure(fakeReq('1.1.1.1'), 2500);
    expect(secondLock.locked).toBe(true);
    expect(secondLock.retryAfterSec).toBe(2);

    // Max-entry cap evicts oldest IP when exceeding 3 entries
    limiter.recordFailure(fakeReq('2.2.2.2'), 3000);
    limiter.recordFailure(fakeReq('3.3.3.3'), 3000);
    limiter.recordFailure(fakeReq('4.4.4.4'), 3000);
    expect(limiter.check(fakeReq('1.1.1.1'), 3000).blocked).toBe(false);
  });

  it('L1: rate-limits repeated failed POST /api/auth/setup attempts with 429', async () => {
    const srv = await startTestServer();
    try {
      const headers = {
        'Content-Type': 'application/json',
        'X-Dashboard-Request': '1',
        Origin: srv.baseUrl,
      };

      for (let i = 0; i < 5; i++) {
        const res = await fetch(`${srv.baseUrl}/api/auth/setup`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ pin: 'weak', confirmPin: 'weak' }),
        });
        expect(res.status).toBe(400);
      }

      const blockedRes = await fetch(`${srv.baseUrl}/api/auth/setup`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ pin: 'StrongPass123', confirmPin: 'StrongPass123' }),
      });
      expect(blockedRes.status).toBe(429);
      expect(Number(blockedRes.headers.get('retry-after'))).toBeGreaterThan(0);
    } finally {
      await srv.close();
    }
  });

  it('resolves BLOB_STORE_ID in resolveServerConfig and enables blob storage mode in /api/auth/status', async () => {
    const prevBlobStoreId = process.env.BLOB_STORE_ID;
    const prevBlobToken = process.env.BLOB_READ_WRITE_TOKEN;
    try {
      process.env.BLOB_STORE_ID = '  store_oidc_xyz789  ';
      delete process.env.BLOB_READ_WRITE_TOKEN;
      const resolved = resolveServerConfig();
      expect(resolved.blobStoreId).toBe('store_oidc_xyz789');
      expect(resolved.blobToken).toBeNull();
      expect(resolveServerConfig({ blobStoreId: null }).blobStoreId).toBeNull();

      process.env.READBIO_READ_WRITE_TOKEN = 'vercel_blob_rw_prefixed_12345';
      expect(resolveServerConfig().blobToken).toBe('vercel_blob_rw_prefixed_12345');
    } finally {
      delete process.env.READBIO_READ_WRITE_TOKEN;
      if (prevBlobStoreId !== undefined) process.env.BLOB_STORE_ID = prevBlobStoreId;
      else delete process.env.BLOB_STORE_ID;
      if (prevBlobToken !== undefined) process.env.BLOB_READ_WRITE_TOKEN = prevBlobToken;
      else delete process.env.BLOB_READ_WRITE_TOKEN;
    }

    const oidcSrv = await startTestServer({
      isVercel: true,
      blobToken: null,
      blobStoreId: 'store_oidc_xyz789',
    });
    try {
      const statusRes = await fetch(`${oidcSrv.baseUrl}/api/auth/status`);
      expect(statusRes.status).toBe(200);
      const status = (await statusRes.json()) as any;
      expect(status.storageMode).toBe('blob');
      expect(status.storageConfigured).toBe(true);
      expect(status.canInteractiveSetup).toBe(true);
      expect(status.setupBlockedReason).toBeNull();
    } finally {
      await oidcSrv.close();
    }
  });
});
