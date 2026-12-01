import crypto from 'node:crypto';
import { get, put } from '@vercel/blob';
import { createBlankPortfolioBundle } from '../../shared/defaults.js';
import { COLLECTION_KEYS, type PortfolioBundle } from '../../shared/types.js';
import { SAFE_UPLOAD_FILENAME_REGEX, type ValidatedUpload } from '../uploads/validator.js';
import { AsyncMutex } from './mutex.js';
import { RevisionConflictError, type MutateResult, type StorageAdapter } from './types.js';

export function isBlobNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const { name, constructor, message } = err as {
    name?: string;
    constructor?: { name?: string };
    message?: string;
  };
  return (
    name === 'BlobNotFoundError' ||
    constructor?.name === 'BlobNotFoundError' ||
    (typeof message === 'string' && message.includes('The requested blob does not exist'))
  );
}

export function isBlobPreconditionFailedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const { name, constructor, message } = err as {
    name?: string;
    constructor?: { name?: string };
    message?: string;
  };
  return (
    name === 'BlobPreconditionFailedError' ||
    constructor?.name === 'BlobPreconditionFailedError' ||
    (typeof message === 'string' && message.includes('Precondition failed: ETag mismatch'))
  );
}

export function isPrivateAccessFallbackError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const { name, constructor, message } = err as {
    name?: string;
    constructor?: { name?: string };
    message?: string;
  };
  if (name === 'BlobAccessError' || constructor?.name === 'BlobAccessError') return true;
  if (typeof message === 'string') {
    if (message.includes('Access denied')) return true;
    if (/Failed to fetch blob:\s*(400|403)\b/i.test(message)) return true;
  }
  return false;
}

function normalizeLoadedBundle(raw: Partial<PortfolioBundle> | null | undefined): PortfolioBundle {
  const blank = createBlankPortfolioBundle();
  if (!raw || typeof raw !== 'object') return blank;
  const items = { ...blank.items };
  if (raw.items && typeof raw.items === 'object') {
    for (const key of COLLECTION_KEYS) {
      if (Array.isArray(raw.items[key])) {
        items[key] = raw.items[key];
      }
    }
  }
  return {
    revision: typeof raw.revision === 'number' && raw.revision >= 1 ? raw.revision : 1,
    site: {
      author: { ...blank.site.author, ...(raw.site?.author || {}) },
      seo: { ...blank.site.seo, ...(raw.site?.seo || {}) },
    },
    categories: {
      sections: Array.isArray(raw.categories?.sections)
        ? raw.categories!.sections
        : blank.categories.sections,
      itemOrders: raw.categories?.itemOrders || {},
    },
    about: {
      frontmatter: raw.about?.frontmatter || {},
      body: typeof raw.about?.body === 'string' ? raw.about.body : '',
    },
    items,
  };
}

export interface VercelBlobStorageOptions {
  token?: string | null;
  storeId?: string | null;
  defaultBundleFactory?: () => PortfolioBundle;
}

/**
 * Vercel Blob Storage Adapter.
 * Supports both BLOB_READ_WRITE_TOKEN and Vercel OIDC BLOB_STORE_ID.
 * Uses an HMAC-derived unguessable bundle pathname (and private access when supported by store)
 * so hidden portfolio sections are never exposed at a predictable public URL (fixes S5).
 */
function normalizeBlobEtag(rawEtag: string | undefined | null): string | undefined {
  if (typeof rawEtag !== 'string') return undefined;
  const trimmed = rawEtag.trim();
  if (!trimmed) return undefined;
  // CDN / gzip compression can downgrade strong ETags to weak W/"..." ETags,
  // which Vercel Blob's x-if-match header rejects with 412 Precondition Failed.
  return trimmed.replace(/^W\//i, '').trim() || undefined;
}

export class VercelBlobStorageAdapter implements StorageAdapter {
  readonly mode = 'blob' as const;
  private readonly token: string | null;
  private readonly storeId: string | null;
  private readonly bundlePathname: string;
  private readonly defaultBundleFactory: () => PortfolioBundle;
  private readonly mutex = new AsyncMutex();
  private preferredAccess: 'private' | 'public' = 'private';

  constructor(
    tokenOrOptions: string | VercelBlobStorageOptions,
    defaultBundleFactory: () => PortfolioBundle = createBlankPortfolioBundle
  ) {
    const options: VercelBlobStorageOptions =
      typeof tokenOrOptions === 'string'
        ? { token: tokenOrOptions, defaultBundleFactory }
        : tokenOrOptions;

    this.token = options.token?.trim() || null;
    this.storeId = options.storeId?.trim() || null;
    this.defaultBundleFactory = options.defaultBundleFactory ?? defaultBundleFactory;

    const keyTag = crypto
      .createHmac('sha256', this.token || this.storeId || '')
      .update('portfolio-react-bundle-v1')
      .digest('hex')
      .slice(0, 32);
    this.bundlePathname = `internal/bundle-${keyTag}.json`;
  }

  isConfigured(): boolean {
    return Boolean(this.token || this.storeId);
  }

  private getBlobAuthOptions(): { token: string } | { storeId: string } {
    return this.token ? { token: this.token } : { storeId: this.storeId! };
  }

  private async getBlobTextWithEtag(
    access: 'private' | 'public'
  ): Promise<{ text: string; etag?: string } | null> {
    const result = await get(this.bundlePathname, {
      access,
      ...this.getBlobAuthOptions(),
      useCache: false,
      headers: {
        'Accept-Encoding': 'identity',
        'Cache-Control': 'no-cache',
      },
    });
    if (!result || result.statusCode !== 200 || !result.stream) {
      return null;
    }
    const text = await new Response(result.stream).text();
    return { text, etag: normalizeBlobEtag(result.blob?.etag) };
  }

  private async readBundleWithEtag(): Promise<{
    bundle: PortfolioBundle;
    etag?: string;
    found: boolean;
  }> {
    try {
      const loaded = await this.getBlobTextWithEtag(this.preferredAccess);
      if (!loaded || !loaded.text.trim()) {
        return { bundle: this.defaultBundleFactory(), etag: loaded?.etag, found: false };
      }
      return {
        bundle: normalizeLoadedBundle(JSON.parse(loaded.text) as Partial<PortfolioBundle>),
        etag: loaded.etag,
        found: true,
      };
    } catch (err: any) {
      if (isBlobNotFoundError(err)) {
        return { bundle: this.defaultBundleFactory(), found: false };
      }
      // If connected Blob store is public-only, switch cleanly to public with unguessable pathname
      if (this.preferredAccess === 'private' && isPrivateAccessFallbackError(err)) {
        try {
          const loaded = await this.getBlobTextWithEtag('public');
          this.preferredAccess = 'public';
          if (!loaded || !loaded.text.trim()) {
            return { bundle: this.defaultBundleFactory(), etag: loaded?.etag, found: false };
          }
          return {
            bundle: normalizeLoadedBundle(JSON.parse(loaded.text) as Partial<PortfolioBundle>),
            etag: loaded.etag,
            found: true,
          };
        } catch (fallbackErr: any) {
          if (isBlobNotFoundError(fallbackErr)) {
            this.preferredAccess = 'public';
            return { bundle: this.defaultBundleFactory(), found: false };
          }
          throw fallbackErr;
        }
      }
      throw err;
    }
  }

  async readBundle(): Promise<PortfolioBundle> {
    const { bundle } = await this.readBundleWithEtag();
    return bundle;
  }

  private async writeBundle(bundle: PortfolioBundle, ifMatch?: string): Promise<void> {
    const serialized = JSON.stringify(bundle, null, 2) + '\n';
    const baseOptions = {
      ...this.getBlobAuthOptions(),
      allowOverwrite: true,
      addRandomSuffix: false,
      contentType: 'application/json',
      cacheControlMaxAge: 0,
      ...(ifMatch ? { ifMatch } : {}),
    };

    try {
      await put(this.bundlePathname, serialized, {
        ...baseOptions,
        access: this.preferredAccess,
      });
    } catch (err: any) {
      if (isBlobPreconditionFailedError(err)) {
        throw new RevisionConflictError(bundle.revision - 1, bundle.revision);
      }
      if (this.preferredAccess === 'private' && isPrivateAccessFallbackError(err)) {
        this.preferredAccess = 'public';
        try {
          await put(this.bundlePathname, serialized, {
            ...baseOptions,
            access: 'public',
          });
          return;
        } catch (retryErr: any) {
          if (isBlobPreconditionFailedError(retryErr)) {
            throw new RevisionConflictError(bundle.revision - 1, bundle.revision);
          }
          throw retryErr;
        }
      }
      throw err;
    }
  }

  async mutateBundle<T = void>(
    mutator: (current: PortfolioBundle) => Promise<T> | T,
    expectedRevision?: number
  ): Promise<MutateResult<T>> {
    return this.mutex.runExclusive(async () => {
      const { bundle: current, etag } = await this.readBundleWithEtag();
      if (
        expectedRevision !== undefined &&
        Number.isFinite(expectedRevision) &&
        current.revision !== expectedRevision
      ) {
        throw new RevisionConflictError(expectedRevision, current.revision);
      }

      const workingCopy: PortfolioBundle = JSON.parse(JSON.stringify(current));
      const result = await mutator(workingCopy);
      workingCopy.revision = (current.revision || 1) + 1;

      try {
        await this.writeBundle(workingCopy, etag);
      } catch (err) {
        if (err instanceof RevisionConflictError) {
          // Verify whether another writer actually incremented the revision, or whether
          // Vercel Blob's HTTP ETag differed (e.g., CDN/weak ETag on public Blob stores).
          const latest = await this.readBundleWithEtag();
          if (!latest.found) {
            throw err;
          }
          if (latest.bundle.revision !== current.revision) {
            throw new RevisionConflictError(
              expectedRevision ?? current.revision,
              latest.bundle.revision
            );
          }
          await this.writeBundle(workingCopy);
        } else {
          throw err;
        }
      }
      return { bundle: workingCopy, result };
    });
  }

  async saveUpload(upload: ValidatedUpload): Promise<string> {
    if (!SAFE_UPLOAD_FILENAME_REGEX.test(upload.filename)) {
      throw new Error('Invalid generated upload filename.');
    }

    const pathname = `uploads/${upload.filename}`;
    const authOptions = this.getBlobAuthOptions();
    try {
      const blob = await put(pathname, upload.buffer, {
        access: this.preferredAccess,
        ...authOptions,
        allowOverwrite: false,
        addRandomSuffix: false,
        contentType: upload.mimeType,
      });
      // Private Blob objects are streamed through /uploads/:filename with nosniff + sandbox CSP
      return this.preferredAccess === 'private' ? `/uploads/${upload.filename}` : blob.url;
    } catch (err: any) {
      if (this.preferredAccess === 'private' && isPrivateAccessFallbackError(err)) {
        this.preferredAccess = 'public';
        const blob = await put(pathname, upload.buffer, {
          access: 'public',
          ...authOptions,
          allowOverwrite: false,
          addRandomSuffix: false,
          contentType: upload.mimeType,
        });
        return blob.url;
      }
      throw err;
    }
  }

  async readUpload(filename: string): Promise<Buffer | null> {
    if (!SAFE_UPLOAD_FILENAME_REGEX.test(filename)) return null;
    const pathname = `uploads/${filename}`;
    const authOptions = this.getBlobAuthOptions();
    const readWithAccess = async (access: 'private' | 'public'): Promise<Buffer | null> => {
      const result = await get(pathname, { access, ...authOptions });
      if (!result || result.statusCode !== 200 || !result.stream) return null;
      return Buffer.from(await new Response(result.stream).arrayBuffer());
    };

    try {
      return await readWithAccess(this.preferredAccess);
    } catch (err: any) {
      if (isBlobNotFoundError(err)) return null;
      if (this.preferredAccess === 'private' && isPrivateAccessFallbackError(err)) {
        try {
          const data = await readWithAccess('public');
          this.preferredAccess = 'public';
          return data;
        } catch (fallbackErr: any) {
          if (isBlobNotFoundError(fallbackErr)) {
            this.preferredAccess = 'public';
            return null;
          }
          throw fallbackErr;
        }
      }
      throw err;
    }
  }
}
