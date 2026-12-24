export type BoardGroupsMap = Record<string, string[]>;

export function pruneBoardGroups(groups: BoardGroupsMap, liveIds: ReadonlySet<string>): BoardGroupsMap {
  const next: BoardGroupsMap = {};
  for (const [groupId, memberIds] of Object.entries(groups)) {
    const alive = [...new Set(memberIds.filter((id) => liveIds.has(id)))];
    if (alive.length >= 2) next[groupId] = alive;
  }
  return next;
}

export function expandIdsWithGroups(
  selectedIds: ReadonlySet<string>,
  groups: BoardGroupsMap | undefined,
  liveIds: ReadonlySet<string>
): Set<string> {
  const expanded = new Set<string>();
  for (const id of selectedIds) {
    if (liveIds.has(id)) expanded.add(id);
  }
  if (!groups || expanded.size === 0) return expanded;

  let changed = true;
  while (changed) {
    changed = false;
    for (const memberIds of Object.values(groups)) {
      if (!memberIds.some((id) => expanded.has(id))) continue;
      for (const id of memberIds) {
        if (liveIds.has(id) && !expanded.has(id)) {
          expanded.add(id);
          changed = true;
        }
      }
    }
  }
  return expanded;
}

export function groupElementIds(
  groups: BoardGroupsMap | undefined,
  selectedIds: ReadonlySet<string>,
  makeGroupId: () => string
): { groups: BoardGroupsMap; groupId: string; memberIds: string[] } | null {
  const unique = [...selectedIds].filter((id) => id.length > 0);
  if (unique.length < 2) return null;
  const memberSet = new Set(unique);
  const next: BoardGroupsMap = {};
  if (groups) {
    for (const [gid, ids] of Object.entries(groups)) {
      const remaining = ids.filter((id) => !memberSet.has(id));
      if (remaining.length >= 2) next[gid] = remaining;
    }
  }
  const groupId = makeGroupId();
  next[groupId] = unique;
  return { groups: next, groupId, memberIds: unique };
}

export function ungroupElementIds(
  groups: BoardGroupsMap | undefined,
  selectedIds: ReadonlySet<string>
): { groups: BoardGroupsMap; removed: number } {
  const next: BoardGroupsMap = {};
  let removed = 0;
  if (!groups) return { groups: next, removed };
  for (const [gid, ids] of Object.entries(groups)) {
    if (ids.some((id) => selectedIds.has(id))) {
      removed += 1;
      continue;
    }
    if (ids.length >= 2) next[gid] = [...ids];
  }
  return { groups: next, removed };
}

export function hasGroupInSelection(
  groups: BoardGroupsMap | undefined,
  selectedIds: ReadonlySet<string>
): boolean {
  if (!groups || selectedIds.size === 0) return false;
  return Object.values(groups).some((ids) => ids.length >= 2 && ids.some((id) => selectedIds.has(id)));
}
