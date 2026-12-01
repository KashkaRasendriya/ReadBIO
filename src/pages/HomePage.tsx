import { useEffect, useState } from 'react';
import type { PortfolioBundle } from '@shared/types';
import Container from '@/components/Container';
import PortfolioView from '@/components/portfolio/PortfolioView';
import { apiFetch, isAbortError } from '@/lib/api';
import PublicLayout from './PublicLayout';

export default function HomePage() {
  const [bundle, setBundle] = useState<PortfolioBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    apiFetch<PortfolioBundle>('/api/public/portfolio', { signal: controller.signal })
      .then((data) => {
        setBundle(data);
        setError('');
      })
      .catch((err) => {
        if (isAbortError(err)) return;
        setError(err?.message || 'Unable to load portfolio.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, []);

  if (loading) {
    return (
      <PublicLayout revealKey="loading">
        <Container as="section" className="py-12">
          <p className="text-sm text-muted-foreground">Loading portfolio...</p>
        </Container>
      </PublicLayout>
    );
  }

  if (error || !bundle) {
    return (
      <PublicLayout revealKey="error">
        <Container as="section" className="py-12">
          <p className="text-sm text-red-500">{error || 'Portfolio data unavailable.'}</p>
        </Container>
      </PublicLayout>
    );
  }

  return (
    <PublicLayout
      authorName={bundle.site.author.name}
      pageTitle={bundle.site.author.name || bundle.site.seo.title}
      metaDescription={bundle.site.seo.description}
      revealKey={`home-${bundle.revision}`}
    >
      <PortfolioView bundle={bundle} activeView="home" />
    </PublicLayout>
  );
}
