import { createContext, useContext } from 'react';

export interface LightboxSlide {
  src: string;
  alt: string;
}

export interface LightboxContextValue {
  openLightbox: (slides: LightboxSlide[], startIndex?: number) => void;
  closeLightbox: () => void;
}

export const LightboxContext = createContext<LightboxContextValue | null>(null);

const NOOP_LIGHTBOX: LightboxContextValue = {
  openLightbox: () => {},
  closeLightbox: () => {},
};

export function useLightbox(): LightboxContextValue {
  const ctx = useContext(LightboxContext);
  return ctx ?? NOOP_LIGHTBOX;
}
