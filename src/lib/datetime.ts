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
