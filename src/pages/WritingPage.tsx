import { useEffect, useState } from 'react';
import { applyItemOrder } from '@shared/presets';
import type { PortfolioBundle } from '@shared/types';
import Container from '@/components/Container';
import Author from '@/components/ui/Author';
import PostPreview from '@/components/ui/PostPreview';
import { apiFetch, isAbortError } from '@/lib/api';
import PublicLayout from './PublicLayout';

export default function WritingPage() {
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
        setError(err?.message || 'Unable to load posts.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, []);

  if (loading) {
    return (
      <PublicLayout revealKey="writing-loading" pageTitle="Writing">
        <Container as="section" className="py-12">
          <p className="text-sm text-muted-foreground">Loading posts...</p>
        </Container>
      </PublicLayout>
    );
  }

  if (error || !bundle) {
    return (
      <PublicLayout revealKey="writing-error" pageTitle="Writing">
        <Container as="section" className="py-12">
          <p className="text-sm text-red-500">{error || 'Unable to load writing archive.'}</p>
        </Container>
      </PublicLayout>
    );
  }

  const posts = applyItemOrder(
    bundle.items.posts || [],
    bundle.categories.itemOrders?.posts
  );

  return (
    <PublicLayout
      authorName={bundle.site.author.name}
      pageTitle={`Writing — ${bundle.site.author.name || 'Portfolio'}`}
      metaDescription={bundle.site.seo.description}
      revealKey={`writing-${bundle.revision}`}
    >
      <Container as="section" className="py-6">
        <div data-reveal="hero">
          <Author {...bundle.site.author} />
        </div>
      </Container>

      <Container as="section" className="py-6">
        <div className="flex flex-col gap-6 min-w-0" data-reveal>
          <span className="text-headings">Latest posts</span>
          {posts.length === 0 ? (
            <p className="text-sm text-muted-foreground">No posts published yet.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {posts.map((post) => (
                <PostPreview key={post.id} entry={post} />
              ))}
            </ul>
          )}
        </div>
      </Container>
    </PublicLayout>
  );
}
