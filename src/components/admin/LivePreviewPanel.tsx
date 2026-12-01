import { useState } from 'react';
import { Eye, EyeOff, Monitor, Smartphone } from 'lucide-react';
import type { PortfolioBundle } from '@shared/types';
import PortfolioView from '@/components/portfolio/PortfolioView';

interface LivePreviewPanelProps {
  bundle: PortfolioBundle;
  hasUnsavedChanges: boolean;
  activePage: 'home' | 'writing';
  onChangePage: (page: 'home' | 'writing') => void;
  draftPreviewItemId?: string | null;
  hiddenSectionLabel?: string | null;
  onShowHiddenSection?: () => void;
}

/**
 * Real-time public portfolio preview embedded in the Admin Dashboard.
 * Reflects draft edits (profile, about, items, active new-item drafts, categories,
 * visibility, and drag-and-drop order) immediately before they are permanently saved.
 */
export default function LivePreviewPanel({
  bundle,
  hasUnsavedChanges,
  activePage,
  onChangePage,
  draftPreviewItemId = null,
  hiddenSectionLabel = null,
  onShowHiddenSection,
}: LivePreviewPanelProps) {
  const [viewportMode, setViewportMode] = useState<'desktop' | 'mobile'>('desktop');

  return (
    <aside
      data-testid="live-preview-panel"
      aria-label="Live website preview"
      className="flex flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-sm xl:sticky xl:top-6 xl:max-h-[calc(100dvh-5.5rem)]"
    >
      {/* Preview Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-muted-foreground/10 px-3.5 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-semibold text-headings">Live Preview</span>
          <span
            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
              hasUnsavedChanges
                ? 'border-headings/30 bg-muted-foreground/20 text-headings'
                : 'border-border/80 bg-transparent text-muted-foreground'
            }`}
          >
            {hasUnsavedChanges ? 'Draft' : 'Live'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* Page Toggle: Home / Writing */}
          <div
            className="inline-flex rounded-full border border-border bg-background/70 p-0.5 text-[11px]"
            role="tablist"
            aria-label="Preview page"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activePage === 'home'}
              onClick={() => onChangePage('home')}
              className={`rounded-full px-2.5 py-0.5 font-medium transition-colors cursor-pointer ${
                activePage === 'home'
                  ? 'bg-muted-foreground/30 text-headings'
                  : 'text-muted-foreground hover:text-headings'
              }`}
            >
              Home
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activePage === 'writing'}
              onClick={() => onChangePage('writing')}
              className={`rounded-full px-2.5 py-0.5 font-medium transition-colors cursor-pointer ${
                activePage === 'writing'
                  ? 'bg-muted-foreground/30 text-headings'
                  : 'text-muted-foreground hover:text-headings'
              }`}
            >
              Writing
            </button>
          </div>

          {/* Viewport Frame Switch (Tablet/Desktop) */}
          <div className="hidden sm:inline-flex rounded-full border border-border bg-background/70 p-0.5">
            <button
              type="button"
              onClick={() => setViewportMode('desktop')}
              aria-label="Desktop preview width"
              title="Desktop width"
              className={`rounded-full p-1 transition-colors cursor-pointer ${
                viewportMode === 'desktop'
                  ? 'bg-muted-foreground/30 text-headings'
                  : 'text-muted-foreground hover:text-headings'
              }`}
            >
              <Monitor className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewportMode('mobile')}
              aria-label="Mobile preview width"
              title="Mobile width (375px)"
              className={`rounded-full p-1 transition-colors cursor-pointer ${
                viewportMode === 'mobile'
                  ? 'bg-muted-foreground/30 text-headings'
                  : 'text-muted-foreground hover:text-headings'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Optional notice when adding/editing inside a hidden homepage section */}
      {hiddenSectionLabel && activePage === 'home' && (
        <div
          data-testid="hidden-section-preview-notice"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/25 bg-amber-500/10 px-3.5 py-2 text-[11px] text-amber-700 dark:text-amber-300"
        >
          <span className="inline-flex items-center gap-1.5 min-w-0 [overflow-wrap:anywhere]">
            <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              <strong>{hiddenSectionLabel}</strong> is hidden on your homepage.
            </span>
          </span>
          {onShowHiddenSection && (
            <button
              type="button"
              onClick={onShowHiddenSection}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-500/40 bg-background/70 px-2.5 py-0.5 text-[11px] font-medium text-headings transition-colors hover:bg-background cursor-pointer"
            >
              <Eye className="h-3 w-3" aria-hidden="true" />
              <span>Show Section</span>
            </button>
          )}
        </div>
      )}

      {/* Scrollable Preview Surface */}
      <div className="flex-1 overflow-y-auto overflow-x-clip bg-muted-foreground/5 p-3 sm:p-4">
        <div
          data-preview-surface=""
          className={`mx-auto min-h-[420px] rounded-2xl border border-border/80 bg-background text-foreground shadow-sm transition-all duration-200 overflow-x-clip ${
            viewportMode === 'mobile' ? 'max-w-[375px]' : 'w-full'
          }`}
        >
          {/* Miniature Public Header Bar */}
          <div className="flex justify-center pt-4 pb-2">
            <div className="inline-flex items-center gap-1 rounded-full border border-border bg-muted-foreground/20 p-1 text-xs">
              <button
                type="button"
                onClick={() => onChangePage('home')}
                className={`rounded-full px-3.5 py-1 font-medium transition-colors cursor-pointer ${
                  activePage === 'home'
                    ? 'bg-muted-foreground/35 text-headings'
                    : 'text-foreground hover:text-headings'
                }`}
              >
                Home
              </button>
              <button
                type="button"
                onClick={() => onChangePage('writing')}
                className={`rounded-full px-3.5 py-1 font-medium transition-colors cursor-pointer ${
                  activePage === 'writing'
                    ? 'bg-muted-foreground/35 text-headings'
                    : 'text-foreground hover:text-headings'
                }`}
              >
                Writing
              </button>
            </div>
          </div>

          <PortfolioView
            bundle={bundle}
            activeView={activePage}
            previewMode
            draftPreviewItemId={draftPreviewItemId}
          />

          <footer className="px-4 pt-10 pb-8">
            <p className="text-center text-xs text-muted-foreground [overflow-wrap:anywhere]">
              &copy; {new Date().getFullYear()}. {bundle.site.author.name?.trim() || 'Portfolio'}.
            </p>
          </footer>
        </div>
      </div>
    </aside>
  );
}
