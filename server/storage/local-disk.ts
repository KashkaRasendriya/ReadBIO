import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createBlankPortfolioBundle } from '../../shared/defaults.js';
import { COLLECTION_KEYS, type PortfolioBundle } from '../../shared/types.js';
import { SAFE_UPLOAD_FILENAME_REGEX, type ValidatedUpload } from '../uploads/validator.js';
import { AsyncMutex } from './mutex.js';
import { RevisionConflictError, type MutateResult, type StorageAdapter } from './types.js';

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

/**
 * Atomic file replacement using temp file + rename (handles transient Windows EPERM/EBUSY retries).
 */
async function atomicWriteJson(targetPath: string, data: unknown): Promise<void> {
  const dir = path.dirname(targetPath);
  await fs.mkdir(dir, { recursive: true });
  const tempPath = path.join(dir, `.${path.basename(targetPath)}.${crypto.randomUUID()}.tmp`);
  const content = JSON.stringify(data, null, 2) + '\n';

  await fs.writeFile(tempPath, content, { encoding: 'utf8', mode: 0o600 });

  let lastErr: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      await fs.rename(tempPath, targetPath);
      return;
    } catch (err: any) {
      lastErr = err;
      if (err?.code === 'EPERM' || err?.code === 'EBUSY' || err?.code === 'EACCES') {
        await new Promise((r) => setTimeout(r, 25 * (attempt + 1)));
        continue;
      }
      await fs.unlink(tempPath).catch(() => {});
      throw err;
    }
  }
  await fs.unlink(tempPath).catch(() => {});
  throw lastErr;
}

export class LocalDiskStorageAdapter implements StorageAdapter {
  readonly mode = 'local' as const;
  private readonly bundlePath: string;
  private readonly uploadsDir: string;
  private readonly defaultBundleFactory: () => PortfolioBundle;
  private readonly mutex = new AsyncMutex();

  constructor(
    dataDir: string,
    defaultBundleFactory: () => PortfolioBundle = createBlankPortfolioBundle
  ) {
    this.bundlePath = path.join(dataDir, 'portfolio.json');
    this.uploadsDir = path.join(dataDir, 'uploads');
    this.defaultBundleFactory = defaultBundleFactory;
  }

  isConfigured(): boolean {
    return true;
  }

  async readBundle(): Promise<PortfolioBundle> {
    try {
      const raw = await fs.readFile(this.bundlePath, 'utf8');
      if (!raw.trim()) return this.defaultBundleFactory();
      return normalizeLoadedBundle(JSON.parse(raw) as Partial<PortfolioBundle>);
    } catch (err: any) {
      if (err?.code === 'ENOENT') {
        return this.defaultBundleFactory();
      }
      throw err;
    }
  }

  async mutateBundle<T = void>(
    mutator: (current: PortfolioBundle) => Promise<T> | T,
    expectedRevision?: number
  ): Promise<MutateResult<T>> {
    return this.mutex.runExclusive(async () => {
      const current = await this.readBundle();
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

      await atomicWriteJson(this.bundlePath, workingCopy);
      return { bundle: workingCopy, result };
    });
  }

  async saveUpload(upload: ValidatedUpload): Promise<string> {
    if (!SAFE_UPLOAD_FILENAME_REGEX.test(upload.filename)) {
      throw new Error('Invalid generated upload filename.');
    }
    await fs.mkdir(this.uploadsDir, { recursive: true });
    const targetPath = path.join(this.uploadsDir, upload.filename);
    await fs.writeFile(targetPath, upload.buffer, { flag: 'wx', mode: 0o644 });
    return `/uploads/${upload.filename}`;
  }

  async readUpload(filename: string): Promise<Buffer | null> {
    if (!SAFE_UPLOAD_FILENAME_REGEX.test(filename)) return null;
    const targetPath = path.join(this.uploadsDir, filename);
    const resolvedDir = path.resolve(this.uploadsDir);
    const resolvedTarget = path.resolve(targetPath);
    if (!resolvedTarget.startsWith(resolvedDir + path.sep)) return null;

    try {
      return await fs.readFile(resolvedTarget);
    } catch (err: any) {
      if (err?.code === 'ENOENT') return null;
      throw err;
    }
  }
}
