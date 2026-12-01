import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Link2 } from 'lucide-react';
import { sanitizeHref } from '@shared/sanitize';
import { formatUrlDomain } from '@shared/utils';

export interface LinkEntry {
  label: string;
  url: string;
}

interface LinkPopoverProps {
  links: LinkEntry[];
}

const VIEWPORT_PADDING = 12;

/**
 * Accessible link popover that:
 * - Sanitizes every URL against javascript:/data: injection (fixes S3)
 * - Clamps horizontal placement against BOTH left and right viewport edges on open & resize (fixes B2)
 * - Cleans up all listeners on close/unmount (fixes B2)
 */
export default function LinkPopover({ links }: LinkPopoverProps) {
  const safeLinks = useMemo(
    () =>
      links
        .map((item) => {
          const safeUrl = sanitizeHref(item.url);
          if (!safeUrl) return null;
          return {
            label: item.label?.trim() || formatUrlDomain(safeUrl),
            url: safeUrl,
          };
        })
        .filter((item): item is LinkEntry => item !== null),
    [links]
  );

  const [open, setOpen] = useState(false);
  const [shiftX, setShiftX] = useState(0);
  const rootRef = useRef<HTMLSpanElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const reposition = useCallback(() => {
    const panel = panelRef.current;
    const trigger = rootRef.current;
    if (!panel || !trigger) return;

    const triggerRect = trigger.getBoundingClientRect();
    const panelWidth = panel.offsetWidth || 220;
    const viewportW = window.innerWidth || document.documentElement.clientWidth;

    let desiredLeft = triggerRect.left;
    if (desiredLeft + panelWidth > viewportW - VIEWPORT_PADDING) {
      desiredLeft = viewportW - VIEWPORT_PADDING - panelWidth;
    }
    if (desiredLeft < VIEWPORT_PADDING) {
      desiredLeft = VIEWPORT_PADDING;
    }

    setShiftX(Math.round(desiredLeft - triggerRect.left));
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setShiftX(0);
      return;
    }
    reposition();
  }, [open, reposition]);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    const onViewportChange = () => reposition();

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, { passive: true });

    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange);
    };
  }, [open, reposition]);

  if (safeLinks.length === 0) return null;

  return (
    <span ref={rootRef} className="relative inline-flex items-center align-middle">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Show ${safeLinks.length} link${safeLinks.length > 1 ? 's' : ''}`}
        title="View links"
        className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-border/70 bg-muted-foreground/15 text-muted-foreground transition-colors duration-200 hover:border-headings/50 hover:bg-muted-foreground/25 hover:text-headings focus:outline-none focus-visible:ring-1 focus-visible:ring-headings cursor-pointer"
      >
        <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      {open && (
        <div
          ref={panelRef}
          role="menu"
          style={{ left: `${shiftX}px` }}
          className="link-popover-panel absolute top-full mt-2 z-30 min-w-[215px] max-w-[min(290px,calc(100vw-24px))] rounded-xl border border-border bg-background/95 p-1.5 shadow-lg backdrop-blur-md"
        >
          <ul className="flex flex-col gap-0.5">
            {safeLinks.map((item, idx) => {
              const isExternalHttp =
                item.url.startsWith('http://') || item.url.startsWith('https://');
              return (
                <li key={`${item.url}-${idx}`}>
                  <a
                    href={item.url}
                    target={isExternalHttp ? '_blank' : undefined}
                    rel={isExternalHttp ? 'noopener noreferrer' : undefined}
                    role="menuitem"
                    onClick={() => setOpen(false)}
                    className="flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-xs transition-colors hover:bg-muted-foreground/15"
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate font-medium text-headings">{item.label}</span>
                      <span className="truncate text-[11px] text-muted-foreground">
                        {formatUrlDomain(item.url)}
                      </span>
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </span>
  );
}
