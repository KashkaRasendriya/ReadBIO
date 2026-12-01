import { createContext, useContext } from 'react';
import type { AuthStatusResponse } from '@shared/types';

export interface AuthStatusContextValue {
  status: AuthStatusResponse | null;
  loading: boolean;
  error: string | null;
  refreshStatus: () => Promise<AuthStatusResponse | null>;
}

export const AuthStatusContext = createContext<AuthStatusContextValue | null>(null);

export function useAuthStatus(): AuthStatusContextValue {
  const ctx = useContext(AuthStatusContext);
  if (!ctx) {
    throw new Error('useAuthStatus must be used within AuthStatusProvider');
  }
  return ctx;
}
