import { AlertCircle, Check, CheckCircle2, Loader2, Plus } from 'lucide-react';

import type { Candidate } from './batchFiles';
import { FileBadge } from './FileBadge';
import { MAX_BATCH_BYTES, MAX_BATCH_FILES, formatBytes } from './fileKinds';

/** failed = upload failed, can retry; blocked = couldn't be read from the zip, can't retry. */
export type RowStatus = 'idle' | 'uploading' | 'done' | 'failed' | 'blocked';

export interface BatchRow {
  candidate: Candidate;
  name: string;
  status: RowStatus;
  error: string | null;
}

const NAME_MAX = 120;

/**
 * The files picked for upload (several files and/or the contents of zips):
 * usable ones can be ticked and renamed, the rest are greyed out with the
 * reason. Shows progress per file while uploading.
 */
export function FileSelectionList({
  rows,
  selected,
  busy,
  onToggle,
  onSelectAll,
  onClearSelection,
  onRename,
  onAddMore,
}: {
  rows: BatchRow[];
  selected: Set<string>;
  busy: boolean;
  onToggle: (id: string) => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onRename: (id: string, name: string) => void;
  onAddMore: () => void;
}) {
  const picked = rows.filter((r) => selected.has(r.candidate.id));
  const pickedBytes = picked.reduce((sum, r) => sum + r.candidate.size, 0);
  const uploaded = rows.filter((r) => r.status === 'done').length;
  const usable = rows.filter(
    (r) => !r.candidate.problem && (r.status === 'idle' || r.status === 'failed' || r.status === 'uploading')
  );
  const skipped = rows.length - usable.length - uploaded;
  const atFileLimit = picked.length >= MAX_BATCH_FILES;
  const anyDone = uploaded > 0;

  return (
    <div className="overflow-hidden rounded-xl border border-gray-200">
      <div className="flex items-center justify-between gap-3 border-b border-gray-200 bg-gray-50/70 px-3 py-2">
        <p className="text-xs text-gray-600">
          <span className="font-medium text-gray-900">
            {picked.length} of {usable.length} selected
          </span>{' '}
          · {formatBytes(pickedBytes)}
          {uploaded > 0 && <span className="text-emerald-700"> · {uploaded} uploaded</span>}
          {skipped > 0 && <span className="text-gray-500"> · {skipped} can't be uploaded</span>}
        </p>
        {!busy && !anyDone && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={picked.length > 0 ? onClearSelection : onSelectAll}
              className="rounded-md px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50"
            >
              {picked.length > 0 ? 'Clear selection' : 'Select all'}
            </button>
            <button
              type="button"
              onClick={onAddMore}
              className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50"
            >
              <Plus size={13} />
              Add files
            </button>
          </div>
        )}
      </div>

      <ul className="max-h-[22rem] divide-y divide-gray-100 overflow-y-auto">
        {rows.map((row) => {
          const { candidate } = row;
          const isPicked = selected.has(candidate.id);
          const wouldExceed =
            !isPicked && (atFileLimit || pickedBytes + candidate.size > MAX_BATCH_BYTES);
          const locked =
            Boolean(candidate.problem) || row.status === 'done' || row.status === 'blocked' || busy;
          const disabled = locked || wouldExceed;
          const limitHint = atFileLimit
            ? `Up to ${MAX_BATCH_FILES} files per upload`
            : `Up to ${formatBytes(MAX_BATCH_BYTES)} per upload`;

          return (
            <li
              key={candidate.id}
              className={`flex items-center gap-3 px-3 py-2.5 ${
                candidate.problem ? 'bg-gray-50/60' : ''
              }`}
            >
              <button
                type="button"
                role="checkbox"
                aria-checked={isPicked}
                aria-label={`Upload ${candidate.fileName}`}
                disabled={disabled}
                title={!locked && wouldExceed ? limitHint : undefined}
                onClick={() => onToggle(candidate.id)}
                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                  isPicked
                    ? 'border-brand-600 bg-brand-600 text-white'
                    : disabled
                      ? 'cursor-not-allowed border-gray-200 bg-gray-100'
                      : 'border-gray-300 bg-white hover:border-brand-500'
                } ${isPicked && locked ? 'opacity-60' : ''}`}
              >
                {isPicked && <Check size={12} strokeWidth={3} />}
              </button>

              <span className={candidate.problem ? 'opacity-50' : ''}>
                <FileBadge fileName={candidate.fileName} size="sm" />
              </span>

              <div className="min-w-0 flex-1">
                {candidate.problem || !isPicked || locked ? (
                  <p
                    className={`truncate text-sm ${
                      candidate.problem ? 'text-gray-400' : 'font-medium text-gray-900'
                    }`}
                  >
                    {candidate.problem ? candidate.fileName : row.name}
                  </p>
                ) : (
                  <input
                    value={row.name}
                    maxLength={NAME_MAX}
                    aria-label={`Name for ${candidate.fileName}`}
                    onChange={(e) => onRename(candidate.id, e.target.value)}
                    className={`w-full rounded-md border bg-white px-2 py-1 text-sm font-medium text-gray-900 focus:border-brand-500 focus:outline-hidden focus:ring-2 focus:ring-brand-500/15 ${
                      row.name.trim() ? 'border-gray-200 hover:border-gray-300' : 'border-red-300'
                    }`}
                  />
                )}
                <p className="truncate text-[11px] text-gray-500" title={candidate.source ?? undefined}>
                  {candidate.problem ? (
                    <span className="font-medium text-amber-700">{candidate.problem}</span>
                  ) : (row.status === 'failed' || row.status === 'blocked') && row.error ? (
                    <span className="font-medium text-red-600">{row.error}</span>
                  ) : (
                    <>
                      {formatBytes(candidate.size)}
                      {candidate.source && <> · {candidate.source}</>}
                    </>
                  )}
                </p>
              </div>

              <RowState status={row.status} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function RowState({ status }: { status: RowStatus }) {
  if (status === 'uploading') {
    return <Loader2 size={16} className="shrink-0 animate-spin text-brand-600" aria-label="Uploading" />;
  }
  if (status === 'done') {
    return <CheckCircle2 size={16} className="shrink-0 text-emerald-600" aria-label="Uploaded" />;
  }
  if (status === 'failed' || status === 'blocked') {
    return <AlertCircle size={16} className="shrink-0 text-red-600" aria-label="Failed" />;
  }
  return null;
}
