import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { AuthStatusResponse } from '@shared/types';
import { apiFetch, isAbortError } from '@/lib/api';
import { AuthStatusContext } from './auth-status-context';

export function AuthStatusProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchStatus = useCallback(async (signal?: AbortSignal) => {
    try {
      const data = await apiFetch<AuthStatusResponse>('/api/auth/status', { signal });
      setStatus(data);
      setError(null);
      return data;
    } catch (err: any) {
      if (isAbortError(err)) return null;
      setError(err?.message || 'Unable to verify server setup status.');
      return null;
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchStatus(controller.signal);
    return () => controller.abort();
  }, [fetchStatus]);

  const refreshStatus = useCallback(() => fetchStatus(), [fetchStatus]);

  return (
    <AuthStatusContext.Provider value={{ status, loading, error, refreshStatus }}>
      {children}
    </AuthStatusContext.Provider>
  );
}
