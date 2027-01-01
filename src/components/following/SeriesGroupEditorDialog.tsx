import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ui } from "@/i18n";
import {
  createManualSeriesGroup,
  mergeSeriesGroups,
  moveAnimeIntoSeriesGroup,
  renameSeriesGroup,
  ungroupSeries,
  type EditableSeriesGroup,
} from "@/lib/seriesGroupEdits";
import { primaryTitle } from "@/lib/anime";
import type { StoredSeriesGroup } from "@/services/repositories/seriesGroupRepository";
import type { Anime } from "@/types/domain";

interface SeriesGroupEditorDialogProps {
  open: boolean;
  group: StoredSeriesGroup | null;
  animeToMove: Anime | null;
  groups: readonly StoredSeriesGroup[];
  following: readonly Anime[];
  onOpenChange: (open: boolean) => void;
  onCommitGroups: (
    groups: readonly EditableSeriesGroup[],
    successMessage: string,
  ) => Promise<boolean>;
}

const selectClassName =
  "h-10 w-full rounded-lg border border-input bg-white/[0.03] px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function SeriesGroupEditorDialog({
  open,
  group,
  animeToMove,
  groups,
  following,
  onOpenChange,
  onCommitGroups,
}: SeriesGroupEditorDialogProps) {
  const nameInputId = useId();
  const animeSelectId = useId();
  const groupSelectId = useId();
  const secondAnimeSelectId = useId();
  const [name, setName] = useState(() => group?.name ?? "");
  const [selectedAnimeId, setSelectedAnimeId] = useState("");
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [secondAnimeId, setSecondAnimeId] = useState("");
  const [busy, setBusy] = useState(false);

  const titleById = new Map(following.map((anime) => [anime.id, primaryTitle(anime)]));
  const availableAnime = following.filter((anime) => !group?.animeIds.includes(anime.id));
  const availableGroups = groups.filter(
    (entry) => entry.id !== group?.id && entry.animeIds.length >= 2,
  );
  const otherAnime = following.filter((anime) => anime.id !== animeToMove?.id);

  async function commit(nextGroups: readonly EditableSeriesGroup[]): Promise<void> {
    setBusy(true);
    try {
      if (await onCommitGroups(nextGroups, ui.following.groupUpdated)) {
        onOpenChange(false);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100vh-3rem)] overflow-y-auto p-6">
        <DialogHeader>
          <DialogTitle>
            {group === null
              ? ui.following.groupEditor.newGroupTitle
              : ui.following.groupEditor.title(group.name)}
          </DialogTitle>
          <DialogDescription>{ui.following.groupEditor.description}</DialogDescription>
        </DialogHeader>

        {group !== null ? (
          <div className="mt-5 space-y-5">
            <section className="space-y-2">
              <Label htmlFor={nameInputId}>{ui.following.groupEditor.nameLabel}</Label>
              <div className="flex gap-2">
                <Input
                  id={nameInputId}
                  value={name}
                  maxLength={300}
                  onChange={(event) => {
                    setName(event.target.value);
                  }}
                />
                <Button
                  type="button"
                  disabled={busy || name.trim().length === 0 || name === group.name}
                  onClick={() => {
                    void commit(renameSeriesGroup(groups, group.id, name));
                  }}
                >
                  {ui.following.groupEditor.rename}
                </Button>
              </div>
            </section>

            {availableAnime.length > 0 ? (
              <section className="space-y-2">
                <Label htmlFor={animeSelectId}>{ui.following.groupEditor.chooseAnime}</Label>
                <div className="flex gap-2">
                  <select
                    id={animeSelectId}
                    className={selectClassName}
                    value={selectedAnimeId}
                    onChange={(event) => {
                      setSelectedAnimeId(event.target.value);
                    }}
                  >
                    <option value="">{ui.following.groupEditor.chooseAnimePlaceholder}</option>
                    {availableAnime.map((anime) => (
                      <option key={anime.id} value={anime.id}>
                        {primaryTitle(anime)}
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    disabled={busy || selectedAnimeId === ""}
                    onClick={() => {
                      void commit(
                        moveAnimeIntoSeriesGroup(
                          groups,
                          group.id,
                          Number(selectedAnimeId),
                          titleById,
                        ),
                      );
                    }}
                  >
                    {ui.following.groupEditor.moveInto}
                  </Button>
                </div>
              </section>
            ) : null}

            {availableGroups.length > 0 ? (
              <section className="space-y-2">
                <Label htmlFor={groupSelectId}>{ui.following.groupEditor.chooseGroup}</Label>
                <div className="flex gap-2">
                  <select
                    id={groupSelectId}
                    className={selectClassName}
                    value={selectedGroupId}
                    onChange={(event) => {
                      setSelectedGroupId(event.target.value);
                    }}
                  >
                    <option value="">{ui.following.groupEditor.chooseGroupPlaceholder}</option>
                    {availableGroups.map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.name}
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    disabled={busy || selectedGroupId === ""}
                    onClick={() => {
                      void commit(mergeSeriesGroups(groups, group.id, selectedGroupId));
                    }}
                  >
                    {ui.following.groupEditor.merge}
                  </Button>
                </div>
              </section>
            ) : null}

            <div className="border-t border-white/[0.08] pt-4">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  void commit(ungroupSeries(groups, group.id, titleById));
                }}
              >
                {ui.following.groupEditor.ungroup}
              </Button>
            </div>
          </div>
        ) : animeToMove !== null ? (
          <div className="mt-5 space-y-5">
            {availableGroups.length > 0 ? (
              <section className="space-y-2">
                <Label htmlFor={groupSelectId}>{ui.following.groupEditor.chooseGroup}</Label>
                <div className="flex gap-2">
                  <select
                    id={groupSelectId}
                    className={selectClassName}
                    value={selectedGroupId}
                    onChange={(event) => {
                      setSelectedGroupId(event.target.value);
                    }}
                  >
                    <option value="">{ui.following.groupEditor.chooseGroupPlaceholder}</option>
                    {availableGroups.map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.name}
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    disabled={busy || selectedGroupId === ""}
                    onClick={() => {
                      void commit(
                        moveAnimeIntoSeriesGroup(
                          groups,
                          selectedGroupId,
                          animeToMove.id,
                          titleById,
                        ),
                      );
                    }}
                  >
                    {ui.following.groupEditor.moveInto}
                  </Button>
                </div>
              </section>
            ) : null}

            {otherAnime.length > 0 ? (
              <section className="space-y-2">
                <Label htmlFor={nameInputId}>{ui.following.groupEditor.nameLabel}</Label>
                <Input
                  id={nameInputId}
                  value={name}
                  placeholder={ui.following.groupEditor.createNamePlaceholder}
                  maxLength={300}
                  onChange={(event) => {
                    setName(event.target.value);
                  }}
                />
                <Label htmlFor={secondAnimeSelectId}>{ui.following.groupEditor.chooseSecondAnime}</Label>
                <select
                  id={secondAnimeSelectId}
                  className={selectClassName}
                  value={secondAnimeId}
                  onChange={(event) => {
                    setSecondAnimeId(event.target.value);
                  }}
                >
                  <option value="">{ui.following.groupEditor.chooseAnimePlaceholder}</option>
                  {otherAnime.map((anime) => (
                    <option key={anime.id} value={anime.id}>
                      {primaryTitle(anime)}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  disabled={busy || name.trim().length === 0 || secondAnimeId === ""}
                  onClick={() => {
                    void commit(
                      createManualSeriesGroup(
                        groups,
                        animeToMove.id,
                        Number(secondAnimeId),
                        name,
                        titleById,
                      ),
                    );
                  }}
                >
                  {ui.following.groupEditor.create}
                </Button>
              </section>
            ) : (
              <p className="text-sm text-muted-foreground">{ui.following.groupEditor.noOtherAnime}</p>
            )}
          </div>
        ) : null}

        <DialogFooter className="mt-6">
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => {
              onOpenChange(false);
            }}
          >
            {ui.common.cancel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
