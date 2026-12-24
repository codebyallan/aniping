import { Minus, Plus, RotateCcw } from "lucide-react";
import { useId, useState, type FocusEvent } from "react";
import { toast } from "sonner";

import { WatchProgressMeter } from "@/components/WatchProgressMeter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ui } from "@/i18n";
import { clampWatchedEpisode, getWatchProgress } from "@/services/watchProgress";
import type { Anime } from "@/types/domain";

interface WatchProgressEditorProps {
  anime: Anime;
  onSetWatched: (episode: number) => Promise<void>;
}

/** Details-sheet editor for the last watched episode of a followed anime. */
export function WatchProgressEditor({ anime, onSetWatched }: WatchProgressEditorProps) {
  const progress = getWatchProgress(anime);
  const inputId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [undoEpisode, setUndoEpisode] = useState<number | null>(null);
  const draftText = draft ?? String(progress.watched);

  function parseDraft(): number | null {
    if (draftText.trim() === "") {
      return null;
    }
    const parsed = Number(draftText);
    return Number.isFinite(parsed) && Number.isInteger(parsed) ? parsed : null;
  }

  async function saveEpisode(raw: number): Promise<boolean> {
    const next = clampWatchedEpisode(raw, anime);
    if (next === progress.watched) {
      setDraft(null);
      return true;
    }
    setDraft(String(next));
    setBusy(true);
    try {
      await onSetWatched(next);
      setDraft(null);
      setUndoEpisode(null);
      return true;
    } catch (cause: unknown) {
      console.error("Failed to update watched progress", cause);
      setDraft(null);
      toast.error(ui.details.watchProgressError);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleMarkAll(): Promise<void> {
    const aired = progress.aired;
    if (aired === null || aired <= progress.watched) {
      return;
    }
    const previous = progress.watched;
    const saved = await saveEpisode(aired);
    if (!saved) {
      return;
    }
    setUndoEpisode(previous);
    toast.success(ui.details.markAllWatchedDone, {
      action: {
        label: ui.common.undo,
        onClick: () => {
          void undoMarkAll(previous);
        },
      },
    });
  }

  async function undoMarkAll(previous: number): Promise<void> {
    const saved = await saveEpisode(previous);
    if (saved) {
      setUndoEpisode(null);
    }
  }

  function handleStep(delta: number): void {
    const base = parseDraft() ?? progress.watched;
    void saveEpisode(base + delta);
  }

  function handleInputBlur(event: FocusEvent<HTMLInputElement>): void {
    const parsed = parseDraft();
    if (parsed === null) {
      setDraft(null);
      return;
    }
    const nextTarget = event.relatedTarget;
    if (
      nextTarget instanceof HTMLElement &&
      nextTarget.closest("[data-watch-progress-editor]") !== null
    ) {
      return;
    }
    void saveEpisode(parsed);
  }

  const watchedLabel =
    progress.total !== null
      ? ui.details.watchedOf(progress.watched, progress.total)
      : ui.details.watchedUnknownTotal(progress.watched);
  const canMarkAll =
    progress.aired !== null && progress.aired > 0 && progress.watched < progress.aired;

  return (
    <section className="mt-6" aria-label={ui.details.watchProgressTitle}>
      <h3 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
        {ui.details.watchProgressTitle}
      </h3>
      <div
        data-watch-progress-editor
        className="mt-2 rounded-xl border border-white/[0.06] bg-white/[0.03] px-4 py-3"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-semibold text-foreground">{watchedLabel}</p>
          {progress.remaining !== null && progress.remaining > 0 ? (
            <span className="text-xs font-medium text-primary">
              {ui.anime.toWatch(progress.remaining)}
            </span>
          ) : null}
        </div>

        <WatchProgressMeter
          watched={progress.watched}
          max={progress.barMax}
          valueText={progress.total === null ? watchedLabel : undefined}
          className="mt-2"
        />

        <div className="mt-3 flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label={ui.details.decreaseWatched}
            disabled={busy || progress.watched <= 0}
            onClick={() => {
              handleStep(-1);
            }}
          >
            <Minus aria-hidden="true" />
          </Button>

          <div className="min-w-0 flex-1">
            <Label htmlFor={inputId} className="sr-only">
              {ui.details.watchedInputLabel}
            </Label>
            <Input
              id={inputId}
              type="number"
              inputMode="numeric"
              className="watch-progress-input"
              min={0}
              max={progress.max}
              step={1}
              value={draftText}
              aria-label={ui.details.watchedInputLabel}
              aria-busy={busy}
              readOnly={busy}
              onChange={(event) => {
                setDraft(event.target.value);
              }}
              onBlur={handleInputBlur}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  event.currentTarget.blur();
                }
              }}
            />
          </div>

          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label={ui.details.increaseWatched}
            disabled={busy || progress.watched >= progress.max}
            onClick={() => {
              handleStep(1);
            }}
          >
            <Plus aria-hidden="true" />
          </Button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy || !canMarkAll}
            onClick={() => {
              void handleMarkAll();
            }}
          >
            {ui.details.markAllWatched}
          </Button>
          {undoEpisode !== null ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => {
                void undoMarkAll(undoEpisode);
              }}
            >
              <RotateCcw aria-hidden="true" />
              {ui.details.undoMarkAllWatched}
            </Button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
