import { DateRangeFilter } from "@/components/DateRangeFilter";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ui } from "@/i18n";
import { FOLLOWING_FILTERS, FOLLOWING_SORTS, type FollowingFilter, type FollowingSort } from "@/lib/following";
import type { DateRange } from "@/lib/dateRange";

interface FollowingToolbarProps {
  query: string;
  filters: ReadonlySet<FollowingFilter>;
  sort: FollowingSort;
  grouped: boolean;
  dateRange: DateRange;
  onQueryChange: (query: string) => void;
  onToggleFilter: (filter: FollowingFilter) => void;
  onSortChange: (sort: FollowingSort) => void;
  onToggleGrouped: () => void;
  onDateRangeChange: (value: DateRange) => void;
}

const FILTER_LABELS: Record<FollowingFilter, string> = {
  airing: ui.following.filters.airing,
  upcoming: ui.following.filters.upcoming,
  finished: ui.following.filters.finished,
  pending: ui.following.filters.pending,
  favorites: ui.following.filters.favorites,
};

export function FollowingToolbar({
  query,
  filters,
  sort,
  grouped,
  dateRange,
  onQueryChange,
  onToggleFilter,
  onSortChange,
  onToggleGrouped,
  onDateRangeChange,
}: FollowingToolbarProps) {
  return (
    <div className="mb-6 space-y-3">
      <label className="block max-w-xl">
        <span className="sr-only">{ui.following.searchLabel}</span>
        <Input
          type="search"
          value={query}
          onChange={(event) => {
            onQueryChange(event.target.value);
          }}
          placeholder={ui.following.searchPlaceholder}
          autoComplete="off"
          spellCheck={false}
          maxLength={100}
          className="h-11"
        />
      </label>

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label={ui.following.filtersLabel} className="flex flex-wrap gap-2">
          {FOLLOWING_FILTERS.map((filter) => {
            const active = filters.has(filter);
            return (
              <button
                key={filter}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  onToggleFilter(filter);
                }}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring ${
                  active
                    ? "border-primary/50 bg-primary/15 text-primary"
                    : "border-white/[0.1] bg-white/[0.03] text-muted-foreground hover:bg-white/[0.07] hover:text-foreground"
                }`}
              >
                {FILTER_LABELS[filter]}
              </button>
            );
          })}
        </div>

        <div className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
          <span>{ui.following.sortLabel}</span>
          <Select
            value={sort}
            onValueChange={(nextSort) => {
              const validSort = FOLLOWING_SORTS.find((value) => value === nextSort);
              if (validSort !== undefined) {
                onSortChange(validSort);
              }
            }}
          >
            <SelectTrigger aria-label={ui.following.sortLabel} className="h-9 w-[170px] px-2 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
            {FOLLOWING_SORTS.map((value) => (
              <SelectItem key={value} value={value}>
                {ui.following.sort[value]}
              </SelectItem>
            ))}
            </SelectContent>
          </Select>
        </div>

        <button
          type="button"
          aria-pressed={grouped}
          onClick={onToggleGrouped}
          className="h-9 rounded-lg border border-white/[0.1] bg-white/[0.03] px-3 text-xs font-medium text-foreground outline-none transition-colors hover:bg-white/[0.07] focus-visible:ring-2 focus-visible:ring-ring"
        >
          {grouped ? ui.following.groupedView : ui.following.ungroupedView}
        </button>
      </div>
      <fieldset className="flex flex-wrap items-end gap-2">
        <legend className="mb-1 text-xs text-muted-foreground">{ui.following.followedDateRange}</legend>
        <DateRangeFilter value={dateRange} onChange={onDateRangeChange} />
      </fieldset>
    </div>
  );
}
