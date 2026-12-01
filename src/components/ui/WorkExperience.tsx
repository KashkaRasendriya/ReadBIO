import { MapPin } from 'lucide-react';
import type { ContentItemRecord, ImageEntry } from '@shared/types';
import { formatPeriodRange, normalizeItemLinks } from '@shared/utils';
import ImageStrip from './ImageStrip';
import LinkPopover from './LinkPopover';
import SafeMarkdown from './SafeMarkdown';

interface WorkExperienceProps {
  entry: ContentItemRecord;
  draftHighlight?: boolean;
  disableReveal?: boolean;
}

export default function WorkExperience({
  entry,
  draftHighlight = false,
  disableReveal = false,
}: WorkExperienceProps) {
  const data = entry.frontmatter || {};
  const itemLinks = normalizeItemLinks(data);
  const images: ImageEntry[] = Array.isArray(data.images) ? data.images : [];
  const period = formatPeriodRange(data.from, data.to);

  return (
    <li
      data-draft-preview={draftHighlight ? 'true' : undefined}
      className={`min-w-0 ${
        draftHighlight
          ? 'rounded-xl border border-dashed border-amber-500/45 bg-amber-500/[0.04] px-2.5 py-2 -mx-2.5'
          : 'py-0.5'
      }`}
      data-reveal={disableReveal ? undefined : 'item'}
    >
      <div className="flex flex-col gap-1.5 sm:flex-row sm:gap-5 min-w-0">
        {period && (
          <div className="relative sm:w-28 sm:shrink-0 min-w-0">
            <span className="text-muted-foreground text-xs sm:text-sm [overflow-wrap:anywhere]">
              {period}
            </span>
          </div>
        )}
        <div className="flex flex-col gap-2.5 sm:gap-3 flex-1 min-w-0">
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
              <span className="text-headings font-medium min-w-0 max-w-full [overflow-wrap:anywhere]">
                {data.title}
              </span>
              <LinkPopover links={itemLinks} />
            </div>
            {(data.company || data.location) && (
              <div className="flex items-center gap-1.5 flex-wrap text-foreground text-sm min-w-0">
                {data.company && (
                  <span className="min-w-0 max-w-full [overflow-wrap:anywhere]">
                    {data.company}
                  </span>
                )}
                {data.company && data.location && (
                  <span className="text-muted-foreground/60" aria-hidden="true">
                    &middot;
                  </span>
                )}
                {data.location && (
                  <span className="inline-flex items-center gap-1 text-muted-foreground min-w-0 max-w-full">
                    <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 [overflow-wrap:anywhere]">{data.location}</span>
                  </span>
                )}
              </div>
            )}
          </div>

          <SafeMarkdown content={entry.body} className="prose dark:prose-invert prose-sm" />
          <ImageStrip images={images} fallbackAlt={`${data.title || 'Experience'} image`} />
        </div>
      </div>
    </li>
  );
}
