import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getMock, putMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  putMock: vi.fn(),
}));

vi.mock('@vercel/blob', () => ({
  get: getMock,
  put: putMock,
}));

import { AuthStore } from '../server/auth/auth-store';
import { resolveServerConfig } from '../server/env';
import { RevisionConflictError } from '../server/storage/types';
import { VercelBlobStorageAdapter } from '../server/storage/vercel-blob';

function makeError(name: string, message = name): Error {
  const err = new Error(message);
  err.name = name;
  return err;
}

function textStream(text: string): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(text));
      controller.close();
    },
  });
}

function bytesStream(buf: Buffer): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(buf));
      controller.close();
    },
  });
}

describe('VercelBlobStorageAdapter', () => {
  beforeEach(() => {
    getMock.mockReset();
    putMock.mockReset();
  });

  it('returns blank bundle on BlobNotFoundError', async () => {
    getMock.mockRejectedValueOnce(makeError('BlobNotFoundError'));
    const adapter = new VercelBlobStorageAdapter('vercel_blob_rw_test_token');
    const bundle = await adapter.readBundle();
    expect(bundle.revision).toBe(1);
    expect(bundle.items.jobs).toEqual([]);
  });

  it('passes etag via ifMatch on mutateBundle and maps BlobPreconditionFailedError to RevisionConflictError (B8)', async () => {
    getMock.mockResolvedValueOnce({
      statusCode: 200,
      stream: textStream(JSON.stringify({ revision: 3 })),
      blob: { etag: 'etag-rev-3' },
    });
    putMock.mockRejectedValueOnce(makeError('BlobPreconditionFailedError'));

    const adapter = new VercelBlobStorageAdapter('vercel_blob_rw_test_token');
    await expect(
      adapter.mutateBundle((b) => {
        b.site.author.name = 'Updated';
      }, 3)
    ).rejects.toBeInstanceOf(RevisionConflictError);

    expect(putMock).toHaveBeenCalledWith(
      expect.stringMatching(/^internal\/bundle-[a-f0-9]{32}\.json$/),
      expect.any(String),
      expect.objectContaining({
        access: 'private',
        ifMatch: 'etag-rev-3',
      })
    );
  });

  it('uploads & reads images through /uploads/:filename on private Blob stores', async () => {
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const filename = '11111111-2222-3333-4444-555555555555.png';
    putMock.mockResolvedValueOnce({
      url: `https://private.blob.vercel-storage.com/uploads/${filename}`,
    });
    getMock.mockResolvedValueOnce({
      statusCode: 200,
      stream: bytesStream(pngBytes),
      blob: { etag: 'e1' },
    });

    const adapter = new VercelBlobStorageAdapter('vercel_blob_rw_test_token');
    const src = await adapter.saveUpload({
      buffer: pngBytes,
      ext: 'png',
      mimeType: 'image/png',
      filename,
    });

    expect(src).toBe(`/uploads/${filename}`);
    expect(putMock).toHaveBeenCalledWith(
      `uploads/${filename}`,
      pngBytes,
      expect.objectContaining({ access: 'private' })
    );

    const readBack = await adapter.readUpload(filename);
    expect(readBack).toEqual(pngBytes);
  });

  it('falls back cleanly to public access on public-only Blob stores for bundle & uploads', async () => {
    const filename = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.webp';
    const bytes = Buffer.from('RIFF\x14\x00\x00\x00WEBPVP8 ');

    // First read fails with BlobAccessError -> falls back to public
    getMock
      .mockRejectedValueOnce(makeError('BlobAccessError'))
      .mockRejectedValueOnce(makeError('BlobNotFoundError'));

    const adapter = new VercelBlobStorageAdapter('vercel_blob_rw_public_token');
    const bundle = await adapter.readBundle();
    expect(bundle.revision).toBe(1);

    // Subsequent upload uses public access directly and returns blob.url
    putMock.mockResolvedValueOnce({
      url: `https://public.blob.vercel-storage.com/uploads/${filename}`,
    });
    const src = await adapter.saveUpload({
      buffer: bytes,
      ext: 'webp',
      mimeType: 'image/webp',
      filename,
    });
    expect(src).toBe(`https://public.blob.vercel-storage.com/uploads/${filename}`);
    expect(putMock).toHaveBeenCalledWith(
      `uploads/${filename}`,
      bytes,
      expect.objectContaining({ access: 'public' })
    );
  });

  it('also falls back to public access if saveUpload is the first call on a public-only store', async () => {
    const filename = 'bbbbbbbb-cccc-dddd-eeee-ffffffffffff.jpg';
    const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);

    putMock
      .mockRejectedValueOnce(makeError('BlobAccessError'))
      .mockResolvedValueOnce({
        url: `https://public.blob.vercel-storage.com/uploads/${filename}`,
      });

    const adapter = new VercelBlobStorageAdapter('vercel_blob_rw_public_token');
    const src = await adapter.saveUpload({
      buffer: bytes,
      ext: 'jpg',
      mimeType: 'image/jpeg',
      filename,
    });

    expect(src).toBe(`https://public.blob.vercel-storage.com/uploads/${filename}`);
    expect(putMock).toHaveBeenCalledTimes(2);
  });

  it('supports OIDC storeId without token via options object', async () => {
    getMock.mockRejectedValueOnce(makeError('BlobNotFoundError'));
    putMock.mockResolvedValueOnce({
      url: 'https://private.blob.vercel-storage.com/internal/bundle.json',
    });

    const adapter = new VercelBlobStorageAdapter({ storeId: 'store_abc123' });
    expect(adapter.isConfigured()).toBe(true);

    const { bundle } = await adapter.mutateBundle((b) => {
      b.site.author.name = 'OIDC User';
    });

    expect(bundle.site.author.name).toBe('OIDC User');
    expect(getMock).toHaveBeenCalledWith(
      expect.stringMatching(/^internal\/bundle-[a-f0-9]{32}\.json$/),
      expect.objectContaining({
        access: 'private',
        storeId: 'store_abc123',
        useCache: false,
      })
    );
    expect(getMock.mock.calls[0][1]).not.toHaveProperty('token');
    expect(putMock).toHaveBeenCalledWith(
      expect.stringMatching(/^internal\/bundle-[a-f0-9]{32}\.json$/),
      expect.any(String),
      expect.objectContaining({
        access: 'private',
        storeId: 'store_abc123',
      })
    );
    expect(putMock.mock.calls[0][2]).not.toHaveProperty('token');
  });
});

describe('AuthStore Vercel Blob SESSION_SECRET persistence', () => {
  beforeEach(() => {
    getMock.mockReset();
    putMock.mockReset();
  });

  it('auto-generates, persists in private Blob, and caches sessionSecret when Blob storeId is configured', async () => {
    getMock.mockRejectedValueOnce(makeError('BlobNotFoundError'));
    putMock.mockResolvedValueOnce({
      url: 'https://private.blob.vercel-storage.com/internal/session-secret.json',
    });

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const config = resolveServerConfig({
        isVercel: true,
        envPin: 'StrongVercelPin2026!',
        envSessionSecret: null,
        blobToken: null,
        blobStoreId: 'store_abc123',
        nodeEnv: 'production',
      });

      const store = new AuthStore(config);
      // Should NOT warn about missing SESSION_SECRET when Blob is configured
      expect(warnSpy).not.toHaveBeenCalled();

      const state1 = await store.resolveState();
      expect(state1.configured).toBe(true);
      expect(state1.source).toBe('env');
      expect(state1.sessionSecret).toHaveLength(64);
      expect(putMock).toHaveBeenCalledWith(
        expect.stringMatching(/^internal\/session-secret-[a-f0-9]{32}\.json$/),
        expect.stringContaining(state1.sessionSecret!),
        expect.objectContaining({
          access: 'private',
          storeId: 'store_abc123',
          allowOverwrite: false,
        })
      );

      // Second call uses in-memory cache without re-hitting Blob
      const state2 = await store.resolveState();
      expect(state2.sessionSecret).toBe(state1.sessionSecret);
      expect(getMock).toHaveBeenCalledTimes(1);
      expect(putMock).toHaveBeenCalledTimes(1);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('falls back to public access on BlobAccessError and re-reads on concurrent creation', async () => {
    const existingSecret = 'b'.repeat(64);

    // 1. Private get fails with BlobAccessError -> public get fails with BlobNotFoundError
    // 2. Put with public fails (concurrent writer won) -> re-read public returns existingSecret
    getMock
      .mockRejectedValueOnce(makeError('BlobAccessError'))
      .mockRejectedValueOnce(makeError('BlobNotFoundError'))
      .mockResolvedValueOnce({
        statusCode: 200,
        stream: textStream(JSON.stringify({ sessionSecret: existingSecret })),
        blob: { etag: 'etag-1' },
      });
    putMock.mockRejectedValueOnce(makeError('BlobPreconditionFailedError'));

    const config = resolveServerConfig({
      isVercel: true,
      envPin: 'StrongVercelPin2026!',
      envSessionSecret: null,
      blobToken: 'vercel_blob_rw_public_token',
      blobStoreId: null,
      nodeEnv: 'test',
    });

    const store = new AuthStore(config);
    const state = await store.resolveState();

    expect(state.sessionSecret).toBe(existingSecret);
    expect(putMock).toHaveBeenCalledWith(
      expect.stringMatching(/^internal\/session-secret-[a-f0-9]{32}\.json$/),
      expect.any(String),
      expect.objectContaining({
        access: 'public',
        token: 'vercel_blob_rw_public_token',
        allowOverwrite: false,
      })
    );
  });

  it('falls back to ephemeralSecret on unexpected Blob failure without crashing', async () => {
    getMock.mockRejectedValue(new Error('Network unavailable'));

    const config = resolveServerConfig({
      isVercel: true,
      envPin: 'StrongVercelPin2026!',
      envSessionSecret: null,
      blobToken: null,
      blobStoreId: 'store_abc123',
      nodeEnv: 'test',
    });

    const store = new AuthStore(config);
    const state1 = await store.resolveState();
    const state2 = await store.resolveState();

    expect(state1.configured).toBe(true);
    expect(state1.sessionSecret).toHaveLength(64);
    expect(state2.sessionSecret).toBe(state1.sessionSecret);
  });

  it('persists onboarding STUDIOPIN in Vercel Blob Storage (write-once) when STUDIOPIN env var is unset', async () => {
    getMock.mockRejectedValueOnce(makeError('BlobNotFoundError'));
    putMock.mockResolvedValueOnce({ url: 'https://blob.example.com/internal/auth.json' });

    const config = resolveServerConfig({
      isVercel: true,
      envPin: null,
      envSessionSecret: null,
      blobToken: 'vercel_blob_rw_onboarding_token',
      blobStoreId: null,
      nodeEnv: 'test',
    });

    const store = new AuthStore(config);
    expect(store.canWriteAuthFile()).toBe(true);

    const initial = await store.resolveState();
    expect(initial.configured).toBe(false);
    expect(initial.source).toBe('none');

    const configured = await store.initializePin('VercelOnboard2026!');
    expect(configured.configured).toBe(true);
    expect(configured.source).toBe('blob');
    expect(configured.verifyPin('VercelOnboard2026!')).toBe(true);
    expect(configured.verifyPin('WrongPin2026!')).toBe(false);

    expect(putMock).toHaveBeenCalledWith(
      expect.stringMatching(/^internal\/auth-[a-f0-9]{32}\.json$/),
      expect.any(String),
      expect.objectContaining({
        access: 'private',
        token: 'vercel_blob_rw_onboarding_token',
        allowOverwrite: false,
      })
    );

    // Second onboarding attempt is rejected (write-once)
    putMock.mockRejectedValueOnce(makeError('BlobPreconditionFailedError'));
    await expect(store.initializePin('AnotherPin2026!')).rejects.toThrow(/already configured/i);
  });

  it('normalizes weak W/ ETags and recovers when BlobPreconditionFailedError is a false-positive ETag mismatch (same revision)', async () => {
    getMock
      .mockResolvedValueOnce({
        statusCode: 200,
        stream: textStream(JSON.stringify({ revision: 2 })),
        blob: { etag: 'W/"weak-etag-rev-2"' },
      })
      .mockResolvedValueOnce({
        statusCode: 200,
        stream: textStream(JSON.stringify({ revision: 2 })),
        blob: { etag: 'W/"weak-etag-rev-2"' },
      });

    putMock
      .mockRejectedValueOnce(makeError('BlobPreconditionFailedError'))
      .mockResolvedValueOnce({ url: 'https://blob.example.com/bundle.json' });

    const adapter = new VercelBlobStorageAdapter('vercel_blob_rw_test_token');
    const res = await adapter.mutateBundle((b) => {
      b.site.author.name = 'Updated After Image Upload';
    }, 2);

    expect(res.bundle.revision).toBe(3);
    expect(putMock).toHaveBeenNthCalledWith(
      1,
      expect.stringMatching(/^internal\/bundle-[a-f0-9]{32}\.json$/),
      expect.any(String),
      expect.objectContaining({
        ifMatch: '"weak-etag-rev-2"',
      })
    );
    expect(putMock).toHaveBeenNthCalledWith(
      2,
      expect.stringMatching(/^internal\/bundle-[a-f0-9]{32}\.json$/),
      expect.any(String),
      expect.objectContaining({
        allowOverwrite: true,
      })
    );
  });

  it('still throws RevisionConflictError with real currentRevision when another writer actually updated the revision', async () => {
    getMock
      .mockResolvedValueOnce({
        statusCode: 200,
        stream: textStream(JSON.stringify({ revision: 2 })),
        blob: { etag: '"etag-2"' },
      })
      .mockResolvedValueOnce({
        statusCode: 200,
        stream: textStream(JSON.stringify({ revision: 4 })),
        blob: { etag: '"etag-4"' },
      });

    putMock.mockRejectedValueOnce(makeError('BlobPreconditionFailedError'));

    const adapter = new VercelBlobStorageAdapter('vercel_blob_rw_test_token');
    await expect(
      adapter.mutateBundle((b) => {
        b.site.author.name = 'Stale Update';
      }, 2)
    ).rejects.toMatchObject({
      name: 'RevisionConflictError',
      expectedRevision: 2,
      currentRevision: 4,
    });
  });
});
