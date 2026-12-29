import { X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ui } from "@/i18n";
import {
  isSameSeason,
  SEASON_FORMAT_OPTIONS,
  SEASON_GENRE_OPTIONS,
  SEASON_SORT_OPTIONS,
  type SeasonFormatOption,
  type SeasonGenreOption,
  type SeasonPeriod,
  type SeasonSortOption,
} from "@/lib/season";
import { cn } from "@/lib/utils";

const ALL_VALUE = "__all__";
const SORT_SELECT_ID = "season-sort-select";
const GENRE_SELECT_ID = "season-genre-select";
const FORMAT_SELECT_ID = "season-format-select";

interface SeasonControlsProps {
  seasonOptions: readonly SeasonPeriod[];
  currentSeason: SeasonPeriod;
  selectedSeason: SeasonPeriod;
  onSelectSeason: (period: SeasonPeriod) => void;
  sort: SeasonSortOption;
  onSortChange: (sort: SeasonSortOption) => void;
  genre: SeasonGenreOption | null;
  onGenreChange: (genre: SeasonGenreOption | null) => void;
  format: SeasonFormatOption | null;
  onFormatChange: (format: SeasonFormatOption | null) => void;
  onClearFilters: () => void;
}

export function SeasonControls({
  seasonOptions,
  currentSeason,
  selectedSeason,
  onSelectSeason,
  sort,
  onSortChange,
  genre,
  onGenreChange,
  format,
  onFormatChange,
  onClearFilters,
}: SeasonControlsProps) {
  const hasActiveFilters = genre !== null || format !== null;

  return (
    <div className="mb-6 space-y-4">
      <div
        role="group"
        aria-label={ui.discover.season.selectorLabel}
        className="flex flex-wrap items-center gap-2"
      >
        {seasonOptions.map((option) => {
          const isSelected = isSameSeason(option, selectedSeason);
          const isCurrent = isSameSeason(option, currentSeason);
          return (
            <button
              key={`${option.season}-${String(option.year)}`}
              type="button"
              aria-pressed={isSelected}
              onClick={() => {
                onSelectSeason(option);
              }}
              className={cn(
                "motion-control inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isSelected
                  ? "border-primary/45 bg-primary/15 text-primary"
                  : "border-white/[0.08] bg-card/70 text-muted-foreground hover:border-primary/30 hover:text-foreground",
              )}
            >
              <span>{ui.discover.season.seasonLabel(option.season, option.year)}</span>
              {isCurrent ? (
                <Badge variant={isSelected ? "default" : "secondary"} className="px-1.5 py-0 text-[10px]">
                  {ui.discover.season.currentBadge}
                </Badge>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="w-full min-w-[160px] sm:w-44">
          <Label htmlFor={SORT_SELECT_ID} className="mb-1.5 block text-xs text-muted-foreground">
            {ui.discover.season.sortLabel}
          </Label>
          <Select
            value={sort}
            onValueChange={(value) => {
              const matched = SEASON_SORT_OPTIONS.find((option) => option === value);
              if (matched !== undefined) {
                onSortChange(matched);
              }
            }}
          >
            <SelectTrigger id={SORT_SELECT_ID}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SEASON_SORT_OPTIONS.map((option) => (
                <SelectItem key={option} value={option}>
                  {ui.discover.season.sort[option]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="w-full min-w-[160px] sm:w-48">
          <Label htmlFor={GENRE_SELECT_ID} className="mb-1.5 block text-xs text-muted-foreground">
            {ui.discover.season.genreLabel}
          </Label>
          <Select
            value={genre ?? ALL_VALUE}
            onValueChange={(value) => {
              if (value === ALL_VALUE) {
                onGenreChange(null);
                return;
              }
              const matched = SEASON_GENRE_OPTIONS.find((option) => option === value);
              onGenreChange(matched ?? null);
            }}
          >
            <SelectTrigger id={GENRE_SELECT_ID}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_VALUE}>{ui.discover.season.allGenres}</SelectItem>
              {SEASON_GENRE_OPTIONS.map((option) => (
                <SelectItem key={option} value={option}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="w-full min-w-[160px] sm:w-44">
          <Label htmlFor={FORMAT_SELECT_ID} className="mb-1.5 block text-xs text-muted-foreground">
            {ui.discover.season.formatLabel}
          </Label>
          <Select
            value={format ?? ALL_VALUE}
            onValueChange={(value) => {
              if (value === ALL_VALUE) {
                onFormatChange(null);
                return;
              }
              const matched = SEASON_FORMAT_OPTIONS.find((option) => option === value);
              onFormatChange(matched ?? null);
            }}
          >
            <SelectTrigger id={FORMAT_SELECT_ID}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_VALUE}>{ui.discover.season.allFormats}</SelectItem>
              {SEASON_FORMAT_OPTIONS.map((option) => (
                <SelectItem key={option} value={option}>
                  {ui.anime.format[option]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {hasActiveFilters ? (
          <Button type="button" variant="ghost" size="sm" onClick={onClearFilters} className="h-10">
            <X aria-hidden="true" />
            <span>{ui.discover.season.clearFilters}</span>
          </Button>
        ) : null}
      </div>

      <p className="text-xs text-muted-foreground">
        {ui.discover.season.continuingNote}
        {sort === "NEXT_EPISODE" ? ` ${ui.discover.season.nextEpisodeSortNote}` : ""}
      </p>
    </div>
  );
}
