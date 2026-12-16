import type { MeetingItem } from '~/api/meetings';

const DAY = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
});
const TIME = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
});

/** e.g. "Tue, Dec 2 · 10:00 – 11:00" (viewer's locale and time zone). */
export function formatMeetingWhen(m: Pick<MeetingItem, 'start_at' | 'end_at'>) {
  const start = new Date(m.start_at);
  const end = new Date(m.end_at);
  return `${DAY.format(start)} · ${TIME.format(start)} – ${TIME.format(end)}`;
}

export function formatMeetingMode(m: Pick<MeetingItem, 'mode' | 'location'>) {
  return `${m.mode === 'virtual' ? 'Virtual' : 'In person'} · ${m.location}`;
}
