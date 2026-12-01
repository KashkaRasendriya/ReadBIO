import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { FIELD_LIMITS } from '@shared/field-limits';
import { validatePinStrength } from '@shared/sanitize';
import SwitchTheme from '@/components/SwitchTheme';
import CharCounter from '@/components/ui/CharCounter';
import { useAuthStatus } from '@/hooks/auth-status-context';
import { apiFetch } from '@/lib/api';

export default function OnboardingPage() {
  const navigate = useNavigate();
  const { status, refreshStatus } = useAuthStatus();

  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  const [error, setError] = useState('');
  const [completed, setCompleted] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Block direct visits to /onboarding once STUDIOPIN is already configured
  // while keeping the "Setup Complete" handoff intact during active onboarding.
  if (status?.pinConfigured && !completed) {
    return <Navigate to={status.authenticated ? '/admin' : '/'} replace />;
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://yourdomain.com';
  const adminUrl = `${origin}/admin`;

  const pinCheck = validatePinStrength(pin);
  const pinsMatch = pin.length > 0 && pin === confirmPin;
  const canSubmit = pinCheck.valid && pinsMatch && !submitting;

  const handleCopyAdminUrl = async () => {
    try {
      await navigator.clipboard.writeText(adminUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Clipboard API may be unavailable in non-HTTPS contexts
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (!pinCheck.valid) {
      setError(pinCheck.error || 'Please choose a stronger password.');
      return;
    }
    if (!pinsMatch) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch('/api/auth/setup', {
        method: 'POST',
        body: { pin, confirmPin },
      });
      setCompleted(true);
    } catch (err: any) {
      setError(err?.message || 'Failed to save your Dashboard password.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFinishNavigate = async (targetPath: '/' | '/admin') => {
    if (finishing) return;
    setFinishing(true);
    try {
      await refreshStatus();
      navigate(targetPath, { replace: true });
    } finally {
      setFinishing(false);
    }
  };

  const handleRecheck = async () => {
    setRechecking(true);
    setError('');
    try {
      const next = await refreshStatus();
      if (next?.pinConfigured) {
        navigate('/admin', { replace: true });
      }
    } finally {
      setRechecking(false);
    }
  };

  const strengthColors = [
    'bg-red-500',
    'bg-red-500',
    'bg-amber-500',
    'bg-emerald-500',
    'bg-emerald-500',
  ];

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <SwitchTheme />

      <div className="mx-auto flex min-h-dvh w-full max-w-[36rem] flex-col justify-center px-4 pt-16 pb-10 sm:py-12">
        <div className="rounded-2xl border border-border bg-background p-5 sm:p-8 shadow-sm min-w-0">
          {completed ? (
            <div className="flex flex-col gap-5 min-w-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-500">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <h1 className="text-lg font-semibold text-headings leading-tight [overflow-wrap:anywhere]">
                    Setup Complete
                  </h1>
                  <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
                    Your Dashboard password (<code>STUDIOPIN</code>) is securely configured and you
                    are signed in.
                  </p>
                </div>
              </div>

              {/* Admin Access Tip */}
              <div className="rounded-xl border border-border bg-muted-foreground/10 p-4 text-xs space-y-2 min-w-0">
                <div className="flex items-center gap-1.5 font-semibold text-headings">
                  <Info className="h-4 w-4 shrink-0" />
                  <span>Remember Your Admin Dashboard URL</span>
                </div>
                <p className="text-foreground leading-relaxed [overflow-wrap:anywhere]">
                  You can access the <strong>Admin Dashboard</strong> anytime by visiting{' '}
                  <code className="rounded bg-muted-foreground/20 px-1.5 py-0.5 font-mono text-headings break-all">
                    {adminUrl}
                  </code>{' '}
                  (just add <code className="font-mono text-headings">/admin</code> to your site
                  domain).
                </p>
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-end pt-1">
                <button
                  type="button"
                  disabled={finishing}
                  onClick={() => handleFinishNavigate('/')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-full border border-border px-4 py-2.5 text-sm font-medium text-headings transition-colors hover:bg-muted-foreground/15 disabled:opacity-50 cursor-pointer"
                >
                  View Portfolio
                </button>
                <button
                  type="button"
                  disabled={finishing}
                  onClick={() => handleFinishNavigate('/admin')}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-headings px-5 py-2.5 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  <span>Open Admin Dashboard</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-6 min-w-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-muted-foreground/20 text-headings">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h1 className="text-lg font-semibold text-headings leading-tight [overflow-wrap:anywhere]">
                    Initial Portfolio Setup
                  </h1>
                  <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
                    Configure your <code>STUDIOPIN</code> password to protect the Admin Dashboard.
                  </p>
                </div>
              </div>

              {/* Mandatory Admin Access Tip Micro-copy */}
              <div
                data-testid="admin-access-tip"
                className="rounded-xl border border-border bg-muted-foreground/10 p-4 text-xs space-y-2 min-w-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-headings">
                    <Info className="h-3.5 w-3.5 shrink-0" />
                    Admin Dashboard Access Tip
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyAdminUrl}
                    className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:text-headings cursor-pointer"
                  >
                    {copiedUrl ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-500" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>Copy URL</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="text-foreground leading-relaxed [overflow-wrap:anywhere]">
                  After setup, you can open the <strong>Admin Dashboard</strong> anytime at{' '}
                  <code className="rounded bg-muted-foreground/20 px-1.5 py-0.5 font-mono text-headings break-all">
                    {adminUrl}
                  </code>{' '}
                  (append <code className="font-mono text-headings">/admin</code> to your domain,
                  e.g., <code className="font-mono">yourdomain.com/admin</code>).
                </p>
              </div>

              {/* Vercel Blob Connection Status Indicator */}
              {status && status.storageMode !== 'local' && (
                <div
                  data-testid="vercel-blob-status"
                  className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-medium ${
                    status.storageConfigured
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                        status.storageConfigured ? 'bg-emerald-500' : 'bg-red-500'
                      }`}
                    />
                    <span>
                      {status.storageConfigured
                        ? 'Vercel Blob: Connected'
                        : 'Vercel Blob: Not Connected'}
                    </span>
                  </span>
                  <span className="text-[11px] opacity-80">
                    {status.storageConfigured ? 'Ready' : 'Action Required'}
                  </span>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-500 dark:text-red-400 [overflow-wrap:anywhere]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span className="min-w-0 flex-1">{error}</span>
                </div>
              )}

              {status?.canInteractiveSetup ? (
                <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
                  <div className="flex flex-col gap-1.5 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="onboarding-pin" className="font-medium text-headings">
                        New Studio PIN / Admin Password
                      </label>
                      <CharCounter current={pin.length} max={FIELD_LIMITS.pin} />
                    </div>
                    <div className="relative">
                      <input
                        id="onboarding-pin"
                        type={showPin ? 'text' : 'password'}
                        value={pin}
                        maxLength={FIELD_LIMITS.pin}
                        onChange={(e) => setPin(e.target.value.slice(0, FIELD_LIMITS.pin))}
                        placeholder="Create a strong password..."
                        autoComplete="new-password"
                        autoFocus
                        required
                        className="w-full rounded-xl border border-border bg-transparent py-2.5 pl-3.5 pr-11 text-headings placeholder:text-muted-foreground focus:border-headings focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-muted-foreground hover:text-headings cursor-pointer"
                        aria-label={showPin ? 'Hide password' : 'Show password'}
                      >
                        {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Live Strength Meter */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">Password strength</span>
                      <span className="font-medium text-headings">
                        {pin.length === 0 ? 'Not set' : pinCheck.label}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                      {[1, 2, 3, 4].map((segment) => (
                        <div
                          key={segment}
                          className={`h-1.5 rounded-full transition-colors ${
                            pin.length > 0 && pinCheck.score >= segment
                              ? strengthColors[pinCheck.score]
                              : 'bg-muted-foreground/20'
                          }`}
                        />
                      ))}
                    </div>
                    <ul className="mt-1 grid grid-cols-1 gap-1 text-xs sm:grid-cols-2">
                      {[
                        { ok: pinCheck.checks.minLength, text: 'At least 8 characters' },
                        {
                          ok: pinCheck.checks.hasUppercase && pinCheck.checks.hasLowercase,
                          text: 'Upper & lowercase letters',
                        },
                        { ok: pinCheck.checks.hasDigit, text: 'At least one number' },
                        { ok: pinCheck.checks.notCommon, text: 'Not a common password' },
                      ].map((rule) => (
                        <li
                          key={rule.text}
                          className={`flex items-center gap-1.5 ${
                            rule.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'
                          }`}
                        >
                          <Check
                            className={`h-3.5 w-3.5 shrink-0 ${
                              rule.ok ? 'opacity-100' : 'opacity-35'
                            }`}
                          />
                          <span>{rule.text}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex flex-col gap-1.5 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="onboarding-confirm-pin" className="font-medium text-headings">
                        Confirm Password
                      </label>
                      <CharCounter current={confirmPin.length} max={FIELD_LIMITS.pin} />
                    </div>
                    <input
                      id="onboarding-confirm-pin"
                      type={showPin ? 'text' : 'password'}
                      value={confirmPin}
                      maxLength={FIELD_LIMITS.pin}
                      onChange={(e) => setConfirmPin(e.target.value.slice(0, FIELD_LIMITS.pin))}
                      placeholder="Re-enter your password..."
                      autoComplete="new-password"
                      required
                      className="w-full rounded-xl border border-border bg-transparent px-3.5 py-2.5 text-headings placeholder:text-muted-foreground focus:border-headings focus:outline-none"
                    />
                    {confirmPin.length > 0 && !pinsMatch && (
                      <span className="text-xs text-red-500">Passwords do not match.</span>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={!canSubmit}
                    className="mt-1 inline-flex items-center justify-center gap-2 rounded-full bg-headings px-5 py-2.5 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    <KeyRound className="h-4 w-4" />
                    {submitting ? 'Securing Dashboard...' : 'Save Password & Continue'}
                  </button>

                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    {status?.storageMode === 'blob' ? (
                      <>
                        Your password is hashed using salted <code>scrypt</code> and saved securely
                        in your private <strong>Vercel Blob Storage</strong> alongside an independent
                        256-bit session secret. Plaintext credentials are never stored.
                      </>
                    ) : (
                      <>
                        Your password is hashed using salted <code>scrypt</code> and saved locally in{' '}
                        <code>data/auth.json</code> (mode <code>0600</code>, gitignored) alongside
                        an independent 256-bit session secret. Plaintext credentials are never
                        written to disk.
                      </>
                    )}
                  </p>
                </form>
              ) : (
                <div className="flex flex-col gap-4">
                  <div
                    className={`rounded-xl border p-4 text-xs space-y-2 leading-relaxed ${
                      status?.setupBlockedReason === 'readonly_filesystem'
                        ? 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
                        : 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    <p className="font-semibold">
                      {status?.setupBlockedReason === 'readonly_filesystem'
                        ? 'Connect Vercel Blob Storage to Enable Onboarding'
                        : 'Browser Onboarding Restricted on Remote Host'}
                    </p>
                    <p>
                      {status?.setupBlockedReason === 'readonly_filesystem' ? (
                        <>
                          Connect a <strong>Vercel Blob Store</strong> in your Vercel{' '}
                          <strong>Project Settings &rarr; Storage</strong>, then{' '}
                          <strong>Redeploy</strong> your latest deployment so the storage
                          connection takes effect and you can create your Admin password right here.
                        </>
                      ) : (
                        'To prevent unauthorized remote takeover, interactive browser setup is restricted to localhost by default. Set STUDIOPIN in your server .env file and restart, or set ALLOW_REMOTE_SETUP=true temporarily for initial setup.'
                      )}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleRecheck}
                    disabled={rechecking}
                    className="inline-flex items-center justify-center gap-2 rounded-full bg-headings px-5 py-2.5 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`h-4 w-4 ${rechecking ? 'animate-spin' : ''}`} />
                    {rechecking ? 'Checking...' : 'Re-check Configuration'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
