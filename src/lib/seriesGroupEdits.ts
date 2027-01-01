export interface EditableSeriesGroup {
  id: string;
  name: string;
  groupingMode: "automatic" | "manual";
  animeIds: number[];
}

function findGroup(groups: readonly EditableSeriesGroup[], groupId: string): EditableSeriesGroup {
  const group = groups.find((entry) => entry.id === groupId);
  if (group === undefined) {
    throw new Error("Series group does not exist");
  }
  return group;
}

function makeManualGroup(group: EditableSeriesGroup, animeIds: number[], name = group.name) {
  return {
    ...group,
    id:
      group.groupingMode === "manual"
        ? group.id
        : `manual:${String(Math.min(...animeIds))}`,
    name,
    groupingMode: "manual" as const,
    animeIds,
  };
}

function makeStandaloneOverride(animeId: number, title: string): EditableSeriesGroup {
  return {
    id: `manual:solo:${String(animeId)}`,
    name: title,
    groupingMode: "manual",
    animeIds: [animeId],
  };
}

function validateGroupName(name: string): string {
  const trimmedName = name.trim();
  if (trimmedName.length === 0 || trimmedName.length > 300) {
    throw new Error("Series group name is invalid");
  }
  return trimmedName;
}

export function renameSeriesGroup(
  groups: readonly EditableSeriesGroup[],
  groupId: string,
  name: string,
): EditableSeriesGroup[] {
  const group = findGroup(groups, groupId);
  const renamed = makeManualGroup(group, group.animeIds, validateGroupName(name));
  return groups.map((entry) => (entry.id === groupId ? renamed : entry));
}

export function createManualSeriesGroup(
  groups: readonly EditableSeriesGroup[],
  firstAnimeId: number,
  secondAnimeId: number,
  name: string,
  standaloneTitles: ReadonlyMap<number, string>,
): EditableSeriesGroup[] {
  if (firstAnimeId === secondAnimeId) {
    throw new Error("A series group requires two different anime");
  }
  const groupName = validateGroupName(name);
  const selectedIds = new Set([firstAnimeId, secondAnimeId]);
  const next = groups.flatMap((group) => {
    if (!group.animeIds.some((id) => selectedIds.has(id))) {
      return [group];
    }
    const remaining = group.animeIds.filter((id) => !selectedIds.has(id));
    if (remaining.length >= 2) {
      return [{ ...group, animeIds: remaining }];
    }
    return remaining.map((animeId) =>
      makeStandaloneOverride(animeId, standaloneTitles.get(animeId) ?? String(animeId)),
    );
  });
  next.push({
    id: `manual:${String(Math.min(firstAnimeId, secondAnimeId))}`,
    name: groupName,
    groupingMode: "manual",
    animeIds: [firstAnimeId, secondAnimeId],
  });
  return next;
}

export function moveAnimeIntoSeriesGroup(
  groups: readonly EditableSeriesGroup[],
  groupId: string,
  animeId: number,
  standaloneTitles: ReadonlyMap<number, string>,
): EditableSeriesGroup[] {
  const target = findGroup(groups, groupId);
  if (target.animeIds.includes(animeId)) {
    return [...groups];
  }

  const source = groups.find(
    (group) => group.id !== groupId && group.animeIds.includes(animeId),
  );
  const next = groups.filter((group) => group.id !== groupId && group.id !== source?.id);
  if (source !== undefined) {
    const remaining = source.animeIds.filter((id) => id !== animeId);
    if (remaining.length === 1) {
      const remainingId = remaining[0];
      if (remainingId !== undefined) {
        next.push(
          makeStandaloneOverride(
            remainingId,
            standaloneTitles.get(remainingId) ?? String(remainingId),
          ),
        );
      }
    } else if (remaining.length > 1) {
      next.push({ ...source, animeIds: remaining });
    }
  }
  next.push(makeManualGroup(target, [...target.animeIds, animeId]));
  return next;
}

export function moveAnimeOutOfSeriesGroup(
  groups: readonly EditableSeriesGroup[],
  groupId: string,
  animeId: number,
  standaloneTitles: ReadonlyMap<number, string>,
): EditableSeriesGroup[] {
  const group = findGroup(groups, groupId);
  if (!group.animeIds.includes(animeId)) {
    throw new Error("Anime is not a member of this series group");
  }

  const remaining = group.animeIds.filter((id) => id !== animeId);
  const next = groups.filter((entry) => entry.id !== groupId);
  if (remaining.length >= 2) {
    next.push({ ...group, animeIds: remaining });
  } else if (remaining.length === 1) {
    const remainingId = remaining[0];
    if (remainingId !== undefined) {
      next.push(
        makeStandaloneOverride(
          remainingId,
          standaloneTitles.get(remainingId) ?? String(remainingId),
        ),
      );
    }
  }
  next.push(makeStandaloneOverride(animeId, standaloneTitles.get(animeId) ?? String(animeId)));
  return next;
}

export function ungroupSeries(
  groups: readonly EditableSeriesGroup[],
  groupId: string,
  standaloneTitles: ReadonlyMap<number, string>,
): EditableSeriesGroup[] {
  const group = findGroup(groups, groupId);
  return [
    ...groups.filter((entry) => entry.id !== groupId),
    ...group.animeIds.map((animeId) =>
      makeStandaloneOverride(animeId, standaloneTitles.get(animeId) ?? String(animeId)),
    ),
  ];
}

export function mergeSeriesGroups(
  groups: readonly EditableSeriesGroup[],
  targetGroupId: string,
  sourceGroupId: string,
): EditableSeriesGroup[] {
  if (targetGroupId === sourceGroupId) {
    throw new Error("Cannot merge a series group with itself");
  }
  const target = findGroup(groups, targetGroupId);
  const source = findGroup(groups, sourceGroupId);
  const mergedIds = [...new Set([...target.animeIds, ...source.animeIds])];
  const merged = makeManualGroup(target, mergedIds);
  return [...groups.filter((entry) => entry.id !== targetGroupId && entry.id !== sourceGroupId), merged];
}
