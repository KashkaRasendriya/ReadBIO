import { useId, useState } from 'react';
import { Calendar, X } from 'lucide-react';
import {
  createEmptyDatePart,
  formatDatePeriod,
  isDatePartEmpty,
  MONTH_OPTIONS,
  validateDatePeriod,
  type DatePart,
  type DatePeriodValue,
} from '@shared/utils';

interface DatePeriodInputProps {
  label?: string;
  value: DatePeriodValue;
  onChange: (next: DatePeriodValue) => void;
  allowPresent?: boolean;
  showAllErrors?: boolean;
  idPrefix?: string;
}

export default function DatePeriodInput({
  label = 'Date / Period',
  value,
  onChange,
  allowPresent = true,
  showAllErrors = false,
  idPrefix,
}: DatePeriodInputProps) {
  const reactId = useId();
  const baseId = idPrefix || `date-period-${reactId}`;

  const [startYearBlurred, setStartYearBlurred] = useState(false);
  const [endYearBlurred, setEndYearBlurred] = useState(false);

  const formatted = formatDatePeriod(value);
  const { startError: rawStartError, endError: rawEndError, rangeError } =
    validateDatePeriod(value);

  const isTypingYear = (part: DatePart, blurred: boolean) =>
    !showAllErrors &&
    !blurred &&
    Boolean(part.year.trim()) &&
    /^\d{1,3}$/.test(part.year.trim()) &&
    !part.month.trim() &&
    !part.day.trim();

  const visibleStartError = isTypingYear(value.start, startYearBlurred) ? null : rawStartError;
  const visibleEndError = isTypingYear(value.end, endYearBlurred) ? null : rawEndError;
  const visibleRangeError = !visibleStartError && !visibleEndError ? rangeError : null;

  const updateStart = (patch: Partial<DatePart>) => {
    onChange({
      ...value,
      start: { ...value.start, ...patch },
    });
  };

  const updateEnd = (patch: Partial<DatePart>) => {
    onChange({
      ...value,
      end: { ...value.end, ...patch },
    });
  };

  const handleTogglePresent = (checked: boolean) => {
    onChange({
      ...value,
      isPresent: checked,
    });
  };

  const startNeedsYear = Boolean(value.start.month.trim() || value.start.day.trim());
  const startNeedsMonth = Boolean(value.start.day.trim());
  const endNeedsYear = !value.isPresent && Boolean(value.end.month.trim() || value.end.day.trim());
  const endNeedsMonth = !value.isPresent && Boolean(value.end.day.trim());

  const startHasAny = !isDatePartEmpty(value.start);
  const endHasAny = value.isPresent || !isDatePartEmpty(value.end);

  const isYearErr = (err: string | null) => Boolean(err && /year/i.test(err));
  const isMonthErr = (err: string | null) => Boolean(err && /month/i.test(err));
  const isDayErr = (err: string | null) => Boolean(err && /(date must|only has)/i.test(err));

  return (
    <div className="sm:col-span-2 flex flex-col gap-3 rounded-xl border border-border/80 bg-muted-foreground/[0.03] p-3.5 sm:p-4 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Calendar className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="text-sm font-medium text-headings [overflow-wrap:anywhere]">
            {label} (Optional)
          </span>
        </div>
        {formatted.combined ? (
          <span
            data-testid="date-period-formatted-preview"
            className="max-w-full rounded-full border border-border/70 bg-muted-foreground/15 px-2.5 py-0.5 text-[11px] font-medium text-headings [overflow-wrap:anywhere]"
          >
            {formatted.combined}
          </span>
        ) : (
          <span className="text-[11px] text-muted-foreground">Leave blank to hide</span>
        )}
      </div>

      <div className="flex flex-col gap-3 min-w-0">
        {/* DATE START GROUP */}
        <fieldset
          data-testid="date-start-group"
          className="flex flex-col gap-2 rounded-xl border border-border/70 bg-background/60 p-3 min-w-0"
        >
          <legend className="sr-only">Date Start</legend>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-headings" aria-hidden="true">
              Date Start
            </span>
            {startHasAny && (
              <button
                type="button"
                onClick={() => {
                  setStartYearBlurred(false);
                  onChange({ ...value, start: createEmptyDatePart() });
                }}
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-muted-foreground/15 hover:text-headings cursor-pointer"
                aria-label="Clear Date Start"
              >
                <X className="h-3 w-3" />
                <span>Clear</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2 min-[480px]:grid-cols-3">
            {/* Year */}
            <div className="flex flex-col gap-1 min-w-0 min-[360px]:col-span-2 min-[480px]:col-span-1">
              <label
                htmlFor={`${baseId}-start-year`}
                className="text-[11px] font-medium text-muted-foreground"
              >
                Year
                {startNeedsYear && (
                  <span className="ml-0.5 text-amber-500" aria-hidden="true">
                    *
                  </span>
                )}
              </label>
              <input
                id={`${baseId}-start-year`}
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={value.start.year}
                onChange={(e) =>
                  updateStart({ year: e.target.value.replace(/[^\d]/g, '').slice(0, 4) })
                }
                onBlur={() => setStartYearBlurred(true)}
                placeholder="e.g. 2025"
                aria-invalid={isYearErr(visibleStartError) || Boolean(visibleRangeError)}
                className={`w-full rounded-lg border bg-transparent px-3 py-1.5 text-xs sm:text-sm text-headings placeholder:text-muted-foreground/60 focus:outline-none ${
                  isYearErr(visibleStartError) || visibleRangeError
                    ? 'border-red-500/70 focus:border-red-500'
                    : 'border-border focus:border-headings'
                }`}
              />
            </div>

            {/* Month */}
            <div className="flex flex-col gap-1 min-w-0">
              <label
                htmlFor={`${baseId}-start-month`}
                className="text-[11px] font-medium text-muted-foreground"
              >
                Month{' '}
                {startNeedsMonth ? (
                  <span className="text-amber-500" aria-hidden="true">
                    *
                  </span>
                ) : (
                  <span className="font-normal text-muted-foreground/70">(Opt.)</span>
                )}
              </label>
              <select
                id={`${baseId}-start-month`}
                value={value.start.month}
                onChange={(e) => updateStart({ month: e.target.value })}
                aria-invalid={isMonthErr(visibleStartError)}
                className={`w-full rounded-lg border bg-background px-2.5 py-1.5 text-xs sm:text-sm text-headings focus:outline-none ${
                  isMonthErr(visibleStartError)
                    ? 'border-red-500/70 focus:border-red-500'
                    : 'border-border focus:border-headings'
                }`}
              >
                <option value="">— Month —</option>
                {MONTH_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            {/* Date (Day) */}
            <div className="flex flex-col gap-1 min-w-0">
              <label
                htmlFor={`${baseId}-start-day`}
                className="text-[11px] font-medium text-muted-foreground"
              >
                Date <span className="font-normal text-muted-foreground/70">(Opt.)</span>
              </label>
              <input
                id={`${baseId}-start-day`}
                type="text"
                inputMode="numeric"
                maxLength={3}
                value={value.start.day}
                onChange={(e) => updateStart({ day: e.target.value.slice(0, 3) })}
                placeholder="1–31"
                aria-invalid={isDayErr(visibleStartError)}
                className={`w-full rounded-lg border bg-transparent px-3 py-1.5 text-xs sm:text-sm text-headings placeholder:text-muted-foreground/60 focus:outline-none ${
                  isDayErr(visibleStartError)
                    ? 'border-red-500/70 focus:border-red-500'
                    : 'border-border focus:border-headings'
                }`}
              />
            </div>
          </div>

          {visibleStartError && (
            <p
              role="alert"
              className="text-[11px] text-red-500 [overflow-wrap:anywhere]"
            >
              {visibleStartError}
            </p>
          )}
        </fieldset>

        {/* DATE END GROUP */}
        <fieldset
          data-testid="date-end-group"
          className="flex flex-col gap-2 rounded-xl border border-border/70 bg-background/60 p-3 min-w-0"
        >
          <legend className="sr-only">Date End</legend>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-headings" aria-hidden="true">
              Date End
            </span>

            <div className="flex flex-wrap items-center gap-2.5">
              {allowPresent && (
                <label className="inline-flex items-center gap-1.5 text-xs text-headings cursor-pointer select-none">
                  <input
                    id={`${baseId}-present`}
                    type="checkbox"
                    checked={value.isPresent}
                    onChange={(e) => handleTogglePresent(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-border accent-headings cursor-pointer"
                  />
                  <span>Present</span>
                </label>
              )}

              {endHasAny && (
                <button
                  type="button"
                  onClick={() => {
                    setEndYearBlurred(false);
                    onChange({ ...value, end: createEmptyDatePart(), isPresent: false });
                  }}
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-muted-foreground/15 hover:text-headings cursor-pointer"
                  aria-label="Clear Date End"
                >
                  <X className="h-3 w-3" />
                  <span>Clear</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2 min-[480px]:grid-cols-3">
            {/* Year */}
            <div className="flex flex-col gap-1 min-w-0 min-[360px]:col-span-2 min-[480px]:col-span-1">
              <label
                htmlFor={`${baseId}-end-year`}
                className="text-[11px] font-medium text-muted-foreground"
              >
                Year
                {endNeedsYear && (
                  <span className="ml-0.5 text-amber-500" aria-hidden="true">
                    *
                  </span>
                )}
              </label>
              <input
                id={`${baseId}-end-year`}
                type="text"
                inputMode="numeric"
                maxLength={4}
                disabled={value.isPresent}
                value={value.isPresent ? '' : value.end.year}
                onChange={(e) =>
                  updateEnd({ year: e.target.value.replace(/[^\d]/g, '').slice(0, 4) })
                }
                onBlur={() => setEndYearBlurred(true)}
                placeholder={value.isPresent ? 'Present' : 'e.g. 2025'}
                aria-invalid={isYearErr(visibleEndError) || Boolean(visibleRangeError)}
                className={`w-full rounded-lg border bg-transparent px-3 py-1.5 text-xs sm:text-sm text-headings placeholder:text-muted-foreground/60 focus:outline-none disabled:cursor-not-allowed disabled:opacity-45 ${
                  isYearErr(visibleEndError) || visibleRangeError
                    ? 'border-red-500/70 focus:border-red-500'
                    : 'border-border focus:border-headings'
                }`}
              />
            </div>

            {/* Month */}
            <div className="flex flex-col gap-1 min-w-0">
              <label
                htmlFor={`${baseId}-end-month`}
                className="text-[11px] font-medium text-muted-foreground"
              >
                Month{' '}
                {endNeedsMonth ? (
                  <span className="text-amber-500" aria-hidden="true">
                    *
                  </span>
                ) : (
                  <span className="font-normal text-muted-foreground/70">(Opt.)</span>
                )}
              </label>
              <select
                id={`${baseId}-end-month`}
                disabled={value.isPresent}
                value={value.isPresent ? '' : value.end.month}
                onChange={(e) => updateEnd({ month: e.target.value })}
                aria-invalid={isMonthErr(visibleEndError)}
                className={`w-full rounded-lg border bg-background px-2.5 py-1.5 text-xs sm:text-sm text-headings focus:outline-none disabled:cursor-not-allowed disabled:opacity-45 ${
                  isMonthErr(visibleEndError)
                    ? 'border-red-500/70 focus:border-red-500'
                    : 'border-border focus:border-headings'
                }`}
              >
                <option value="">— Month —</option>
                {MONTH_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            {/* Date (Day) */}
            <div className="flex flex-col gap-1 min-w-0">
              <label
                htmlFor={`${baseId}-end-day`}
                className="text-[11px] font-medium text-muted-foreground"
              >
                Date <span className="font-normal text-muted-foreground/70">(Opt.)</span>
              </label>
              <input
                id={`${baseId}-end-day`}
                type="text"
                inputMode="numeric"
                maxLength={3}
                disabled={value.isPresent}
                value={value.isPresent ? '' : value.end.day}
                onChange={(e) => updateEnd({ day: e.target.value.slice(0, 3) })}
                placeholder={value.isPresent ? '—' : '1–31'}
                aria-invalid={isDayErr(visibleEndError)}
                className={`w-full rounded-lg border bg-transparent px-3 py-1.5 text-xs sm:text-sm text-headings placeholder:text-muted-foreground/60 focus:outline-none disabled:cursor-not-allowed disabled:opacity-45 ${
                  isDayErr(visibleEndError)
                    ? 'border-red-500/70 focus:border-red-500'
                    : 'border-border focus:border-headings'
                }`}
              />
            </div>
          </div>

          {visibleEndError && (
            <p
              role="alert"
              className="text-[11px] text-red-500 [overflow-wrap:anywhere]"
            >
              {visibleEndError}
            </p>
          )}
        </fieldset>

        {visibleRangeError && (
          <p
            role="alert"
            data-testid="date-period-range-error"
            className="text-[11px] text-red-500 [overflow-wrap:anywhere]"
          >
            {visibleRangeError}
          </p>
        )}
      </div>
    </div>
  );
}
