import { BookOpenText } from 'lucide-react';

import type { ChatSource } from '~/api/client';

import { Sheet } from '../admin/Sheet';
import { SourcesList } from './SourcesBox';

/** Book icon next to Copy under an answer: opens its Sources side panel. */
export function ViewSourcesButton({
  count,
  onClick,
}: {
  count: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="View sources"
      aria-label={`View sources (${count})`}
      aria-haspopup="dialog"
      // Same look as CopyResponseButton, so the two read as one row.
      className="inline-flex items-center rounded-lg px-1.5 py-1 text-xs text-slate-400 transition-colors hover:bg-white hover:text-brand-600 hover:shadow-xs focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500"
    >
      <BookOpenText className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  );
}

/**
 * Right side panel listing every source of one answer, grouped by type.
 * `sources` stays set while the panel animates out; the caller clears it
 * in `onClose`.
 */
export function SourcesSheet({
  sources,
  onClose,
}: {
  sources: ChatSource[] | null;
  onClose: () => void;
}) {
  const count = sources?.length ?? 0;
  return (
    <Sheet
      open={sources !== null}
      onClose={onClose}
      title="Sources"
      description={`${count} ${count === 1 ? 'source' : 'sources'} used in this response`}
    >
      {sources && <SourcesList sources={sources} />}
    </Sheet>
  );
}
