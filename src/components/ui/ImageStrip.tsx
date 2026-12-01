import { sanitizeImageSrc } from '@shared/sanitize';
import { getSafeThumbSrc } from '@shared/utils';
import type { ImageEntry } from '@shared/types';
import { useLightbox } from './lightbox-context';

interface ImageStripProps {
  images: ImageEntry[];
  fallbackAlt: string;
}

export default function ImageStrip({ images, fallbackAlt }: ImageStripProps) {
  const { openLightbox } = useLightbox();

  const safeImages = images
    .map((img) => {
      const safeSrc = sanitizeImageSrc(img.src);
      if (!safeSrc) return null;
      return {
        src: safeSrc,
        thumbSrc: img.thumbSrc ? sanitizeImageSrc(img.thumbSrc) || undefined : undefined,
        alt: img.alt || fallbackAlt,
      };
    })
    .filter((img): img is NonNullable<typeof img> => img !== null);

  if (safeImages.length === 0) return null;

  const slides = safeImages.map((img) => ({ src: img.src, alt: img.alt }));

  return (
    <div className="mt-3 max-w-full min-w-0">
      <div className="flex gap-3 overflow-x-auto pb-3 scrollbar-thin snap-x snap-mandatory">
        {safeImages.map((image, index) => (
          <button
            key={`${image.src}-${index}`}
            type="button"
            onClick={() => openLightbox(slides, index)}
            className="snap-start shrink-0 rounded-md overflow-hidden border border-border transition-transform duration-300 ease-out hover:scale-[1.03] focus:outline-none focus-visible:ring-1 focus-visible:ring-headings cursor-zoom-in"
          >
            <img
              src={getSafeThumbSrc(image)}
              alt={image.alt}
              width={160}
              height={90}
              className="object-cover h-[84px] w-[148px] sm:h-[90px] sm:w-[160px]"
              loading="lazy"
              decoding="async"
              onError={(e) => {
                const target = e.currentTarget;
                if (target.dataset.fallbackApplied) return;
                target.dataset.fallbackApplied = '1';
                target.src = image.src;
              }}
            />
          </button>
        ))}
      </div>
    </div>
  );
}
