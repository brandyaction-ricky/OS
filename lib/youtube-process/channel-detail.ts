import { attention, cell, day, eventDate, late, upcoming, workError, type Group, type Piece } from "./publishing.ts";

function latest(a: Piece, b: Piece) {
  const time = (item: Piece) => item.at ? Date.parse(item.at) : -Infinity;
  return time(b) - time(a) || a.id.localeCompare(b.id);
}

export function channelDetail(group: Group, date: string, days: string[], now: number) {
  const today = day(now);
  const selected = cell(group, date, today);
  const week = days.map(d => ({ date: d, ...cell(group, d, today) }));
  const dates = new Set(days);
  const history = group.items.filter(i => i.state === "published").sort(latest);
  const published = history.filter(i => eventDate(i) === date);
  const weekly = history.filter(i => dates.has(eventDate(i)));

  // A plan without a confirmed time stays on today's list until the KST day ends.
  function dueTime(item: Piece) {
    if (!item.due) return Infinity;
    const time = Date.parse(item.due);
    if (item.due.length > 10 && (item.state === "scheduled" || time >= now)) return time;
    return Date.parse(eventDate(item) + "T23:59:59.999+09:00");
  }
  const soonest = (a: Piece, b: Piece) => dueTime(a) - dueTime(b) || latest(a, b);
  const priority = (i: Piece) => i.state === "blocked" ? 0 : late(i, now) ? 1 : attention(i, now) ? 2 : 3;
  const pending = group.items.filter(i => i.state !== "published" && i.state !== "held")
    .sort((a, b) => priority(a) - priority(b) || soonest(a, b));
  const errors = pending.filter(workError);
  const notices = pending.filter(i => !workError(i) && attention(i, now));
  const scheduled = pending.filter(i => upcoming(i, now)).sort(soonest);
  const working = pending.filter(i => i.state === "ai" || i.state === "work")
    .sort((a, b) => Number(b.state === "ai") - Number(a.state === "ai") || latest(a, b));
  const held = group.items.filter(i => i.state === "held").sort(latest);

  const confirmed = date <= today && selected.verified && selected.target > 0;
  return {
    selected, week, published, weekly, scheduled, working, notices, errors, held, history, pending,
    missingLong: confirmed ? Math.max(0, selected.target - selected.long) : null,
    missingShorts: confirmed ? Math.max(0, selected.target - selected.shorts) : null,
  };
}

export type ChannelDetail = ReturnType<typeof channelDetail>;
