import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { KeyRound, Lock } from 'lucide-react';
import { FIELD_LIMITS } from '@shared/field-limits';
import CharCounter from '@/components/ui/CharCounter';
import { apiFetch } from '@/lib/api';

interface AuthGateProps {
  pinConfigured: boolean;
  onSuccess: () => void;
}

export default function AuthGate({ pinConfigured, onSuccess }: AuthGateProps) {
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handlePinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<{ authenticated: boolean }>('/api/auth/login', {
        method: 'POST',
        body: { pin },
      });
      if (!data.authenticated) {
        throw new Error('Invalid password.');
      }
      onSuccess();
    } catch (err: any) {
      setError(err?.message || 'Failed to verify password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[34rem] flex-col justify-center px-4 pt-16 pb-10 sm:py-12">
      <div className="rounded-2xl border border-border bg-background p-5 sm:p-8 shadow-sm min-w-0">
        <div className="mb-6 flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted-foreground/20 text-headings">
            <Lock className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-semibold text-headings leading-tight [overflow-wrap:anywhere]">
              Owner Dashboard
            </h1>
            <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
              Enter your admin password to access the dashboard.
            </p>
          </div>
        </div>

        {!pinConfigured && (
          <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-600 dark:text-amber-400 [overflow-wrap:anywhere]">
            <code>STUDIOPIN</code> is not configured yet. Complete initial{' '}
            <Link to="/onboarding" className="underline font-medium">
              Onboarding Setup
            </Link>{' '}
            or set <code>STUDIOPIN</code> in your environment variables.
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-500 dark:text-red-400 [overflow-wrap:anywhere]"
          >
            {error}
          </div>
        )}

        <form onSubmit={handlePinSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5 text-sm">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="auth-admin-pin" className="font-medium text-headings">
                Admin Password
              </label>
              <CharCounter current={pin.length} max={FIELD_LIMITS.pin} />
            </div>
            <input
              id="auth-admin-pin"
              type="password"
              value={pin}
              maxLength={FIELD_LIMITS.pin}
              onChange={(e) => setPin(e.target.value.slice(0, FIELD_LIMITS.pin))}
              placeholder="Enter password..."
              autoComplete="current-password"
              autoFocus
              required
              disabled={!pinConfigured}
              className="w-full rounded-xl border border-border bg-transparent px-3.5 py-2.5 text-headings placeholder:text-muted-foreground focus:border-headings focus:outline-none disabled:opacity-50"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !pinConfigured}
            className="mt-1 inline-flex items-center justify-center gap-2 rounded-full bg-headings px-5 py-2.5 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <KeyRound className="h-4 w-4" />
            {loading ? 'Verifying...' : 'Unlock Dashboard'}
          </button>
        </form>

        <div className="mt-6 flex items-center justify-between border-t border-border/60 pt-4 text-xs text-muted-foreground">
          <Link to="/" className="hover:text-headings transition-colors">
            &larr; Back to website
          </Link>
        </div>
      </div>
    </div>
  );
}
