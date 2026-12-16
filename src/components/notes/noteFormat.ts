import type { NoteSummary } from '~/api/notes';

export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Try again.';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "2 Dec", or "2 Dec 2025" outside the current year. */
export function formatShortDate(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}

/** "just now", "5 min ago", "3 h ago", "2 d ago", then a date. */
export function formatAgo(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diff = Math.max(0, now.getTime() - date.getTime());
  if (diff < MINUTE) return 'just now';
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)} min ago`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)} h ago`;
  if (diff < 7 * DAY) return `${Math.floor(diff / DAY)} d ago`;
  return formatShortDate(iso, now);
}

/** "Edited 3 h ago · Created 2 Dec". */
export function noteDates(
  note: Pick<NoteSummary, 'created_at' | 'updated_at'>,
  now: Date = new Date()
): string {
  const created = `Created ${formatShortDate(note.created_at, now)}`;
  // A note that was never edited after creating it only shows Created.
  if (note.updated_at === note.created_at) return created;
  return `Edited ${formatAgo(note.updated_at, now)} · ${created}`;
}

/**
 * The text under a list row's title. When the note has no title, its
 * display_title is the body's first line, so that line isn't repeated.
 */
export function snippet(note: Pick<NoteSummary, 'title' | 'preview'>): string {
  let text = note.preview.replace(/\r\n?/g, '\n').trimStart();
  if (!note.title.trim()) {
    const newline = text.indexOf('\n');
    text = newline === -1 ? '' : text.slice(newline + 1);
  }
  return text.replace(/\s+/g, ' ').trim();
}
