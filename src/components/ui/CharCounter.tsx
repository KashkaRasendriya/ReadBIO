interface CharCounterProps {
  current: number;
  max: number;
  id?: string;
  className?: string;
}

/**
 * Real-time character counter badge showing current length against proportional maxLength.
 */
export default function CharCounter({ current, max, id, className = '' }: CharCounterProps) {
  const ratio = max > 0 ? current / max : 0;
  const toneClass =
    current >= max
      ? 'text-red-500 font-medium'
      : ratio >= 0.85
      ? 'text-amber-600 dark:text-amber-400 font-medium'
      : 'text-muted-foreground';

  return (
    <span
      id={id}
      className={`shrink-0 text-[11px] tabular-nums select-none ${toneClass} ${className}`.trim()}
      aria-label={`${current} of ${max} characters`}
    >
      {current} / {max}
    </span>
  );
}
