import { createBlankPortfolioBundle } from '../../shared/defaults.js';
import type { PortfolioBundle } from '../../shared/types.js';
import type { ServerConfig } from '../env.js';
import type { ValidatedUpload } from '../uploads/validator.js';
import { LocalDiskStorageAdapter } from './local-disk.js';
import type { MutateResult, StorageAdapter } from './types.js';
import { VercelBlobStorageAdapter } from './vercel-blob.js';

class ReadOnlyUnconfiguredStorageAdapter implements StorageAdapter {
  readonly mode = 'unconfigured' as const;
  private readonly defaultBundleFactory: () => PortfolioBundle;

  constructor(defaultBundleFactory: () => PortfolioBundle = createBlankPortfolioBundle) {
    this.defaultBundleFactory = defaultBundleFactory;
  }

  isConfigured(): boolean {
    return false;
  }

  async readBundle(): Promise<PortfolioBundle> {
    return this.defaultBundleFactory();
  }

  async mutateBundle<T = void>(): Promise<MutateResult<T>> {
    throw new Error(
      'Persistent storage is not configured. Connect a Vercel Blob Store in Vercel Project Settings -> Storage and redeploy.'
    );
  }

  async saveUpload(_upload: ValidatedUpload): Promise<string> {
    throw new Error(
      'Persistent storage is not configured. Connect a Vercel Blob Store in Vercel Project Settings -> Storage and redeploy.'
    );
  }
}

export function createStorageAdapter(config: ServerConfig): StorageAdapter {
  const defaultBundleFactory = createBlankPortfolioBundle;

  if (config.blobToken || config.blobStoreId) {
    return new VercelBlobStorageAdapter({
      token: config.blobToken,
      storeId: config.blobStoreId,
      defaultBundleFactory,
    });
  }
  if (config.isVercel) {
    return new ReadOnlyUnconfiguredStorageAdapter(defaultBundleFactory);
  }
  return new LocalDiskStorageAdapter(config.dataDir, defaultBundleFactory);
}
