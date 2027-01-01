export interface DateRange {
  from: string;
  to: string;
}

export function isValidDateRange(range: DateRange): boolean {
  return range.from.length === 0 || range.to.length === 0 || range.from <= range.to;
}

function localDayStartSeconds(value: string): number | null {
  if (value.length === 0) {
    return null;
  }
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : Math.floor(date.getTime() / 1000);
}

function localDayEndSeconds(value: string): number | null {
  if (value.length === 0) {
    return null;
  }
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  date.setDate(date.getDate() + 1);
  return Math.floor(date.getTime() / 1000) - 1;
}

export function isWithinDateRange(timestampSeconds: number, range: DateRange): boolean {
  if (!isValidDateRange(range)) {
    return false;
  }
  const start = localDayStartSeconds(range.from);
  const end = localDayEndSeconds(range.to);
  return (start === null || timestampSeconds >= start) && (end === null || timestampSeconds <= end);
}
