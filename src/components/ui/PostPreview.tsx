import { Link } from 'react-router-dom';
import type { ContentItemRecord } from '@shared/types';
import { formatDate, getReadingTimeText } from '@shared/utils';

interface PostPreviewProps {
  entry: ContentItemRecord;
  disableNavigation?: boolean;
  draftHighlight?: boolean;
  disableReveal?: boolean;
}

export default function PostPreview({
  entry,
  disableNavigation = false,
  draftHighlight = false,
  disableReveal = false,
}: PostPreviewProps) {
  const data = entry.frontmatter || {};
  const minutesRead = getReadingTimeText(entry.body);
  const formattedDate = formatDate(data.date);

  const content = (
    <div className="flex flex-col min-w-0">
      <span className="text-headings font-medium [overflow-wrap:anywhere]">{data.title}</span>
      {data.seo?.description && (
        <span className="text-foreground text-sm line-clamp-2 [overflow-wrap:anywhere]">
          {data.seo.description}
        </span>
      )}
      <span className="text-muted-foreground text-xs mt-0.5">{minutesRead}</span>
    </div>
  );

  return (
    <li
      data-draft-preview={draftHighlight ? 'true' : undefined}
      className={`min-w-0 ${
        draftHighlight
          ? 'rounded-xl border border-dashed border-amber-500/45 bg-amber-500/[0.04] px-2.5 py-2 -mx-2.5'
          : 'py-2'
      }`}
      data-reveal={disableReveal ? undefined : 'item'}
    >
      <div className="flex flex-col gap-1 sm:flex-row sm:gap-5 min-w-0">
        {formattedDate && (
          <div className="relative sm:w-28 sm:shrink-0 min-w-0">
            <span className="text-muted-foreground text-xs sm:text-sm [overflow-wrap:anywhere]">
              {formattedDate}
            </span>
          </div>
        )}
        {disableNavigation ? (
          <div className="flex min-w-0 flex-1 flex-col gap-1">{content}</div>
        ) : (
          <Link
            to={`/writing/${encodeURIComponent(entry.id)}`}
            className="flex min-w-0 flex-1 flex-col gap-1 transition-opacity duration-200 hover:opacity-80"
          >
            {content}
          </Link>
        )}
      </div>
    </li>
  );
}
