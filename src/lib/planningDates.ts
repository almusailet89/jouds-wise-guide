// Local-time date helpers for rescheduling tasks and events.

const pad = (n: number) => String(n).padStart(2, '0');

export const toDateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const toTimeInput = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

export const addDays = (d: Date, days: number) => {
  const next = new Date(d);
  next.setDate(next.getDate() + days);
  return next;
};

interface EventTimes {
  starts_at: string | null; ends_at: string | null;
  start_at: string | null; end_at: string | null;
}

/** New start and end for an event moved to `date` (and `time`, unless all-day), keeping its length. */
export const movedEventTimes = (event: EventTimes, date: string, time: string): EventTimes => {
  const oldStart = event.starts_at ?? event.start_at;
  const oldEnd = event.ends_at ?? event.end_at;
  const start = new Date(`${date}T${time || '00:00'}:00`);
  const length = oldStart && oldEnd ? new Date(oldEnd).getTime() - new Date(oldStart).getTime() : null;
  const starts = start.toISOString();
  const ends = length === null ? null : new Date(start.getTime() + Math.max(0, length)).toISOString();
  return { starts_at: starts, start_at: starts, ends_at: ends, end_at: ends };
};
