import { Pause, Pencil, Play } from 'lucide-react';
import type { ReactNode } from 'react';

import { type ClientSummary, type ResearchGroup } from '~/api/client';
import type { ScheduleConfig } from '~/api/scheduling';
import { formatInZone, formatUtc } from '~/utils/scheduleTime';

import { Cadence, DispatchBadge, ZonedTime } from './ScheduleBits';
import { Sheet } from './Sheet';
import { areaLabel } from './areaLabel';

interface ScheduleDetailsProps {
  row: ScheduleConfig | null;
  onClose: () => void;
  accountsById: Map<string, ClientSummary>;
  areasById: Map<string, ResearchGroup>;
  pending: boolean;
  onEdit: (row: ScheduleConfig) => void;
  onToggle: (row: ScheduleConfig, enabled: boolean) => void;
}

export function ScheduleDetails({
  row,
  onClose,
  accountsById,
  areasById,
  pending,
  onEdit,
  onToggle,
}: ScheduleDetailsProps) {
  return (
    <Sheet
      open={row !== null}
      onClose={onClose}
      title={row ? detailsTitle(row, accountsById) : ''}
      description={row ? detailsSubtitle(row, areasById) : undefined}
    >
      {row && (
        <div className="flex flex-col gap-6">
          <div className="flex items-center gap-2">
            <span
              className={`rounded-md px-1.5 py-0.5 text-xs font-medium ${
                row.is_enabled
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-gray-100 text-gray-500'
              }`}
            >
              {row.is_enabled ? 'Enabled' : 'Paused'}
            </span>
            <span className="text-xs text-gray-500">Schedule #{row.id}</span>
          </div>

          <DetailGroup title="Schedule">
            <DetailRow label="Cadence">
              <Cadence row={row} />
            </DetailRow>
            <DetailRow label="Next run">
              {row.is_enabled ? (
                <ZonedTime iso={row.next_run_at} timeZone={row.timezone} />
              ) : (
                <span className="text-sm text-gray-500">— (paused)</span>
              )}
            </DetailRow>
          </DetailGroup>

          <DetailGroup title="Last run">
            <DetailRow label="Triggered">
              <ZonedTime
                iso={row.last_triggered_at}
                timeZone={row.timezone}
                empty="Never run"
              />
            </DetailRow>
            <DetailRow label="Status">
              {row.last_run_status ? (
                <DispatchBadge status={row.last_run_status} />
              ) : (
                <span className="text-sm text-gray-500">—</span>
              )}
            </DetailRow>
            <p className="text-xs leading-relaxed text-gray-500">
              “Sent for research” only confirms the run was handed off — it
              doesn’t mean the research has finished.
            </p>
          </DetailGroup>

          <DetailGroup title="Audit">
            <DetailRow label="Created">
              <AuditValue
                iso={row.created_at}
                by={row.created_by}
                timeZone={row.timezone}
              />
            </DetailRow>
            <DetailRow label="Updated">
              <AuditValue
                iso={row.updated_at}
                by={row.updated_by}
                timeZone={row.timezone}
              />
            </DetailRow>
          </DetailGroup>

          <div className="flex justify-end gap-2 border-t border-gray-100 pt-4">
            <button
              type="button"
              disabled={pending}
              onClick={() => onToggle(row, !row.is_enabled)}
              className="flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
            >
              {row.is_enabled ? <Pause size={16} /> : <Play size={16} />}
              {pending ? 'Saving…' : row.is_enabled ? 'Pause' : 'Resume'}
            </button>
            <button
              type="button"
              onClick={() => onEdit(row)}
              className="flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
            >
              <Pencil size={16} /> Edit
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

function detailsTitle(
  row: ScheduleConfig,
  accountsById: Map<string, ClientSummary>
) {
  return accountsById.get(row.account_id)?.hospital_name ?? row.account_id;
}

function detailsSubtitle(
  row: ScheduleConfig,
  areasById: Map<string, ResearchGroup>
) {
  return `${areaLabel(areasById.get(row.research_group_id)?.name, row.research_group_id)} · ${row.account_id}`;
}

function DetailGroup({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-xs font-semibold tracking-wide text-gray-500 uppercase">
        {title}
      </h3>
      <dl className="flex flex-col gap-3">{children}</dl>
    </section>
  );
}

function DetailRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[6rem_1fr] items-start gap-3 text-sm">
      <dt className="text-gray-500">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function AuditValue({
  iso,
  by,
  timeZone,
}: {
  iso: string;
  by: string;
  timeZone: string;
}) {
  return (
    <span className="flex flex-col gap-0.5">
      <span className="text-sm text-gray-800">
        {formatInZone(iso, timeZone, { year: 'numeric' })}
      </span>
      <span className="text-xs text-gray-500">
        {by} · {formatUtc(iso)}
      </span>
    </span>
  );
}
