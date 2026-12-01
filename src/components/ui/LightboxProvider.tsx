import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { sanitizeImageSrc } from '@shared/sanitize';
import { LightboxContext, type LightboxSlide } from './lightbox-context';

export function LightboxProvider({ children }: { children: ReactNode }) {
  const [slides, setSlides] = useState<LightboxSlide[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const closeLightbox = useCallback(() => {
    setIsOpen(false);
    setSlides([]);
    setCurrentIndex(0);
  }, []);

  const openLightbox = useCallback((nextSlides: LightboxSlide[], startIndex = 0) => {
    const cleanSlides = nextSlides
      .map((s) => ({ src: sanitizeImageSrc(s.src) || '', alt: s.alt || '' }))
      .filter((s) => Boolean(s.src));
    if (cleanSlides.length === 0) return;

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const bounded = ((startIndex % cleanSlides.length) + cleanSlides.length) % cleanSlides.length;
    setSlides(cleanSlides);
    setCurrentIndex(bounded);
    setIsOpen(true);
  }, []);

  const step = useCallback(
    (delta: number) => {
      setCurrentIndex((prev) => {
        if (slides.length <= 1) return 0;
        return (prev + delta + slides.length) % slides.length;
      });
    },
    [slides.length]
  );

  useEffect(() => {
    if (!isOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeLightbox();
      } else if (e.key === 'ArrowLeft' && slides.length > 1) {
        step(-1);
      } else if (e.key === 'ArrowRight' && slides.length > 1) {
        step(1);
      }
    };

    const handlePopState = () => {
      closeLightbox();
    };

    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('popstate', handlePopState);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('popstate', handlePopState);
      document.body.style.overflow = prevOverflow;
      previousFocusRef.current?.focus?.();
    };
  }, [isOpen, slides.length, closeLightbox, step]);

  const activeSlide = slides[currentIndex];

  return (
    <LightboxContext.Provider value={{ openLightbox, closeLightbox }}>
      {children}
      {isOpen &&
        activeSlide &&
        createPortal(
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Image preview"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeLightbox();
            }}
          >
            <button
              ref={closeButtonRef}
              type="button"
              onClick={closeLightbox}
              className="absolute top-4 right-4 z-50 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-2xl text-white transition-all duration-200 hover:scale-110 hover:bg-white/20 cursor-pointer"
              aria-label="Close lightbox"
            >
              &times;
            </button>

            <div className="relative flex max-h-[90dvh] w-full max-w-4xl flex-col items-center min-w-0">
              <div className="lightbox-content relative flex w-full items-center justify-center">
                <img
                  key={`${activeSlide.src}-${currentIndex}`}
                  src={activeSlide.src}
                  alt={activeSlide.alt}
                  className="max-h-[75dvh] w-auto max-w-full rounded-lg object-contain shadow-2xl"
                />
              </div>

              {activeSlide.alt && (
                <div className="mt-3 max-w-full px-2 text-center text-sm text-white/90 [overflow-wrap:anywhere]">
                  {activeSlide.alt}
                </div>
              )}

              {slides.length > 1 && (
                <div className="mt-4 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => step(-1)}
                    className="rounded-full bg-white/15 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-white/25 cursor-pointer"
                  >
                    &lsaquo; Prev
                  </button>
                  <span className="text-xs text-white/70 tabular-nums">
                    {currentIndex + 1} / {slides.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => step(1)}
                    className="rounded-full bg-white/15 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-white/25 cursor-pointer"
                  >
                    Next &rsaquo;
                  </button>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </LightboxContext.Provider>
  );
}
