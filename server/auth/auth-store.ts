import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { get, put } from '@vercel/blob';
import { validatePinStrength } from '../../shared/sanitize.js';
import type { ServerConfig } from '../env.js';
import { isBlobNotFoundError, isPrivateAccessFallbackError } from '../storage/vercel-blob.js';
import {
  computeAuthFingerprint,
  generateSessionSecret,
  hashPinScrypt,
  verifyEnvPinConstantTime,
  verifyPinScrypt,
  type ScryptHashRecord,
} from './crypto.js';

export interface PersistedAuthFile {
  version: 1;
  createdAt: string;
  pinHash: ScryptHashRecord;
  sessionSecret: string;
}

export interface ResolvedAuthState {
  configured: boolean;
  source: 'env' | 'file' | 'blob' | 'none';
  sessionSecret: string | null;
  authFingerprint: string | null;
  verifyPin: (candidate: string) => boolean;
}

export class AlreadyConfiguredError extends Error {
  constructor() {
    super('Dashboard password is already configured.');
    this.name = 'AlreadyConfiguredError';
  }
}

export class AuthStore {
  private readonly config: ServerConfig;
  private readonly authFilePath: string;
  private readonly secretFilePath: string;
  private ephemeralSecret: string | null = null;
  private cachedBlobSecret: string | null = null;
  private pendingBlobSecretPromise: Promise<string> | null = null;
  private cachedBlobAuth: PersistedAuthFile | null = null;
  private preferredBlobAccess: 'private' | 'public' = 'private';

  constructor(config: ServerConfig) {
    this.config = config;
    this.authFilePath = path.join(config.dataDir, 'auth.json');
    this.secretFilePath = path.join(config.dataDir, 'session-secret.json');

    if (config.nodeEnv !== 'test') {
      const hasEnvSessionSecret = Boolean(
        config.envSessionSecret && config.envSessionSecret.length >= 32
      );
      const hasBlobStorage = Boolean(config.blobToken?.trim() || config.blobStoreId?.trim());
      if (config.isVercel && config.envPin && !hasEnvSessionSecret && !hasBlobStorage) {
        console.warn(
          '[security] SESSION_SECRET is unset or shorter than 32 characters on Vercel and no Vercel Blob Store is connected. Connect Vercel Blob Storage or set a 64-char random hex SESSION_SECRET in Environment Variables so admin sessions persist across cold starts.'
        );
      }
      if (config.envPin) {
        const check = validatePinStrength(config.envPin);
        if (!check.valid) {
          console.warn(
            `[security] Configured STUDIOPIN does not meet recommended password strength (${check.error || 'weak password'}).`
          );
        }
      }
    }
  }

  private async readAuthFile(): Promise<PersistedAuthFile | null> {
    try {
      const raw = await fs.readFile(this.authFilePath, 'utf8');
      const parsed = JSON.parse(raw) as PersistedAuthFile;
      if (
        parsed &&
        parsed.version === 1 &&
        parsed.pinHash?.salt &&
        parsed.pinHash?.hash &&
        typeof parsed.sessionSecret === 'string' &&
        parsed.sessionSecret.length >= 32
      ) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  }

  private hasBlobStorage(): boolean {
    return Boolean(this.config.blobToken?.trim() || this.config.blobStoreId?.trim());
  }

  private getBlobAuthTarget(): {
    pathname: string;
    authOptions: { token: string } | { storeId: string };
  } | null {
    const token = this.config.blobToken?.trim() || null;
    const storeId = this.config.blobStoreId?.trim() || null;
    if (!token && !storeId) return null;

    const keyTag = crypto
      .createHmac('sha256', token || storeId || '')
      .update('portfolio-react-auth-v1')
      .digest('hex')
      .slice(0, 32);

    return {
      pathname: `internal/auth-${keyTag}.json`,
      authOptions: token ? { token } : { storeId: storeId! },
    };
  }

  private isValidPersistedAuth(parsed: unknown): parsed is PersistedAuthFile {
    const p = parsed as PersistedAuthFile | null | undefined;
    return Boolean(
      p &&
        p.version === 1 &&
        p.pinHash?.salt &&
        p.pinHash?.hash &&
        typeof p.sessionSecret === 'string' &&
        p.sessionSecret.length >= 32
    );
  }

  private async readBlobAuthFile(): Promise<PersistedAuthFile | null> {
    if (this.cachedBlobAuth) return this.cachedBlobAuth;
    const target = this.getBlobAuthTarget();
    if (!target) return null;

    const readWithAccess = async (access: 'private' | 'public'): Promise<PersistedAuthFile | null> => {
      try {
        const result = await get(target.pathname, { access, ...target.authOptions, useCache: false });
        if (!result || result.statusCode !== 200 || !result.stream) return null;
        const raw = await new Response(result.stream).text();
        const parsed = JSON.parse(raw) as unknown;
        return this.isValidPersistedAuth(parsed) ? parsed : null;
      } catch (err: any) {
        if (isBlobNotFoundError(err)) return null;
        throw err;
      }
    };

    try {
      const res = await readWithAccess(this.preferredBlobAccess);
      if (res) this.cachedBlobAuth = res;
      return res;
    } catch (err: any) {
      if (this.preferredBlobAccess === 'private' && isPrivateAccessFallbackError(err)) {
        try {
          const res = await readWithAccess('public');
          this.preferredBlobAccess = 'public';
          if (res) this.cachedBlobAuth = res;
          return res;
        } catch {
          return null;
        }
      }
      return null;
    }
  }

  private async writeBlobAuthFile(record: PersistedAuthFile): Promise<void> {
    const target = this.getBlobAuthTarget();
    if (!target) {
      throw new Error('Vercel Blob Storage is not configured.');
    }
    const payload = JSON.stringify(record, null, 2) + '\n';
    const baseOptions = {
      ...target.authOptions,
      allowOverwrite: false,
      addRandomSuffix: false,
      contentType: 'application/json',
      cacheControlMaxAge: 0,
    };

    const isAlreadyExistsError = (err: any): boolean => {
      const msg = typeof err?.message === 'string' ? err.message.toLowerCase() : '';
      return (
        err?.name === 'BlobPreconditionFailedError' ||
        msg.includes('already exists') ||
        msg.includes('precondition failed')
      );
    };

    try {
      await put(target.pathname, payload, { ...baseOptions, access: this.preferredBlobAccess });
    } catch (err: any) {
      if (this.preferredBlobAccess === 'private' && isPrivateAccessFallbackError(err)) {
        this.preferredBlobAccess = 'public';
        try {
          await put(target.pathname, payload, { ...baseOptions, access: 'public' });
        } catch (retryErr: any) {
          if (isAlreadyExistsError(retryErr)) {
            throw new AlreadyConfiguredError();
          }
          const existing = await this.readBlobAuthFile().catch(() => null);
          if (existing) throw new AlreadyConfiguredError();
          throw retryErr;
        }
      } else if (isAlreadyExistsError(err)) {
        throw new AlreadyConfiguredError();
      } else {
        const existing = await this.readBlobAuthFile().catch(() => null);
        if (existing) throw new AlreadyConfiguredError();
        throw err;
      }
    }

    this.cachedBlobAuth = record;
  }

  private getBlobSecretTarget(): {
    pathname: string;
    authOptions: { token: string } | { storeId: string };
  } | null {
    const token = this.config.blobToken?.trim() || null;
    const storeId = this.config.blobStoreId?.trim() || null;
    if (!token && !storeId) return null;

    const keyTag = crypto
      .createHmac('sha256', token || storeId || '')
      .update('portfolio-react-session-secret-v1')
      .digest('hex')
      .slice(0, 32);

    return {
      pathname: `internal/session-secret-${keyTag}.json`,
      authOptions: token ? { token } : { storeId: storeId! },
    };
  }

  private async readBlobSessionSecret(
    pathname: string,
    authOptions: { token: string } | { storeId: string }
  ): Promise<string | null> {
    const readWithAccess = async (access: 'private' | 'public'): Promise<string | null> => {
      try {
        const result = await get(pathname, { access, ...authOptions, useCache: false });
        if (!result || result.statusCode !== 200 || !result.stream) return null;
        const raw = await new Response(result.stream).text();
        const parsed = JSON.parse(raw) as { sessionSecret?: string };
        if (typeof parsed?.sessionSecret === 'string' && parsed.sessionSecret.length >= 32) {
          return parsed.sessionSecret;
        }
        return null;
      } catch (err: any) {
        if (isBlobNotFoundError(err)) return null;
        throw err;
      }
    };

    try {
      return await readWithAccess(this.preferredBlobAccess);
    } catch (err: any) {
      if (this.preferredBlobAccess === 'private' && isPrivateAccessFallbackError(err)) {
        const res = await readWithAccess('public');
        this.preferredBlobAccess = 'public';
        return res;
      }
      throw err;
    }
  }

  private async writeBlobSessionSecret(
    pathname: string,
    payload: string,
    authOptions: { token: string } | { storeId: string }
  ): Promise<void> {
    const baseOptions = {
      ...authOptions,
      allowOverwrite: false,
      addRandomSuffix: false,
      contentType: 'application/json',
      cacheControlMaxAge: 0,
    };

    try {
      await put(pathname, payload, { ...baseOptions, access: this.preferredBlobAccess });
    } catch (err: any) {
      if (this.preferredBlobAccess === 'private' && isPrivateAccessFallbackError(err)) {
        this.preferredBlobAccess = 'public';
        await put(pathname, payload, { ...baseOptions, access: 'public' });
        return;
      }
      throw err;
    }
  }

  private getOrCreateEphemeralSecret(): string {
    if (!this.ephemeralSecret) {
      this.ephemeralSecret = generateSessionSecret();
    }
    return this.ephemeralSecret;
  }

  private async resolveOrCreateBlobSecret(): Promise<string> {
    const target = this.getBlobSecretTarget();
    if (!target) {
      return this.getOrCreateEphemeralSecret();
    }

    try {
      let existing = await this.readBlobSessionSecret(target.pathname, target.authOptions);
      if (existing) {
        this.cachedBlobSecret = existing;
        return existing;
      }

      const generated = generateSessionSecret();
      const payload = JSON.stringify({ sessionSecret: generated }, null, 2) + '\n';

      try {
        await this.writeBlobSessionSecret(target.pathname, payload, target.authOptions);
        this.cachedBlobSecret = generated;
        return generated;
      } catch (writeErr: any) {
        // Re-read if another concurrent instance created the secret first (allowOverwrite: false)
        existing = await this.readBlobSessionSecret(target.pathname, target.authOptions);
        if (existing) {
          this.cachedBlobSecret = existing;
          return existing;
        }
        throw writeErr;
      }
    } catch {
      return this.getOrCreateEphemeralSecret();
    }
  }

  /**
   * Resolves an independent 256-bit session secret when PIN is configured via env var.
   * NEVER falls back to the plaintext STUDIOPIN (fixes S5).
   */
  private async resolveIndependentSecretForEnvPin(): Promise<string> {
    if (this.config.envSessionSecret && this.config.envSessionSecret.length >= 32) {
      return this.config.envSessionSecret;
    }

    if (this.config.isVercel && (this.config.blobToken?.trim() || this.config.blobStoreId?.trim())) {
      if (this.cachedBlobSecret) {
        return this.cachedBlobSecret;
      }
      if (!this.pendingBlobSecretPromise) {
        this.pendingBlobSecretPromise = this.resolveOrCreateBlobSecret().finally(() => {
          this.pendingBlobSecretPromise = null;
        });
      }
      return this.pendingBlobSecretPromise;
    }

    if (!this.config.isVercel) {
      try {
        const raw = await fs.readFile(this.secretFilePath, 'utf8');
        const parsed = JSON.parse(raw) as { sessionSecret?: string };
        if (typeof parsed.sessionSecret === 'string' && parsed.sessionSecret.length >= 32) {
          return parsed.sessionSecret;
        }
      } catch {
        // Generate and persist a new independent secret below
      }

      try {
        await fs.mkdir(this.config.dataDir, { recursive: true });
        const generated = generateSessionSecret();
        await fs.writeFile(
          this.secretFilePath,
          JSON.stringify({ sessionSecret: generated }, null, 2) + '\n',
          { flag: 'wx', mode: 0o600 }
        );
        return generated;
      } catch (err: any) {
        if (err?.code === 'EEXIST') {
          const raw = await fs.readFile(this.secretFilePath, 'utf8');
          const parsed = JSON.parse(raw) as { sessionSecret?: string };
          if (parsed.sessionSecret) return parsed.sessionSecret;
        }
      }
    }

    // Read-only filesystem fallback: ephemeral random 256-bit secret per runtime instance
    return this.getOrCreateEphemeralSecret();
  }

  /**
   * Priority order:
   * 1. process.env.STUDIOPIN (or STUDIO_PIN alias)
   * 2. data/auth.json (local disk, created by interactive onboarding)
   * 3. Vercel Blob auth record (created by interactive onboarding on Vercel)
   */
  async resolveState(): Promise<ResolvedAuthState> {
    if (this.config.envPin) {
      const envPin = this.config.envPin;
      const secret = await this.resolveIndependentSecretForEnvPin();
      const fingerprint = computeAuthFingerprint(secret, `env:${envPin}`);
      return {
        configured: true,
        source: 'env',
        sessionSecret: secret,
        authFingerprint: fingerprint,
        verifyPin: (candidate: string) => verifyEnvPinConstantTime(candidate, envPin),
      };
    }

    const fileAuth = !this.config.isVercel ? await this.readAuthFile() : null;
    if (fileAuth) {
      const secret =
        this.config.envSessionSecret && this.config.envSessionSecret.length >= 32
          ? this.config.envSessionSecret
          : fileAuth.sessionSecret;
      const fingerprint = computeAuthFingerprint(secret, `file:${fileAuth.pinHash.hash}`);
      return {
        configured: true,
        source: 'file',
        sessionSecret: secret,
        authFingerprint: fingerprint,
        verifyPin: (candidate: string) => verifyPinScrypt(candidate, fileAuth.pinHash),
      };
    }

    const blobAuth = this.hasBlobStorage() ? await this.readBlobAuthFile() : null;
    if (blobAuth) {
      const secret =
        this.config.envSessionSecret && this.config.envSessionSecret.length >= 32
          ? this.config.envSessionSecret
          : blobAuth.sessionSecret;
      const fingerprint = computeAuthFingerprint(secret, `blob:${blobAuth.pinHash.hash}`);
      return {
        configured: true,
        source: 'blob',
        sessionSecret: secret,
        authFingerprint: fingerprint,
        verifyPin: (candidate: string) => verifyPinScrypt(candidate, blobAuth.pinHash),
      };
    }

    return {
      configured: false,
      source: 'none',
      sessionSecret: null,
      authFingerprint: null,
      verifyPin: () => false,
    };
  }

  canWriteAuthFile(): boolean {
    return !this.config.isVercel || this.hasBlobStorage();
  }

  /**
   * Atomically initializes auth credentials using O_EXCL (`flag: 'wx'`) on local disk
   * or write-once (`allowOverwrite: false`) in Vercel Blob Storage.
   * Never writes plaintext PIN.
   */
  async initializePin(pin: string): Promise<ResolvedAuthState> {
    if (this.config.envPin) {
      throw new AlreadyConfiguredError();
    }

    if (!this.canWriteAuthFile()) {
      throw new Error(
        'Cannot write auth state on a read-only serverless filesystem without Vercel Blob Storage. Connect Vercel Blob Storage or set STUDIOPIN in Environment Variables instead.'
      );
    }

    const pinHash = hashPinScrypt(pin);
    const sessionSecret =
      this.config.envSessionSecret && this.config.envSessionSecret.length >= 32
        ? this.config.envSessionSecret
        : generateSessionSecret();

    const record: PersistedAuthFile = {
      version: 1,
      createdAt: new Date().toISOString(),
      pinHash,
      sessionSecret,
    };

    if (this.config.isVercel) {
      await this.writeBlobAuthFile(record);
      return this.resolveState();
    }

    await fs.mkdir(this.config.dataDir, { recursive: true });

    try {
      await fs.writeFile(this.authFilePath, JSON.stringify(record, null, 2) + '\n', {
        encoding: 'utf8',
        flag: 'wx',
        mode: 0o600,
      });
    } catch (err: any) {
      if (err?.code === 'EEXIST') {
        throw new AlreadyConfiguredError();
      }
      throw err;
    }

    return this.resolveState();
  }
}
