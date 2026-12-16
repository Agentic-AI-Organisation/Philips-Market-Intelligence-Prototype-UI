import { CheckCircle2, Loader2, Plus } from 'lucide-react';
import type { ReactNode } from 'react';

import { formatBytes, type UploadRules } from '~/api/documents';

import { FileBadge } from './FileBadge';
import {
  fitsLimits,
  isTickable,
  selectionTotals,
  type BatchFile,
} from './batchFiles';

interface FileSelectionListProps {
  files: BatchFile[];
  rules: UploadRules;
  /** Uploading: everything is read-only. */
  busy: boolean;
  onChange: (id: string, patch: Partial<BatchFile>) => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onAddFiles: () => void;
  /** Files dropped onto the list. */
  onDropFiles: (files: FileList) => void;
}

/**
 * The files of a multi-file or zip upload. Usable files can be ticked and
 * renamed within the batch limits; the rest stay listed, greyed out, with
 * the reason.
 */
export function FileSelectionList({
  files,
  rules,
  busy,
  onChange,
  onSelectAll,
  onClearSelection,
  onAddFiles,
  onDropFiles,
}: FileSelectionListProps) {
  const { count, bytes } = selectionTotals(files);
  const limitText = `You can upload up to ${rules.batch_max_files} files and ${formatBytes(rules.batch_max_bytes)} at a time. Untick a file to choose this one.`;

  return (
    <div
      className="overflow-hidden rounded-xl border border-gray-200"
      onDragOver={(e) => {
        if (!busy) e.preventDefault();
      }}
      onDrop={(e) => {
        e.preventDefault();
        if (!busy) onDropFiles(e.dataTransfer.files);
      }}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-gray-100 bg-gray-50/70 px-3 py-2">
        <span className="text-xs text-gray-600" aria-live="polite">
          <span className="font-medium text-gray-900">
            {count} of {rules.batch_max_files}
          </span>{' '}
          selected · {formatBytes(bytes)}
        </span>
        <div className="ml-auto flex items-center gap-1">
          <HeaderButton onClick={onSelectAll} disabled={busy}>
            Select all
          </HeaderButton>
          <HeaderButton onClick={onClearSelection} disabled={busy || !count}>
            Clear selection
          </HeaderButton>
          <HeaderButton onClick={onAddFiles} disabled={busy}>
            <Plus size={13} aria-hidden="true" />
            Add files
          </HeaderButton>
        </div>
      </div>

      <ul className="max-h-[26rem] divide-y divide-gray-100 overflow-y-auto">
        {files.map((file) => (
          <FileRow
            key={file.id}
            file={file}
            busy={busy}
            nameMax={rules.name_max}
            blockedByLimit={
              !file.selected &&
              isTickable(file) &&
              !fitsLimits(file, files, rules)
            }
            limitText={limitText}
            onChange={(patch) => onChange(file.id, patch)}
          />
        ))}
      </ul>
    </div>
  );
}

function HeaderButton({
  onClick,
  disabled,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50 disabled:cursor-not-allowed disabled:text-gray-400 disabled:hover:bg-transparent"
    >
      {children}
    </button>
  );
}

function FileRow({
  file,
  busy,
  nameMax,
  blockedByLimit,
  limitText,
  onChange,
}: {
  file: BatchFile;
  busy: boolean;
  nameMax: number;
  blockedByLimit: boolean;
  limitText: string;
  onChange: (patch: Partial<BatchFile>) => void;
}) {
  const greyed = file.problem !== null;
  const done = file.status === 'done';
  const locked = busy || done || file.status === 'unreadable';
  const checkboxDisabled = locked || greyed || blockedByLimit;
  const nameMissing = file.selected && isTickable(file) && !file.name.trim();
  const noteId = `${file.id}-note`;
  const origin = file.source ? `${file.source} › ${file.path}` : file.fileName;

  return (
    <li
      data-testid={`batch-file-${file.path ?? file.fileName}`}
      className={`flex items-start gap-3 px-3 py-2.5 ${
        greyed ? 'bg-gray-50/70' : done ? 'bg-emerald-50/40' : 'bg-white'
      }`}
    >
      <span
        className="mt-2.5 flex shrink-0"
        title={blockedByLimit ? limitText : (file.problem ?? undefined)}
      >
        <input
          type="checkbox"
          checked={file.selected && (isTickable(file) || done)}
          disabled={checkboxDisabled}
          onChange={(e) => onChange({ selected: e.target.checked })}
          aria-label={`Upload ${file.fileName}`}
          aria-describedby={greyed || blockedByLimit ? noteId : undefined}
          className="h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-40"
        />
      </span>
      <span className={greyed ? 'opacity-50' : undefined}>
        <FileBadge fileName={file.fileName} />
      </span>

      <div className="min-w-0 flex-1">
        {greyed ? (
          <p
            className="truncate py-1.5 text-sm font-medium text-gray-500"
            title={file.fileName}
          >
            {file.fileName}
          </p>
        ) : (
          <input
            value={file.name}
            maxLength={nameMax}
            disabled={locked}
            onChange={(e) => onChange({ name: e.target.value })}
            aria-label={`Name for ${file.fileName}`}
            aria-invalid={nameMissing || undefined}
            placeholder="Document name"
            className={`w-full rounded-lg border px-2.5 py-1.5 text-sm text-gray-900 focus:border-brand-500 focus:outline-hidden focus:ring-2 focus:ring-brand-500/15 disabled:bg-transparent disabled:text-gray-600 ${
              nameMissing ? 'border-red-300' : 'border-gray-200'
            } ${locked ? 'border-transparent px-0' : ''}`}
          />
        )}
        <p className="mt-0.5 truncate text-xs text-gray-500" title={origin}>
          {formatBytes(file.size)} · {origin}
        </p>
        {greyed && (
          <p id={noteId} className="mt-0.5 text-xs font-medium text-gray-600">
            {file.problem}
          </p>
        )}
        {blockedByLimit && (
          <p id={noteId} className="sr-only">
            {limitText}
          </p>
        )}
        {nameMissing && (
          <p className="mt-0.5 text-xs text-red-600">Enter a name.</p>
        )}
        {(file.status === 'failed' || file.status === 'unreadable') &&
          file.error && (
            <p className="mt-0.5 text-xs text-red-600">{file.error}</p>
          )}
      </div>

      <div className="mt-2 w-4 shrink-0">
        {file.status === 'uploading' && (
          <span role="img" aria-label="Uploading">
            <Loader2
              size={16}
              className="animate-spin text-brand-600"
              aria-hidden="true"
            />
          </span>
        )}
        {done && (
          <span role="img" aria-label="Uploaded">
            <CheckCircle2
              size={16}
              className="text-emerald-600"
              aria-hidden="true"
            />
          </span>
        )}
      </div>
    </li>
  );
}
