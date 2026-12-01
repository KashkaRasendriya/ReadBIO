import { Fragment } from 'react';
import { Image as ImageIcon, MapPin } from 'lucide-react';
import { getResolvedCategorySchema, readEntryFieldValue } from '@shared/presets';
import { sanitizeHref, sanitizeImageSrc } from '@shared/sanitize';
import type { CategoryLayout, CategorySection, ContentItemRecord, ImageEntry } from '@shared/types';
import { normalizeItemLinks } from '@shared/utils';
import ImageStrip from './ImageStrip';
import { useLightbox } from './lightbox-context';
import LinkPopover from './LinkPopover';
import SafeMarkdown from './SafeMarkdown';

interface CustomEntryProps {
  entry: ContentItemRecord;
  layout?: CategoryLayout;
  section?: CategorySection;
  draftHighlight?: boolean;
  disableReveal?: boolean;
}

function ImageIconTrigger({
  images,
  title,
  kindLabel,
}: {
  images: ImageEntry[];
  title: string;
  kindLabel: string;
}) {
  const { openLightbox } = useLightbox();
  const slides = images
    .map((img) => {
      const safe = sanitizeImageSrc(img.src);
      if (!safe) return null;
      return { src: safe, alt: img.alt || `${title} ${kindLabel}` };
    })
    .filter((s): s is { src: string; alt: string } => s !== null);

  if (slides.length === 0) return null;

  return (
    <button
      type="button"
      onClick={() => openLightbox(slides, 0)}
      className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-border/70 bg-muted-foreground/15 text-muted-foreground transition-colors duration-200 hover:border-headings/50 hover:bg-muted-foreground/25 hover:text-headings focus:outline-none focus-visible:ring-1 focus-visible:ring-headings cursor-pointer"
      aria-label={`View ${kindLabel} for ${title}`}
      title={
        slides.length > 1
          ? `View ${kindLabel} (${slides.length} images)`
          : `View ${kindLabel}`
      }
    >
      <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  );
}

export default function CustomEntry({
  entry,
  layout = 'timeline',
  section,
  draftHighlight = false,
  disableReveal = false,
}: CustomEntryProps) {
  const draftLiClass = draftHighlight
    ? 'rounded-xl border border-dashed border-amber-500/45 bg-amber-500/[0.04] px-2.5 py-2 -mx-2.5'
    : 'py-0.5';
  const draftCertLiClass = draftHighlight
    ? 'rounded-xl border border-dashed border-amber-500/45 bg-amber-500/[0.04] px-2.5 py-2 -mx-2.5'
    : 'py-1';
  const data = entry.frontmatter || {};
  const itemLinks = normalizeItemLinks(data);
  const images: ImageEntry[] = Array.isArray(data.images) ? data.images : [];
  const proficiency =
    typeof data.proficiency === 'number'
      ? Math.max(0, Math.min(100, data.proficiency))
      : undefined;
  const techStack: string[] = Array.isArray(data.techStack)
    ? data.techStack.filter(Boolean)
    : [];

  const useCustomSchema = Array.isArray(section?.fields);
  const schema = useCustomSchema ? getResolvedCategorySchema(section) : null;

  if (useCustomSchema && schema) {
    const leftFields = schema.fields
      .filter((f) => (f.placement || 'inline') === 'left')
      .map((f) => ({ def: f, val: readEntryFieldValue(data, f.key) }))
      .filter((x) => x.val !== undefined && x.val !== '');

    const inlineFields = schema.fields
      .filter((f) => f.placement === 'inline')
      .map((f) => ({ def: f, val: readEntryFieldValue(data, f.key) }))
      .filter((x) => x.val !== undefined && x.val !== '');

    const badgeChips = schema.fields
      .filter((f) => f.placement === 'badge')
      .flatMap((f) => {
        const val = readEntryFieldValue(data, f.key);
        if (val === undefined || val === '') return [];
        if (Array.isArray(val)) return val.map((v) => String(v)).filter(Boolean);
        return [f.showLabelOnSite ? `${f.label}: ${val}` : String(val)];
      });

    const barFields = schema.fields
      .filter((f) => f.placement === 'bar' || f.type === 'slider')
      .map((f) => ({ def: f, val: Number(readEntryFieldValue(data, f.key)) }))
      .filter((x) => !Number.isNaN(x.val));

    const bodyFields = schema.fields
      .filter((f) => f.placement === 'body' && f.type !== 'slider')
      .map((f) => ({ def: f, val: readEntryFieldValue(data, f.key) }))
      .filter((x) => x.val !== undefined && x.val !== '');

    return (
      <li
        data-draft-preview={draftHighlight ? 'true' : undefined}
        className={`min-w-0 ${draftLiClass}`}
        data-reveal={disableReveal ? undefined : 'item'}
      >
        <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:gap-5 min-w-0">
          {leftFields.length > 0 && (
            <div className="relative sm:w-28 sm:shrink-0 flex flex-col pt-0.5 min-w-0">
              {leftFields.map((item, idx) => (
                <span
                  key={item.def.key}
                  className={`[overflow-wrap:anywhere] ${
                    idx === 0
                      ? 'text-muted-foreground text-xs sm:text-sm'
                      : 'text-muted-foreground/75 text-xs'
                  }`}
                >
                  {item.def.showLabelOnSite
                    ? `${item.def.label}: ${item.val}`
                    : String(item.val)}
                </span>
              ))}
            </div>
          )}

          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex flex-col gap-0.5 min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                <span className="text-headings font-medium leading-snug min-w-0 max-w-full [overflow-wrap:anywhere]">
                  {data.title}
                </span>
                {schema.enableLinks && <LinkPopover links={itemLinks} />}
                {schema.enableImages && schema.imagesDisplay === 'icon' && (
                  <ImageIconTrigger
                    images={images}
                    title={String(data.title || 'Item')}
                    kindLabel={schema.layout === 'certification' ? 'certificate' : 'image'}
                  />
                )}
              </div>

              {inlineFields.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-foreground min-w-0">
                  {inlineFields.map((item, idx) => {
                    const safeFieldHref =
                      item.def.type === 'url' ? sanitizeHref(String(item.val)) : null;
                    const isExternalFieldUrl = Boolean(
                      safeFieldHref &&
                        (safeFieldHref.startsWith('http://') ||
                          safeFieldHref.startsWith('https://'))
                    );

                    return (
                      <Fragment key={item.def.key}>
                        {idx > 0 && (
                          <span className="text-muted-foreground/60" aria-hidden="true">
                            &middot;
                          </span>
                        )}
                        {item.def.key === 'location' && !item.def.showLabelOnSite ? (
                          <span className="inline-flex items-center gap-1 text-muted-foreground min-w-0 max-w-full">
                            <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span className="min-w-0 [overflow-wrap:anywhere]">
                              {String(item.val)}
                            </span>
                          </span>
                        ) : item.def.type === 'url' && safeFieldHref ? (
                          <a
                            href={safeFieldHref}
                            target={isExternalFieldUrl ? '_blank' : undefined}
                            rel={isExternalFieldUrl ? 'noopener noreferrer' : undefined}
                            className="min-w-0 max-w-full underline text-muted-foreground hover:text-headings transition-colors [overflow-wrap:anywhere]"
                          >
                            {item.def.showLabelOnSite
                              ? `${item.def.label}: ${item.val}`
                              : String(item.val)}
                          </a>
                        ) : (
                          <span
                            className={`min-w-0 max-w-full [overflow-wrap:anywhere] ${
                              item.def.key === 'credentialId'
                                ? 'font-mono text-xs text-muted-foreground'
                                : ''
                            }`}
                          >
                            {item.def.showLabelOnSite
                              ? `${item.def.label}: ${item.val}`
                              : String(item.val)}
                          </span>
                        )}
                      </Fragment>
                    );
                  })}
                </div>
              )}
            </div>

            {barFields.length > 0 && (
              <div className="flex flex-col gap-2 min-w-0">
                {barFields.map((bar) => {
                  const clamped = Math.max(0, Math.min(100, bar.val));
                  return (
                    <div key={bar.def.key} className="flex flex-col gap-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground min-w-0">
                        <span className="min-w-0 [overflow-wrap:anywhere]">{bar.def.label}</span>
                        <span className="shrink-0 tabular-nums font-medium">{clamped}%</span>
                      </div>
                      <div
                        className="h-1.5 w-full rounded-full bg-muted-foreground/20 overflow-hidden"
                        role="progressbar"
                        aria-valuenow={clamped}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${data.title} ${bar.def.label}`}
                      >
                        <div
                          className="h-full rounded-full bg-headings transition-all duration-700 ease-out"
                          style={{ width: `${clamped}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {badgeChips.length > 0 && (
              <div className="flex flex-wrap gap-1.5 min-w-0">
                {badgeChips.map((chip, idx) => (
                  <span
                    key={`${chip}-${idx}`}
                    className="max-w-full rounded-full border border-border/70 bg-muted-foreground/15 px-2.5 py-0.5 text-xs text-foreground [overflow-wrap:anywhere]"
                  >
                    {chip}
                  </span>
                ))}
              </div>
            )}

            {bodyFields.length > 0 && (
              <div className="flex flex-col gap-1 text-xs text-muted-foreground min-w-0">
                {bodyFields.map((item) => (
                  <div key={item.def.key} className="min-w-0 [overflow-wrap:anywhere]">
                    {item.def.showLabelOnSite ? (
                      <>
                        <span className="font-medium text-foreground">{item.def.label}: </span>
                        <span>
                          {Array.isArray(item.val) ? item.val.join(', ') : String(item.val)}
                        </span>
                      </>
                    ) : (
                      <span>
                        {Array.isArray(item.val) ? item.val.join(', ') : String(item.val)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}

            {schema.enableBody && (
              <SafeMarkdown content={entry.body} className="prose dark:prose-invert prose-sm" />
            )}

            {schema.enableImages && schema.imagesDisplay !== 'icon' && (
              <ImageStrip images={images} fallbackAlt={`${data.title || 'Item'} image`} />
            )}
          </div>
        </div>
      </li>
    );
  }

  if (layout === 'list') {
    const leftMeta = String(data.meta ?? '').trim();
    return (
      <li
        data-draft-preview={draftHighlight ? 'true' : undefined}
        className={`min-w-0 ${draftLiClass}`}
        data-reveal={disableReveal ? undefined : 'item'}
      >
        <div className="flex flex-col gap-1 sm:flex-row sm:gap-5 min-w-0">
          {leftMeta && (
            <span className="sm:w-28 sm:shrink-0 text-muted-foreground text-xs sm:text-sm min-w-0 [overflow-wrap:anywhere]">
              {leftMeta}
            </span>
          )}
          <div className="flex flex-col gap-1.5 flex-1 min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
              <span className="text-headings font-medium min-w-0 max-w-full [overflow-wrap:anywhere]">
                {data.title}
              </span>
              <LinkPopover links={itemLinks} />
            </div>
            {(data.subtitle || data.location) && (
              <div className="flex items-center gap-1.5 flex-wrap text-foreground text-sm min-w-0">
                {data.subtitle && (
                  <span className="min-w-0 max-w-full [overflow-wrap:anywhere]">
                    {data.subtitle}
                  </span>
                )}
                {data.subtitle && data.location && (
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
            <SafeMarkdown content={entry.body} className="prose dark:prose-invert prose-sm" />
          </div>
        </div>
      </li>
    );
  }

  if (layout === 'skill') {
    const leftGroup = String(data.skillGroup || data.meta || '').trim();
    return (
      <li
        data-draft-preview={draftHighlight ? 'true' : undefined}
        className={`min-w-0 ${draftLiClass}`}
        data-reveal={disableReveal ? undefined : 'item'}
      >
        <div className="flex flex-col gap-1.5 sm:flex-row sm:gap-5 min-w-0">
          {leftGroup && (
            <div className="relative sm:w-28 sm:shrink-0 min-w-0">
              <span className="text-muted-foreground text-xs sm:text-sm [overflow-wrap:anywhere]">
                {leftGroup}
              </span>
            </div>
          )}
          <div className="flex flex-col gap-2 flex-1 min-w-0">
            <div className="flex items-center justify-between gap-3 min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                <span className="text-headings font-medium min-w-0 max-w-full [overflow-wrap:anywhere]">
                  {data.title}
                </span>
                <LinkPopover links={itemLinks} />
              </div>
              {proficiency !== undefined && (
                <span className="shrink-0 text-xs font-medium text-muted-foreground tabular-nums">
                  {proficiency}%
                </span>
              )}
            </div>

            {proficiency !== undefined && (
              <div
                className="h-1.5 w-full rounded-full bg-muted-foreground/20 overflow-hidden"
                role="progressbar"
                aria-valuenow={proficiency}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`${data.title} proficiency`}
              >
                <div
                  className="h-full rounded-full bg-headings transition-all duration-700 ease-out"
                  style={{ width: `${proficiency}%` }}
                />
              </div>
            )}

            <SafeMarkdown content={entry.body} className="prose dark:prose-invert prose-sm" />
          </div>
        </div>
      </li>
    );
  }

  if (layout === 'certification') {
    const certIssue = String(data.issueDate || data.meta || '').trim();
    const certExpiry = String(data.expiryDate || '').trim();
    return (
      <li
        data-draft-preview={draftHighlight ? 'true' : undefined}
        className={`min-w-0 ${draftCertLiClass}`}
        data-reveal={disableReveal ? undefined : 'item'}
      >
        <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:gap-5 min-w-0">
          {(certIssue || certExpiry) && (
            <div className="relative sm:w-28 sm:shrink-0 flex flex-col pt-0.5 min-w-0">
              {certIssue && (
                <span className="text-muted-foreground text-xs sm:text-sm [overflow-wrap:anywhere]">
                  {certIssue}
                </span>
              )}
              {certExpiry && (
                <span className="text-muted-foreground/75 text-[11px] [overflow-wrap:anywhere]">
                  Exp. {certExpiry}
                </span>
              )}
            </div>
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
              <span className="text-headings font-medium leading-snug min-w-0 max-w-full [overflow-wrap:anywhere]">
                {data.title}
              </span>
              <LinkPopover links={itemLinks} />
              <ImageIconTrigger
                images={images}
                title={String(data.title || 'Certificate')}
                kindLabel="certificate"
              />
            </div>
            {(data.issuer || data.subtitle || data.credentialId) && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground min-w-0">
                {(data.issuer || data.subtitle) && (
                  <span className="min-w-0 max-w-full [overflow-wrap:anywhere]">
                    {data.issuer || data.subtitle}
                  </span>
                )}
                {(data.issuer || data.subtitle) && data.credentialId && (
                  <span className="text-muted-foreground/60" aria-hidden="true">
                    &middot;
                  </span>
                )}
                {data.credentialId && (
                  <span className="font-mono text-[11px] text-muted-foreground/90 min-w-0 max-w-full [overflow-wrap:anywhere]">
                    ID: {data.credentialId}
                  </span>
                )}
              </div>
            )}
            <SafeMarkdown content={entry.body} className="prose dark:prose-invert prose-sm mt-1" />
          </div>
        </div>
      </li>
    );
  }

  // Default: timeline / project
  const timelineMeta = String(data.meta ?? '').trim();
  return (
    <li
      data-draft-preview={draftHighlight ? 'true' : undefined}
      className={`min-w-0 ${draftLiClass}`}
      data-reveal={disableReveal ? undefined : 'item'}
    >
      <div className="flex flex-col gap-1.5 sm:flex-row sm:gap-5 min-w-0">
        {timelineMeta && (
          <div className="relative sm:w-28 sm:shrink-0 min-w-0">
            <span className="text-muted-foreground text-xs sm:text-sm [overflow-wrap:anywhere]">
              {timelineMeta}
            </span>
          </div>
        )}
        <div className="flex flex-col gap-2.5 sm:gap-3 flex-1 min-w-0">
          <div className="flex flex-col gap-0.5 min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
              <span className="text-headings font-medium min-w-0 max-w-full [overflow-wrap:anywhere]">
                {data.title}
              </span>
              <LinkPopover links={itemLinks} />
            </div>
            {(data.role || data.subtitle || data.location) && (
              <div className="flex items-center gap-1.5 flex-wrap text-foreground text-sm min-w-0">
                {(data.role || data.subtitle) && (
                  <span className="min-w-0 max-w-full [overflow-wrap:anywhere]">
                    {data.role || data.subtitle}
                  </span>
                )}
                {(data.role || data.subtitle) && data.location && (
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

          {techStack.length > 0 && (
            <div className="flex flex-wrap gap-1.5 min-w-0">
              {techStack.map((tech, idx) => (
                <span
                  key={`${tech}-${idx}`}
                  className="max-w-full rounded-full border border-border/70 bg-muted-foreground/15 px-2.5 py-0.5 text-xs text-foreground [overflow-wrap:anywhere]"
                >
                  {tech}
                </span>
              ))}
            </div>
          )}

          <SafeMarkdown content={entry.body} className="prose dark:prose-invert prose-sm" />
          <ImageStrip images={images} fallbackAlt={`${data.title || 'Project'} image`} />
        </div>
      </div>
    </li>
  );
}
