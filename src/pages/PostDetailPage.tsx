import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { sanitizeImageSrc } from '@shared/sanitize';
import type { ContentItemRecord, ImageEntry, SiteConfig } from '@shared/types';
import { formatDate, getReadingTimeText, normalizeItemLinks } from '@shared/utils';
import Container from '@/components/Container';
import Avatar from '@/components/ui/Avatar';
import ImageStrip from '@/components/ui/ImageStrip';
import LinkPopover from '@/components/ui/LinkPopover';
import SafeMarkdown from '@/components/ui/SafeMarkdown';
import { ApiError, apiFetch, isAbortError } from '@/lib/api';
import PublicLayout from './PublicLayout';

interface PostDetailPayload {
  site: SiteConfig;
  post: ContentItemRecord;
}

export default function PostDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const [data, setData] = useState<PostDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!slug) {
      navigate('/writing', { replace: true });
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError('');
    apiFetch<PostDetailPayload>(`/api/public/posts/${encodeURIComponent(slug)}`, {
      signal: controller.signal,
    })
      .then((res) => {
        setData(res);
        setError('');
      })
      .catch((err) => {
        if (isAbortError(err)) return;
        if (err instanceof ApiError && err.status === 404) {
          navigate('/writing', { replace: true });
          return;
        }
        setError(err?.message || 'Unable to load article.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [slug, navigate]);

  if (loading) {
    return (
      <PublicLayout revealKey="post-loading">
        <Container as="section" className="py-12">
          <p className="text-sm text-muted-foreground">Loading article...</p>
        </Container>
      </PublicLayout>
    );
  }

  if (error || !data) {
    return (
      <PublicLayout revealKey="post-error">
        <Container as="section" className="py-12">
          <p className="text-sm text-red-500">{error || 'Article not found.'}</p>
        </Container>
      </PublicLayout>
    );
  }

  const { site, post } = data;
  const fm = post.frontmatter || {};
  const minutesRead = getReadingTimeText(post.body);
  const postImages: ImageEntry[] = Array.isArray(fm.images) ? fm.images : [];
  const postLinks = normalizeItemLinks(fm);
  const heroImage = sanitizeImageSrc(fm.image);

  return (
    <PublicLayout
      authorName={site.author.name}
      pageTitle={`${fm.title || 'Post'} — ${site.author.name || 'Portfolio'}`}
      metaDescription={fm.seo?.description || site.seo.description}
      revealKey={`post-${post.id}`}
    >
      <Container as="section">
        <article className="flex flex-col gap-6 min-w-0">
          <div className="flex flex-col gap-2 min-w-0" data-reveal="hero">
            <Link
              to="/writing"
              className="transition-all text-muted-foreground hover:text-foreground pb-4 text-sm w-max"
            >
              Back to writing
            </Link>
            <div className="flex flex-col gap-1.5 min-w-0">
              <Avatar src={site.author.avatar} alt={site.author.name} />
              <div className="flex items-center gap-2 flex-wrap text-sm min-w-0">
                <span className="text-foreground min-w-0 [overflow-wrap:anywhere]">
                  {site.author.name}
                </span>
                {formatDate(fm.date) && (
                  <>
                    <span className="text-muted-foreground/60" aria-hidden="true">
                      &middot;
                    </span>
                    <span className="text-muted-foreground">{formatDate(fm.date)}</span>
                  </>
                )}
                {minutesRead && (
                  <>
                    <span className="text-muted-foreground/60" aria-hidden="true">
                      &middot;
                    </span>
                    <span className="text-muted-foreground">{minutesRead}</span>
                  </>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              <h1 className="text-2xl sm:text-3xl font-semibold text-headings min-w-0 [overflow-wrap:anywhere]">
                {fm.title}
              </h1>
              <LinkPopover links={postLinks} />
            </div>
            {fm.seo?.description && (
              <p className="text-sm text-muted-foreground leading-relaxed [overflow-wrap:anywhere]">
                {fm.seo.description}
              </p>
            )}
          </div>

          {heroImage && (
            <div className="relative aspect-video overflow-hidden rounded-lg" data-reveal="hero">
              <img
                src={heroImage}
                alt={fm.title || 'Post hero'}
                className="object-cover w-full h-full"
              />
            </div>
          )}

          {post.body && (
            <div data-reveal>
              <SafeMarkdown content={post.body} className="prose dark:prose-invert" />
            </div>
          )}

          {postImages.length > 0 && (
            <div className="mt-2" data-reveal>
              <ImageStrip images={postImages} fallbackAlt={`${fm.title || 'Post'} image`} />
            </div>
          )}
        </article>
      </Container>
    </PublicLayout>
  );
}
