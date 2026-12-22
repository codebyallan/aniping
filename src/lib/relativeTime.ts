import { getLocale } from "@/i18n";

const RELATIVE_UNITS: readonly [Intl.RelativeTimeFormatUnit, number, number][] = [
  ["second", 1, 60],
  ["minute", 60, 3_600],
  ["hour", 3_600, 86_400],
  ["day", 86_400, 604_800],
  ["week", 604_800, 2_592_000],
  ["month", 2_629_800, 31_557_600],
  ["year", 31_557_600, Number.POSITIVE_INFINITY],
];
const LAST_RELATIVE_UNIT: (typeof RELATIVE_UNITS)[number] = [
  "year",
  31_557_600,
  Number.POSITIVE_INFINITY,
];

export function formatRelativeTime(timestampSeconds: number, nowMilliseconds: number): string {
  const differenceSeconds = timestampSeconds - nowMilliseconds / 1000;
  const absoluteDifference = Math.abs(differenceSeconds);
  let unit = LAST_RELATIVE_UNIT;
  for (const candidate of RELATIVE_UNITS) {
    if (absoluteDifference < candidate[2]) {
      unit = candidate;
      break;
    }
  }

  return new Intl.RelativeTimeFormat(getLocale(), { numeric: "auto" }).format(
    Math.round(differenceSeconds / unit[1]),
    unit[0],
  );
}
