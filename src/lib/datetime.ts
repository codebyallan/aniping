import { getLocale } from "@/i18n";

/** Local date and time of an airing instant given in Unix seconds. */
export function formatAiringDate(airingAtSeconds: number): string {
  return new Intl.DateTimeFormat(getLocale(), {
    weekday: "short",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(airingAtSeconds * 1000));
}

/** Local calendar date of a completion instant given in Unix seconds. */
export function formatCalendarDate(timestampSeconds: number): string {
  return new Intl.DateTimeFormat(getLocale(), {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(timestampSeconds * 1000));
}

/** Weekday name (e.g., "Monday") in the current locale. */
export function formatWeekday(date: Date, format: "short" | "long"): string {
  return new Intl.DateTimeFormat(getLocale(), { weekday: format }).format(date);
}

/** Local clock time of an airing instant given in Unix seconds. */
export function formatLocalTime(timestampSeconds: number): string {
  return new Intl.DateTimeFormat(getLocale(), {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(timestampSeconds * 1000));
}

/** Compact local day and month label (e.g., "Dec 30" or "30 de dez."). */
export function formatDayMonth(date: Date): string {
  return new Intl.DateTimeFormat(getLocale(), {
    day: "2-digit",
    month: "short",
  }).format(date);
}

/** Locale-aware label for a Monday–Sunday week span. */
export function formatWeekRange(startDate: Date, endDate: Date): string {
  const locale = getLocale();
  const sameYear = startDate.getFullYear() === endDate.getFullYear();
  const startLabel = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(startDate);
  const endLabel = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(endDate);
  return `${startLabel} – ${endLabel}`;
}
