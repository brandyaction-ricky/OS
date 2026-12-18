export type OverviewInbox = {
  version: number;
  automatic: boolean;
  hidden: string[];
  kept: string[];
};

export type InboxChange = {
  version: number;
  automatic?: boolean;
  hide?: string[];
  restore?: string[];
};

export function emptyInbox(): OverviewInbox {
  return { version: 0, automatic: false, hidden: [], kept: [] };
}

// A restored result stays visible even if it still meets the automatic rule.
// Both overrides refer to one job, never to its project, stage or assignee.
export function applyInboxChange(current: OverviewInbox, change: InboxChange): OverviewInbox {
  if (change.version !== current.version) throw new Error("RECORD_VERSION_CONFLICT");
  const hide = new Set(change.hide);
  if (change.restore?.some(id => hide.has(id))) throw new Error("CONFLICTING_INBOX_CHANGE");
  const hidden = new Set(current.hidden);
  const kept = new Set(current.kept);
  const automatic = change.automatic ?? current.automatic;
  let changed = automatic !== current.automatic;
  for (const id of hide) {
    if (!hidden.has(id)) changed = true;
    hidden.add(id);
    kept.delete(id);
  }
  for (const id of change.restore ?? []) {
    if (!kept.has(id)) changed = true;
    kept.add(id);
    hidden.delete(id);
  }
  return changed
    ? { version: current.version + 1, automatic, hidden: [...hidden], kept: [...kept] }
    : current;
}
