import type { LastRunStatus, ScheduleConfig } from '~/api/scheduling';
import {
  describeFrequency,
  formatInZone,
  formatRelative,
  formatTimeOfDay,
  formatUtc,
  zoneAbbreviation,
} from '~/utils/scheduleTime';

/**
 * Dispatch status only confirms the run was handed off for research — not
 * whether the research finished. Never label this "completed".
 */
export function DispatchBadge({ status }: { status: LastRunStatus }) {
  if (!status) return null;
  const failed = status === 'dispatch_failed';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
        failed
          ? 'bg-red-50 text-red-700 ring-red-600/20'
          : 'bg-emerald-50 text-emerald-700 ring-emerald-600/20'
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${failed ? 'bg-red-600' : 'bg-emerald-600'}`}
      />
      {failed ? 'Send failed' : 'Sent for research'}
    </span>
  );
}

export function Cadence({ row }: { row: ScheduleConfig }) {
  return (
    <span className="flex flex-col gap-0.5">
      <span className="text-sm font-medium text-gray-800">
        {describeFrequency(row)}
      </span>
      <span className="text-xs text-gray-500">
        {formatTimeOfDay(row.time_of_day)} · {row.timezone}
      </span>
    </span>
  );
}

export function ZonedTime({
  iso,
  timeZone,
  empty = '—',
}: {
  iso: string | null;
  timeZone: string;
  empty?: string;
}) {
  if (!iso) return <span className="text-sm text-gray-500">{empty}</span>;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime()))
    return <span className="text-sm text-gray-500">{empty}</span>;
  return (
    <span
      className="flex cursor-default flex-col gap-0.5"
      title={formatUtc(date)}
    >
      <span className="text-sm text-gray-800">
        {formatInZone(date, timeZone)}{' '}
        <span className="text-xs text-gray-500">
          {zoneAbbreviation(date, timeZone)}
        </span>
      </span>
      <span className="text-xs text-gray-500">{formatRelative(date)}</span>
    </span>
  );
}
