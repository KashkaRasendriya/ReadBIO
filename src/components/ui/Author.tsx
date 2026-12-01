import { MapPin } from 'lucide-react';
import { DEFAULT_AVATAR_PATH } from '@shared/defaults';
import { sanitizeImageSrc } from '@shared/sanitize';
import type { AuthorInfo } from '@shared/types';

export default function Author({ avatar, name, headline, location, pronouns }: AuthorInfo) {
  const avatarSrc = sanitizeImageSrc(avatar) || DEFAULT_AVATAR_PATH;

  return (
    <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
      <div className="relative rounded-full shrink-0 overflow-hidden w-16 h-16 sm:w-[92px] sm:h-[92px] bg-muted-foreground/15">
        <img
          key={avatarSrc}
          loading="eager"
          src={avatarSrc}
          alt={name || 'Profile avatar'}
          width={92}
          height={92}
          className="rounded-full object-cover w-full h-full"
          onError={(e) => {
            const img = e.currentTarget;
            if (img.dataset.fallbackApplied) return;
            img.dataset.fallbackApplied = '1';
            img.src = DEFAULT_AVATAR_PATH;
          }}
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-col gap-0.5 min-w-0">
          <h1 className="text-lg sm:text-xl font-semibold text-headings leading-tight [overflow-wrap:anywhere]">
            {name || 'Your Name'}
          </h1>
          {(headline || pronouns) && (
            <p className="text-sm sm:text-base text-foreground leading-tight [overflow-wrap:anywhere]">
              {headline}
              {pronouns ? `${headline ? ', ' : ''}${pronouns}` : ''}
            </p>
          )}
        </div>
        {location && (
          <span className="inline-flex items-center gap-1.5 text-foreground text-xs sm:text-sm bg-muted-foreground/25 border border-border/60 px-2.5 py-1 rounded-full w-fit max-w-full leading-snug">
            <MapPin className="w-3.5 h-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{location}</span>
          </span>
        )}
      </div>
    </div>
  );
}
