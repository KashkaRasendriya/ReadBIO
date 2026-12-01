import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { LightboxProvider } from '@/components/ui/LightboxProvider';
import { useAuthStatus } from '@/hooks/auth-status-context';
import { AuthStatusProvider } from '@/hooks/useAuthStatus';
import HomePage from '@/pages/HomePage';
import PostDetailPage from '@/pages/PostDetailPage';
import WritingPage from '@/pages/WritingPage';

const AdminPage = lazy(() => import('@/pages/AdminPage'));
const OnboardingPage = lazy(() => import('@/components/onboarding/OnboardingPage'));

/**
 * Automatically checks whether STUDIOPIN is configured on startup.
 * If empty, redirects seamlessly to the Onboarding Flow (/onboarding).
 */
function AppRoutes() {
  const { status, loading, error, refreshStatus } = useAuthStatus();
  const { pathname } = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
        Initializing...
      </div>
    );
  }

  if (!status && error) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-4 text-center">
        <p role="alert" className="text-sm text-red-500">
          {error}
        </p>
        <button
          type="button"
          onClick={() => void refreshStatus()}
          className="rounded-full bg-headings px-4 py-2 text-xs font-medium text-background transition-opacity hover:opacity-90 cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  // Auto-trigger Onboarding on localhost when unconfigured, or when visiting /admin unconfigured
  if (
    status &&
    !status.pinConfigured &&
    pathname !== '/onboarding' &&
    ((status.canInteractiveSetup && status.storageMode === 'local') || pathname === '/admin')
  ) {
    return <Navigate to="/onboarding" replace />;
  }

  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
          Loading...
        </div>
      }
    >
      <Routes>
        <Route path="/onboarding" element={<OnboardingPage />} />
        <Route path="/" element={<HomePage />} />
        <Route path="/writing" element={<WritingPage />} />
        <Route path="/writing/:slug" element={<PostDetailPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <AuthStatusProvider>
      <LightboxProvider>
        <AppRoutes />
      </LightboxProvider>
    </AuthStatusProvider>
  );
}
