import { Loader2 } from 'lucide-react';

import type { SignalGenerationJob } from './signalGenerationTracker';

/** "Generating 12/40" — shown next to a smart column while it regenerates. */
export function SignalGenerationBadge({
  job,
  className = '',
}: {
  job: SignalGenerationJob;
  className?: string;
}) {
  const done = job.completed + job.failed;
  const text =
    job.status === 'queued' || job.total === 0
      ? 'Starting…'
      : `Generating ${done}/${job.total}`;
  return (
    <span
      role="status"
      title={`Generating results for “${job.label}” across every account`}
      className={`inline-flex shrink-0 items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-brand-700 ${className}`}
    >
      <Loader2 size={11} className="animate-spin" aria-hidden="true" />
      {text}
    </span>
  );
}
