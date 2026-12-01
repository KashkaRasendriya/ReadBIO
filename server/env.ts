import path from 'node:path';

export interface ServerConfig {
  dataDir: string;
  trustProxy: boolean;
  allowRemoteSetup: boolean;
  isVercel: boolean;
  envPin: string | null;
  envSessionSecret: string | null;
  blobToken: string | null;
  blobStoreId: string | null;
  nodeEnv: string;
}

function detectPrefixedBlobToken(): string | null {
  for (const [key, value] of Object.entries(process.env)) {
    if (key.endsWith('_READ_WRITE_TOKEN') && typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed.startsWith('vercel_blob_rw_')) {
        return trimmed;
      }
    }
  }
  return null;
}

export function resolveServerConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
  const envPin =
    overrides.envPin !== undefined
      ? overrides.envPin
      : process.env.STUDIOPIN?.trim() || process.env.STUDIO_PIN?.trim() || null;

  const envSessionSecret =
    overrides.envSessionSecret !== undefined
      ? overrides.envSessionSecret
      : process.env.SESSION_SECRET?.trim() || process.env.STUDIO_SESSION_SECRET?.trim() || null;

  const blobToken =
    overrides.blobToken !== undefined
      ? overrides.blobToken
      : process.env.BLOB_READ_WRITE_TOKEN?.trim() || detectPrefixedBlobToken() || null;

  const blobStoreId =
    overrides.blobStoreId !== undefined
      ? overrides.blobStoreId
      : process.env.BLOB_STORE_ID?.trim() || null;

  const isVercel =
    overrides.isVercel !== undefined ? overrides.isVercel : process.env.VERCEL === '1';

  const trustProxy =
    overrides.trustProxy !== undefined
      ? overrides.trustProxy
      : process.env.TRUST_PROXY !== undefined
        ? process.env.TRUST_PROXY === 'true'
        : isVercel;

  return {
    dataDir: overrides.dataDir || process.env.DATA_DIR?.trim() || path.resolve(process.cwd(), 'data'),
    trustProxy,
    allowRemoteSetup:
      overrides.allowRemoteSetup !== undefined
        ? overrides.allowRemoteSetup
        : process.env.ALLOW_REMOTE_SETUP === 'true',
    isVercel,
    envPin,
    envSessionSecret,
    blobToken,
    blobStoreId,
    nodeEnv: overrides.nodeEnv || process.env.NODE_ENV || 'development',
  };
}

export function isLoopbackIp(rawAddress: string | undefined | null): boolean {
  if (!rawAddress) return false;
  const addr = rawAddress.trim().toLowerCase();
  return (
    addr === '127.0.0.1' ||
    addr === '::1' ||
    addr === '::ffff:127.0.0.1' ||
    addr === 'localhost'
  );
}
