import { Link } from 'react-router-dom';
import { applyItemOrder } from '@shared/presets';
import { sanitizeHref } from '@shared/sanitize';
import type { CategoryLayout, PortfolioBundle } from '@shared/types';
import { sortJobsByDate } from '@shared/utils';
import Container from '@/components/Container';
import Author from '@/components/ui/Author';
import Award from '@/components/ui/Award';
import CustomEntry from '@/components/ui/CustomEntry';
import Education from '@/components/ui/Education';
import PostPreview from '@/components/ui/PostPreview';
import SafeMarkdown from '@/components/ui/SafeMarkdown';
import Talk from '@/components/ui/Talk';
import WorkExperience from '@/components/ui/WorkExperience';

interface PortfolioViewProps {
  bundle: PortfolioBundle;
  activeView?: 'home' | 'writing';
  previewMode?: boolean;
  draftPreviewItemId?: string | null;
}

interface SectionWrapperProps {
  previewMode: boolean;
  className?: string;
  children: React.ReactNode;
}

function SectionWrapper({ previewMode, className = 'py-6', children }: SectionWrapperProps) {
  if (previewMode) {
    return <section className={`w-full px-4 sm:px-5 ${className}`}>{children}</section>;
  }
  return (
    <Container as="section" className={className}>
      {children}
    </Container>
  );
}

/**
 * Shared public portfolio renderer used identically by HomePage and
 * the Admin Dashboard's real-time Live Preview panel.
 */
export default function PortfolioView({
  bundle,
  activeView = 'home',
  previewMode = false,
  draftPreviewItemId = null,
}: PortfolioViewProps) {
  const itemOrders = bundle.categories.itemOrders || {};
  const links = applyItemOrder(bundle.items.links || [], itemOrders.links);
  const sortedJobs = applyItemOrder(sortJobsByDate(bundle.items.jobs || []), itemOrders.jobs);
  const talks = applyItemOrder(bundle.items.talks || [], itemOrders.talks);
  const awards = applyItemOrder(bundle.items.awards || [], itemOrders.awards);
  const edu = applyItemOrder(bundle.items.edu || [], itemOrders.edu);
  const posts = applyItemOrder(bundle.items.posts || [], itemOrders.posts);
  const customAll = bundle.items.custom || [];

  const visibleSections = (bundle.categories.sections || []).filter((s) => s.visible !== false);
  const aboutBody = bundle.about?.body || '';

  if (activeView === 'writing') {
    return (
      <div className="min-w-0">
        <SectionWrapper previewMode={previewMode} className="py-5 sm:py-6">
          <div data-reveal={previewMode ? undefined : 'hero'}>
            <Author {...bundle.site.author} />
          </div>
        </SectionWrapper>

        <SectionWrapper previewMode={previewMode} className="py-5 sm:py-6">
          <div className="flex flex-col gap-5 sm:gap-6 min-w-0" data-reveal={previewMode ? undefined : ''}>
            <span className="text-headings">Latest posts</span>
            {posts.length === 0 ? (
              <p className="text-sm text-muted-foreground">No posts published yet.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {posts.map((post) => (
                  <PostPreview
                    key={post.id}
                    entry={post}
                    disableNavigation={previewMode}
                    draftHighlight={previewMode && draftPreviewItemId === post.id}
                    disableReveal={previewMode}
                  />
                ))}
              </ul>
            )}
          </div>
        </SectionWrapper>
      </div>
    );
  }

  const hasVisibleContent = visibleSections.some((section) => {
    if (section.kind === 'builtin') {
      if (section.id === 'about') return Boolean(aboutBody.trim());
      if (section.id === 'links') return links.length > 0;
      if (section.id === 'talks') return talks.length > 0;
      if (section.id === 'awards') return awards.length > 0;
      if (section.id === 'jobs') return sortedJobs.length > 0;
      if (section.id === 'edu') return edu.length > 0;
      return false;
    }
    return customAll.some((item) => item.category === section.id);
  });

  return (
    <div className="min-w-0">
      <SectionWrapper previewMode={previewMode} className="py-5 sm:py-6">
        <div data-reveal={previewMode ? undefined : 'hero'}>
          <Author {...bundle.site.author} />
        </div>
      </SectionWrapper>

      {!hasVisibleContent && (
        <SectionWrapper previewMode={previewMode} className="py-5 sm:py-6">
          <div
            data-reveal={previewMode ? undefined : ''}
            className="rounded-2xl border border-dashed border-border p-5 sm:p-6 text-sm text-muted-foreground leading-relaxed"
          >
            <p className="font-medium text-headings mb-1">Your portfolio is ready.</p>
            {previewMode ? (
              <p>
                Add items in any visible category or write your About bio on the left to see them
                appear here in real time.
              </p>
            ) : (
              <p>
                This is a clean starter workspace with no sample entries yet. Open the{' '}
                <Link to="/admin" className="underline text-headings hover:opacity-80">
                  Admin Dashboard (/admin)
                </Link>{' '}
                to customize your profile, write your bio, and add sections.
              </p>
            )}
          </div>
        </SectionWrapper>
      )}

      {visibleSections.map((section) => {
        if (section.id === 'about' && section.kind === 'builtin') {
          if (!aboutBody.trim()) return null;
          return (
            <SectionWrapper previewMode={previewMode} key={section.id} className="py-5 sm:py-6">
              <div
                className="flex flex-col gap-5 sm:gap-6 min-w-0"
                data-reveal={previewMode ? undefined : ''}
              >
                <div className="flex items-center min-w-0">
                  <span className="text-headings [overflow-wrap:anywhere]">{section.label}</span>
                </div>
                <SafeMarkdown content={aboutBody} className="prose dark:prose-invert" />
              </div>
            </SectionWrapper>
          );
        }

        if (section.id === 'links' && section.kind === 'builtin' && links.length > 0) {
          return (
            <SectionWrapper previewMode={previewMode} key={section.id} className="py-6 sm:py-8">
              <div
                className="flex flex-col gap-5 min-w-0"
                data-reveal={previewMode ? undefined : ''}
              >
                <span className="text-headings [overflow-wrap:anywhere]">{section.label}</span>
                <ul className="flex flex-col gap-3">
                  {links.map((link) => {
                    const safeUrl = sanitizeHref(link.frontmatter.url);
                    if (!safeUrl) return null;
                    const isExternalHttp =
                      safeUrl.startsWith('http://') || safeUrl.startsWith('https://');
                    const isDraftItem = previewMode && draftPreviewItemId === link.id;
                    return (
                      <li
                        key={link.id}
                        data-draft-preview={isDraftItem ? 'true' : undefined}
                        className={`min-w-0 ${
                          isDraftItem
                            ? 'rounded-xl border border-dashed border-amber-500/45 bg-amber-500/[0.04] px-2.5 py-2 -mx-2.5'
                            : 'py-0.5'
                        }`}
                        data-reveal={previewMode ? undefined : 'item'}
                      >
                        <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-5 min-w-0">
                          <span className="sm:w-28 sm:shrink-0 text-sm sm:text-base text-muted-foreground min-w-0 [overflow-wrap:anywhere]">
                            {link.frontmatter.label}
                          </span>
                          <a
                            className="min-w-0 flex-1 text-headings font-medium transition-opacity duration-200 hover:opacity-75 [overflow-wrap:anywhere]"
                            rel={isExternalHttp ? 'noopener noreferrer' : undefined}
                            target={isExternalHttp ? '_blank' : undefined}
                            href={safeUrl}
                          >
                            {link.frontmatter.name}
                          </a>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </SectionWrapper>
          );
        }

        if (section.id === 'talks' && section.kind === 'builtin' && talks.length > 0) {
          return (
            <SectionWrapper previewMode={previewMode} key={section.id} className="py-5 sm:py-6">
              <div
                className="flex flex-col gap-5 min-w-0"
                data-reveal={previewMode ? undefined : ''}
              >
                <span className="text-headings [overflow-wrap:anywhere]">{section.label}</span>
                <ul className="flex flex-col gap-7 sm:gap-8">
                  {talks.map((talk) => (
                    <Talk
                      key={talk.id}
                      entry={talk}
                      draftHighlight={previewMode && draftPreviewItemId === talk.id}
                      disableReveal={previewMode}
                    />
                  ))}
                </ul>
              </div>
            </SectionWrapper>
          );
        }

        if (section.id === 'awards' && section.kind === 'builtin' && awards.length > 0) {
          return (
            <SectionWrapper previewMode={previewMode} key={section.id} className="py-5 sm:py-6">
              <div
                className="flex flex-col gap-5 min-w-0"
                data-reveal={previewMode ? undefined : ''}
              >
                <span className="text-headings [overflow-wrap:anywhere]">{section.label}</span>
                <ul className="flex flex-col gap-7 sm:gap-8">
                  {awards.map((award) => (
                    <Award
                      key={award.id}
                      entry={award}
                      draftHighlight={previewMode && draftPreviewItemId === award.id}
                      disableReveal={previewMode}
                    />
                  ))}
                </ul>
              </div>
            </SectionWrapper>
          );
        }

        if (section.id === 'jobs' && section.kind === 'builtin' && sortedJobs.length > 0) {
          return (
            <SectionWrapper previewMode={previewMode} key={section.id} className="py-5 sm:py-6">
              <div
                className="flex flex-col gap-5 min-w-0"
                data-reveal={previewMode ? undefined : ''}
              >
                <span className="text-headings [overflow-wrap:anywhere]">{section.label}</span>
                <ul className="flex flex-col gap-7 sm:gap-8">
                  {sortedJobs.map((job) => (
                    <WorkExperience
                      key={job.id}
                      entry={job}
                      draftHighlight={previewMode && draftPreviewItemId === job.id}
                      disableReveal={previewMode}
                    />
                  ))}
                </ul>
              </div>
            </SectionWrapper>
          );
        }

        if (section.id === 'edu' && section.kind === 'builtin' && edu.length > 0) {
          return (
            <SectionWrapper previewMode={previewMode} key={section.id} className="py-5 sm:py-6">
              <div
                className="flex flex-col gap-5 min-w-0"
                data-reveal={previewMode ? undefined : ''}
              >
                <span className="text-headings [overflow-wrap:anywhere]">{section.label}</span>
                <ul className="flex flex-col gap-7 sm:gap-8">
                  {edu.map((educ) => (
                    <Education
                      key={educ.id}
                      entry={educ}
                      draftHighlight={previewMode && draftPreviewItemId === educ.id}
                      disableReveal={previewMode}
                    />
                  ))}
                </ul>
              </div>
            </SectionWrapper>
          );
        }

        if (section.kind === 'custom') {
          const catEntries = applyItemOrder(
            customAll.filter((item) => item.category === section.id),
            itemOrders[`custom:${section.id}`]
          );

          if (catEntries.length === 0) return null;

          const layout = (section.layout || 'timeline') as CategoryLayout;
          const gapClass =
            layout === 'list' || layout === 'certification'
              ? 'gap-2.5'
              : layout === 'skill'
              ? 'gap-4'
              : 'gap-7 sm:gap-8';

          return (
            <SectionWrapper previewMode={previewMode} key={section.id} className="py-5 sm:py-6">
              <div
                className="flex flex-col gap-5 min-w-0"
                data-reveal={previewMode ? undefined : ''}
              >
                <span className="text-headings [overflow-wrap:anywhere]">{section.label}</span>
                <ul className={`flex flex-col ${gapClass}`}>
                  {catEntries.map((item) => (
                    <CustomEntry
                      key={item.id}
                      entry={item}
                      layout={layout}
                      section={section}
                      draftHighlight={previewMode && draftPreviewItemId === item.id}
                      disableReveal={previewMode}
                    />
                  ))}
                </ul>
              </div>
            </SectionWrapper>
          );
        }

        return null;
      })}
    </div>
  );
}
