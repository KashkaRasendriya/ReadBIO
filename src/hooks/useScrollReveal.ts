import { useEffect, type RefObject } from 'react';

/**
 * Observes `[data-reveal]` elements inside a container and reveals them with smooth
 * GPU-composited transitions, cleaning up IntersectionObserver, timers, and RAFs on unmount (fixes B1).
 */
export function useScrollReveal(
  containerRef: RefObject<HTMLElement | null>,
  depsKey: string | number
): void {
  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;

    const targets = Array.from(root.querySelectorAll<HTMLElement>('[data-reveal]'));
    if (!targets.length) return;

    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion || typeof IntersectionObserver === 'undefined') {
      targets.forEach((el) => el.classList.add('is-revealed'));
      return;
    }

    const revealElement = (el: HTMLElement, delayMs = 0) => {
      if (el.classList.contains('is-revealed')) return;
      if (delayMs > 0) {
        el.style.setProperty('--reveal-delay', `${delayMs}ms`);
      }
      el.classList.add('is-revealed');
    };

    const rafIds: number[] = [];
    const viewportH = window.innerHeight || document.documentElement.clientHeight;
    let heroIndex = 0;

    targets.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (el.dataset.reveal === 'hero') {
        const delay = heroIndex * 90;
        heroIndex++;
        rafIds.push(window.requestAnimationFrame(() => revealElement(el, delay)));
      } else if (rect.top < viewportH * 0.92) {
        rafIds.push(window.requestAnimationFrame(() => revealElement(el, 60)));
      }
    });

    const observer = new IntersectionObserver(
      (entries) => {
        let batchIndex = 0;
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const el = entry.target as HTMLElement;
          const delay = el.dataset.reveal === 'item' ? Math.min(batchIndex * 70, 280) : 0;
          batchIndex++;
          revealElement(el, delay);
          observer.unobserve(el);
        });
      },
      {
        threshold: 0,
        rootMargin: '0px 0px 40px 0px',
      }
    );

    targets.forEach((el) => {
      if (!el.classList.contains('is-revealed')) {
        observer.observe(el);
      }
    });

    const timerId = window.setTimeout(() => {
      const vh = window.innerHeight || document.documentElement.clientHeight;
      targets.forEach((el) => {
        if (el.classList.contains('is-revealed')) return;
        const r = el.getBoundingClientRect();
        if (r.top < vh && r.bottom > 0) {
          revealElement(el, 0);
          observer.unobserve(el);
        }
      });
    }, 350);

    return () => {
      observer.disconnect();
      window.clearTimeout(timerId);
      rafIds.forEach((id) => window.cancelAnimationFrame(id));
    };
  }, [containerRef, depsKey]);
}
