import { sanitizeHref, sanitizeImageSrc } from './sanitize.js';
import type { ImageEntry } from './types.js';

/**
 * Safely formats a Date or date-like string without ever throwing RangeError (fixes B10).
 */
export function formatDate(date: Date | string | number | null | undefined): string {
  if (date === null || date === undefined || date === '') return '';
  const parsed = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(parsed.getTime())) {
    return typeof date === 'string' ? date.trim() : '';
  }

  const formatter = new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });

  return formatter.format(parsed);
}

export function formatDateForInput(value: unknown): string {
  if (!value) return new Date().toISOString().slice(0, 10);
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  const str = String(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

/**
 * Formats an optional start/end period cleanly without dangling separators.
 * Supports flexible strings like "12 Jan 2025", "Agu 2024 - Des 2025", "2025 - Now", or empty.
 */
export function formatPeriodRange(
  from?: string | number | null,
  to?: string | number | null
): string {
  const start = from !== undefined && from !== null ? String(from).trim() : '';
  const end = to !== undefined && to !== null ? String(to).trim() : '';
  if (start && end) return `${start} - ${end}`;
  return start || end || '';
}

export function formatSinglePeriod(value?: string | number | null): string {
  if (value === undefined || value === null) return '';
  return String(value).trim();
}

export const MONTH_OPTIONS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export type MonthAbbr = (typeof MONTH_OPTIONS)[number];

export interface DatePart {
  year: string;
  month: string;
  day: string;
}

export interface DatePeriodValue {
  start: DatePart;
  end: DatePart;
  isPresent: boolean;
}

export function createEmptyDatePart(): DatePart {
  return { year: '', month: '', day: '' };
}

export function createEmptyDatePeriod(): DatePeriodValue {
  return {
    start: createEmptyDatePart(),
    end: createEmptyDatePart(),
    isPresent: false,
  };
}

export function isDatePartEmpty(part: DatePart): boolean {
  return !part.year.trim() && !part.month.trim() && !part.day.trim();
}

export function isDatePeriodEmpty(period: DatePeriodValue): boolean {
  return isDatePartEmpty(period.start) && !period.isPresent && isDatePartEmpty(period.end);
}

const MONTH_ALIAS_MAP: Record<string, MonthAbbr> = {
  jan: 'Jan',
  january: 'Jan',
  januari: 'Jan',
  feb: 'Feb',
  february: 'Feb',
  februari: 'Feb',
  mar: 'Mar',
  march: 'Mar',
  maret: 'Mar',
  apr: 'Apr',
  april: 'Apr',
  may: 'May',
  mei: 'May',
  jun: 'Jun',
  june: 'Jun',
  juni: 'Jun',
  jul: 'Jul',
  july: 'Jul',
  juli: 'Jul',
  aug: 'Aug',
  august: 'Aug',
  agu: 'Aug',
  agustus: 'Aug',
  sep: 'Sep',
  sept: 'Sep',
  september: 'Sep',
  oct: 'Oct',
  october: 'Oct',
  okt: 'Oct',
  oktober: 'Oct',
  nov: 'Nov',
  november: 'Nov',
  dec: 'Dec',
  december: 'Dec',
  des: 'Dec',
  desember: 'Dec',
};

const PRESENT_TOKEN_REGEX = /^(present|now|sekarang|current)$/i;

export function normalizeMonthToken(raw: string): MonthAbbr | '' {
  const cleaned = raw.trim().replace(/\.$/, '').toLowerCase();
  return MONTH_ALIAS_MAP[cleaned] || '';
}

export function validateDatePart(part: DatePart, groupLabel: string): string | null {
  const year = part.year.trim();
  const month = part.month.trim();
  const day = part.day.trim();

  if (!year && !month && !day) return null;

  if (day) {
    if (!/^\d+$/.test(day)) {
      return `${groupLabel}: Date must be a number between 1 and 31.`;
    }
    const dayNum = Number(day);
    if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > 31) {
      return `${groupLabel}: Date must be between 1 and 31.`;
    }
  }

  if ((month || day) && !year) {
    return `${groupLabel}: Year is required when Month or Date is filled.`;
  }

  if (year) {
    if (!/^\d{4}$/.test(year)) {
      return `${groupLabel}: Year must be a 4-digit year (e.g. 2025).`;
    }
    const yearNum = Number(year);
    if (yearNum < 1900 || yearNum > 2100) {
      return `${groupLabel}: Year must be between 1900 and 2100.`;
    }
  }

  if (month && !normalizeMonthToken(month)) {
    return `${groupLabel}: Invalid month selection.`;
  }

  if (day && !month) {
    return `${groupLabel}: Month is required when Date is filled.`;
  }

  if (year && month && day) {
    const normalizedMonth = normalizeMonthToken(month);
    const monthIdx = normalizedMonth ? MONTH_OPTIONS.indexOf(normalizedMonth) : -1;
    const dayNum = Number(day);
    if (monthIdx >= 0) {
      const maxDays = new Date(Date.UTC(Number(year), monthIdx + 1, 0)).getUTCDate();
      if (dayNum > maxDays) {
        return `${groupLabel}: ${normalizedMonth} ${year} only has ${maxDays} days.`;
      }
    }
  }

  return null;
}

function compareDateParts(start: DatePart, end: DatePart): number {
  const startYear = Number(start.year.trim());
  const endYear = Number(end.year.trim());
  if (endYear !== startYear) return endYear - startYear;

  const startMonth = normalizeMonthToken(start.month);
  const endMonth = normalizeMonthToken(end.month);
  if (startMonth && endMonth) {
    const startMonthIdx = MONTH_OPTIONS.indexOf(startMonth);
    const endMonthIdx = MONTH_OPTIONS.indexOf(endMonth);
    if (endMonthIdx !== startMonthIdx) return endMonthIdx - startMonthIdx;

    const startDay = start.day.trim() ? Number(start.day.trim()) : null;
    const endDay = end.day.trim() ? Number(end.day.trim()) : null;
    if (startDay !== null && endDay !== null && endDay !== startDay) {
      return endDay - startDay;
    }
  }

  return 0;
}

export function validateDatePeriod(period: DatePeriodValue): {
  startError: string | null;
  endError: string | null;
  rangeError: string | null;
  firstError: string | null;
} {
  const startError = validateDatePart(period.start, 'Date Start');
  const endError = period.isPresent ? null : validateDatePart(period.end, 'Date End');
  let rangeError: string | null = null;

  if (
    !startError &&
    !endError &&
    !period.isPresent &&
    !isDatePartEmpty(period.start) &&
    !isDatePartEmpty(period.end)
  ) {
    if (compareDateParts(period.start, period.end) < 0) {
      rangeError = 'Date End cannot be earlier than Date Start.';
    }
  }

  return {
    startError,
    endError,
    rangeError,
    firstError: startError || endError || rangeError,
  };
}

export function formatDatePart(part: DatePart): string {
  const year = part.year.trim();
  if (!year) return '';
  const month = normalizeMonthToken(part.month);
  const rawDay = part.day.trim();
  const dayNum = /^\d+$/.test(rawDay) ? Number(rawDay) : NaN;
  const day =
    month && Number.isInteger(dayNum) && dayNum >= 1 && dayNum <= 31 ? String(dayNum) : '';
  return [day, month, year].filter(Boolean).join(' ');
}

export function formatDatePeriod(period: DatePeriodValue): {
  from: string;
  to: string;
  combined: string;
} {
  const from = formatDatePart(period.start);
  const to = period.isPresent ? 'Present' : formatDatePart(period.end);
  return {
    from,
    to,
    combined: formatPeriodRange(from, to),
  };
}

export function parseSingleDatePart(raw?: string | number | null): DatePart {
  if (raw === undefined || raw === null) return createEmptyDatePart();
  const str = String(raw).trim();
  if (!str || PRESENT_TOKEN_REGEX.test(str)) return createEmptyDatePart();

  // ISO YYYY-MM-DD
  const isoFull = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoFull) {
    const monthNum = Number(isoFull[2]);
    const dayNum = Number(isoFull[3]);
    return {
      year: isoFull[1],
      month: monthNum >= 1 && monthNum <= 12 ? MONTH_OPTIONS[monthNum - 1] : '',
      day: dayNum >= 1 && dayNum <= 31 ? String(dayNum) : '',
    };
  }

  // ISO YYYY-MM
  const isoYearMonth = str.match(/^(\d{4})-(\d{1,2})$/);
  if (isoYearMonth) {
    const monthNum = Number(isoYearMonth[2]);
    return {
      year: isoYearMonth[1],
      month: monthNum >= 1 && monthNum <= 12 ? MONTH_OPTIONS[monthNum - 1] : '',
      day: '',
    };
  }

  let year = '';
  let month = '';
  let day = '';

  const tokens = str
    .replace(/,/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  for (const token of tokens) {
    if (!year && /^\d{4}$/.test(token)) {
      year = token;
      continue;
    }
    const matchedMonth = normalizeMonthToken(token);
    if (!month && matchedMonth) {
      month = matchedMonth;
      continue;
    }
    if (!day && /^\d{1,2}$/.test(token)) {
      const n = Number(token);
      if (n >= 1 && n <= 31) {
        day = String(n);
      }
    }
  }

  return { year, month, day };
}

export function parseDatePeriod(
  fromOrCombined?: string | number | null,
  to?: string | number | null
): DatePeriodValue {
  // Two-argument mode (jobs / edu with separate `from` and `to`)
  if (arguments.length >= 2) {
    const rawTo = to !== undefined && to !== null ? String(to).trim() : '';
    const isPresent = PRESENT_TOKEN_REGEX.test(rawTo);
    return {
      start: parseSingleDatePart(fromOrCombined),
      end: isPresent ? createEmptyDatePart() : parseSingleDatePart(rawTo),
      isPresent,
    };
  }

  // Single-argument combined string mode (talks / awards / custom period)
  const raw =
    fromOrCombined !== undefined && fromOrCombined !== null ? String(fromOrCombined).trim() : '';
  if (!raw) return createEmptyDatePeriod();

  if (PRESENT_TOKEN_REGEX.test(raw)) {
    return {
      start: createEmptyDatePart(),
      end: createEmptyDatePart(),
      isPresent: true,
    };
  }

  // Avoid splitting ISO dates like 2025-01-12
  if (/^\d{4}-\d{1,2}(?:-\d{1,2})?$/.test(raw)) {
    return {
      start: parseSingleDatePart(raw),
      end: createEmptyDatePart(),
      isPresent: false,
    };
  }

  // Split explicit range separator: "A - B", "A – B", "A — B", or compact "2024-2025" / "2024-Present"
  let parts: string[] | null = null;
  if (/\s+[-–—]\s+/.test(raw)) {
    parts = raw.split(/\s+[-–—]\s+/);
  } else if (/^\d{4}\s*[-–—]\s*(?:\d{4}|present|now|sekarang|current)$/i.test(raw)) {
    parts = raw.split(/\s*[-–—]\s*/);
  }

  if (parts && parts.length >= 2) {
    const left = parts[0].trim();
    const right = parts.slice(1).join(' - ').trim();
    const isPresent = PRESENT_TOKEN_REGEX.test(right);
    return {
      start: parseSingleDatePart(left),
      end: isPresent ? createEmptyDatePart() : parseSingleDatePart(right),
      isPresent,
    };
  }

  return {
    start: parseSingleDatePart(raw),
    end: createEmptyDatePart(),
    isPresent: false,
  };
}

function extractSortableYear(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return 0;
  if (/\b(now|present|sekarang|current)\b/i.test(raw)) {
    return new Date().getFullYear() + 1;
  }
  const matches = raw.match(/\b(19|20|21)\d{2}\b/g);
  if (matches && matches.length > 0) {
    return Number(matches[matches.length - 1]) || 0;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function sortJobsByDate<T extends { frontmatter: Record<string, any> }>(jobs: T[]): T[] {
  const getEndYear = (job: T) => {
    const toYear = extractSortableYear(job.frontmatter.to);
    if (toYear > 0) return toYear;
    return extractSortableYear(job.frontmatter.from);
  };

  return [...jobs].sort((current, next) => {
    const [currentEnd, nextEnd] = [getEndYear(current), getEndYear(next)];
    return (
      nextEnd - currentEnd ||
      extractSortableYear(next.frontmatter.from) - extractSortableYear(current.frontmatter.from)
    );
  });
}

/**
 * Returns thumbnail URL when explicitly provided; otherwise safely returns full image src
 * instead of assuming a missing `/_thumbs/...` file (fixes B10).
 */
export function getSafeThumbSrc(image: ImageEntry): string {
  const thumb = image.thumbSrc ? sanitizeImageSrc(image.thumbSrc) : null;
  if (thumb) return thumb;
  return sanitizeImageSrc(image.src) || '';
}

export function formatUrlDomain(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'mailto:') return parsed.pathname;
    if (parsed.protocol === 'tel:') return parsed.pathname;
    return parsed.hostname.replace(/^www\./i, '') || url;
  } catch {
    return url;
  }
}

export function normalizeItemLinks(data?: {
  url?: string;
  links?: Array<{ label?: string; url: string }>;
}): Array<{ label: string; url: string }> {
  if (Array.isArray(data?.links) && data.links.length > 0) {
    const valid: Array<{ label: string; url: string }> = [];
    for (const l of data.links) {
      if (!l || typeof l.url !== 'string') continue;
      const safe = sanitizeHref(l.url);
      if (!safe) continue;
      valid.push({
        label: l.label?.trim() || formatUrlDomain(safe),
        url: safe,
      });
    }
    return valid;
  }

  if (typeof data?.url === 'string' && data.url.trim().length > 0) {
    const safe = sanitizeHref(data.url);
    if (safe) {
      return [{ label: formatUrlDomain(safe), url: safe }];
    }
  }

  return [];
}

export function getReadingTimeText(markdown?: string): string {
  if (!markdown || !markdown.trim()) return '1 min read';
  const words = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#*_`>[\]()-]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  const minutes = Math.max(1, Math.ceil(words / 200));
  return `${minutes} min read`;
}
