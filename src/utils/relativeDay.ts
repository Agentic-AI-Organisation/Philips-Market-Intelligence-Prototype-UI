const DAY_MS = 86_400_000;

function startOfLocalDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/**
 * Calendar-day relative label in the viewer's local time zone:
 * "Today", "Yesterday", "3 days ago", "2 weeks ago", "1 month ago",
 * "2 years ago". Future dates (clock skew) count as "Today".
 * Pass `{ lowercase: true }` for mid-sentence use ("Sent yesterday").
 */
export function formatRelativeDay(
  iso: string | Date,
  now: Date = new Date(),
  { lowercase = false }: { lowercase?: boolean } = {}
): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return '';
  // Math.round absorbs the ±1h of a DST change between the two days.
  const days = Math.max(
    0,
    Math.round((startOfLocalDay(now) - startOfLocalDay(date)) / DAY_MS)
  );

  let label: string;
  if (days === 0) label = 'Today';
  else if (days === 1) label = 'Yesterday';
  else if (days < 7) label = `${days} days ago`;
  else if (days < 30) label = plural(Math.floor(days / 7), 'week');
  else if (days < 365) label = plural(Math.floor(days / 30), 'month');
  else label = plural(Math.floor(days / 365), 'year');

  return lowercase ? label.charAt(0).toLowerCase() + label.slice(1) : label;
}

function plural(n: number, unit: string): string {
  return `${n} ${unit}${n === 1 ? '' : 's'} ago`;
}
