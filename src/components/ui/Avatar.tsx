import { DEFAULT_AVATAR_PATH } from '@shared/defaults';
import { sanitizeImageSrc } from '@shared/sanitize';

interface AvatarProps {
  className?: string;
  src?: string;
  alt?: string;
}

export default function Avatar({ className = '', src, alt = 'Author avatar' }: AvatarProps) {
  const safeSrc = sanitizeImageSrc(src) || DEFAULT_AVATAR_PATH;

  return (
    <div
      className={`relative rounded-full shrink-0 overflow-hidden w-12 h-12 bg-muted-foreground/15 ${className}`.trim()}
    >
      <img
        key={safeSrc}
        loading="eager"
        src={safeSrc}
        alt={alt}
        width={52}
        height={52}
        className="object-cover w-full h-full"
        onError={(e) => {
          const img = e.currentTarget;
          if (img.dataset.fallbackApplied) return;
          img.dataset.fallbackApplied = '1';
          img.src = DEFAULT_AVATAR_PATH;
        }}
      />
    </div>
  );
}
