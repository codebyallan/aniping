import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ui } from "@/i18n";
import { isValidDateRange, type DateRange } from "@/lib/dateRange";

interface DateRangeFilterProps {
  value: DateRange;
  onChange: (value: DateRange) => void;
}

export function DateRangeFilter({ value, onChange }: DateRangeFilterProps) {
  const valid = isValidDateRange(value);

  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1">
        <span className="text-xs text-muted-foreground">{ui.dateRange.from}</span>
        <Input
          type="date"
          value={value.from}
          aria-label={ui.dateRange.from}
          aria-invalid={!valid}
          onChange={(event) => {
            onChange({ ...value, from: event.target.value });
          }}
          className="h-9 w-[150px] text-xs"
        />
      </label>
      <label className="grid gap-1">
        <span className="text-xs text-muted-foreground">{ui.dateRange.to}</span>
        <Input
          type="date"
          value={value.to}
          aria-label={ui.dateRange.to}
          aria-invalid={!valid}
          onChange={(event) => {
            onChange({ ...value, to: event.target.value });
          }}
          className="h-9 w-[150px] text-xs"
        />
      </label>
      {value.from.length > 0 || value.to.length > 0 ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={ui.dateRange.clear}
          onClick={() => onChange({ from: "", to: "" })}
        >
          <X aria-hidden="true" />
        </Button>
      ) : null}
      {!valid ? <p role="alert" className="basis-full text-xs text-destructive">{ui.dateRange.invalid}</p> : null}
    </div>
  );
}
