import { Loader2, X } from 'lucide-react';

import type { SignalGenerationGroup } from './signalGenerationTracker';

/**
 * Combined progress for one or more row/multi-row/cell signal refreshes —
 * unlike SignalGenerationBadge (anchored to a single column header), a
 * refresh usually spans several columns at once, so this renders as a
 * standalone banner instead. Rendered once per in-flight group; the caller
 * maps over useSignalGeneration().groups.
 */
export function SignalGenerationGroupBanner({
  group,
  onDismiss,
}: {
  group: SignalGenerationGroup;
  onDismiss: (groupId: string) => void;
}) {
  const done = group.completed + group.failed;
  const text =
    group.status === 'queued' || group.total === 0
      ? `${group.running} — starting…`
      : `${group.running} — ${done}/${group.total} done`;
  return (
    <div
      role="status"
      className="flex items-center justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm text-brand-700"
    >
      <span className="flex items-center gap-2">
        <Loader2 size={14} className="animate-spin" aria-hidden="true" />
        {text}
      </span>
      <button
        type="button"
        aria-label="Stop watching this refresh"
        title="Stop watching — the refresh keeps running, results still fill in as each account finishes"
        onClick={() => onDismiss(group.groupId)}
        className="flex h-6 w-6 items-center justify-center rounded-md text-brand-600 outline-hidden hover:bg-brand-100 focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        <X size={14} aria-hidden="true" />
      </button>
    </div>
  );
}
