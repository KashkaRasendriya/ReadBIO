import type { PortfolioBundle } from '../../shared/types.js';
import type { ValidatedUpload } from '../uploads/validator.js';

export class RevisionConflictError extends Error {
  readonly currentRevision: number;
  readonly expectedRevision: number;

  constructor(expectedRevision: number, currentRevision: number) {
    super(
      `Content was modified concurrently (expected revision ${expectedRevision}, current ${currentRevision}). Please refresh and try again.`
    );
    this.name = 'RevisionConflictError';
    this.expectedRevision = expectedRevision;
    this.currentRevision = currentRevision;
  }
}

export interface MutateResult<T = void> {
  bundle: PortfolioBundle;
  result: T;
}

export interface StorageAdapter {
  readonly mode: 'local' | 'blob' | 'unconfigured';
  isConfigured(): boolean;
  readBundle(): Promise<PortfolioBundle>;
  mutateBundle<T = void>(
    mutator: (current: PortfolioBundle) => Promise<T> | T,
    expectedRevision?: number
  ): Promise<MutateResult<T>>;
  saveUpload(upload: ValidatedUpload): Promise<string>;
  readUpload?(filename: string): Promise<Buffer | null>;
}
