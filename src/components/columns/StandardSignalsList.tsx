import { ChevronDown, Loader2 } from 'lucide-react';
import { useState } from 'react';

import { signalTypeLabel } from '~/api/signals';
import type { StandardColumnOption } from '~/api/standardColumnPreferences';

export interface StandardSignalsListProps {
  options: StandardColumnOption[];
  pending: ReadonlySet<number>;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  onToggle: (id: number, show: boolean) => void;
}

/**
 * Checkbox list of the standard smart columns — checked ones are shown on
 * the Accounts table, unchecked ones are hidden. Only the user's view changes.
 */
export function StandardSignalsList({
  options,
  pending,
  isLoading,
  error,
  onRetry,
  onToggle,
}: StandardSignalsListProps) {
  // Ids of rows whose prompt instructions are expanded.
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set());
  const toggleExpanded = (id: number) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  if (error) {
    return (
      <div className="flex flex-col items-start gap-2 py-2">
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
        >
          Retry
        </button>
      </div>
    );
  }

  if (isLoading && options.length === 0) {
    return (
      <div className="flex flex-col gap-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-9 animate-pulse rounded-lg bg-gray-100" />
        ))}
      </div>
    );
  }

  if (options.length === 0) {
    return (
      <p className="py-2 text-sm text-gray-500">
        No standard columns available.
      </p>
    );
  }

  const shownCount = options.filter((o) => o.visible).length;

  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-gray-500">
        {shownCount} of {options.length} shown
      </p>
      <ul
        aria-label="Standard columns"
        className="flex flex-col divide-y divide-gray-100 rounded-xl border border-gray-200"
      >
        {options.map((option) => {
          const busy = pending.has(option.id);
          const label = signalTypeLabel(option.title);
          const isOpen = expanded.has(option.id);
          const promptId = `standard-signal-prompt-${option.id}`;
          return (
            <li key={option.id}>
              <div className="flex items-center gap-1 pr-2 hover:bg-gray-50">
                <label
                  className={`flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-3 text-sm text-gray-800 ${
                    busy ? 'cursor-wait' : 'cursor-pointer'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={option.visible}
                    disabled={busy}
                    onChange={(e) => onToggle(option.id, e.target.checked)}
                    className="h-4 w-4 shrink-0 accent-brand-600"
                  />
                  <span className="min-w-0 flex-1 truncate" title={label}>
                    {label}
                  </span>
                  {busy && (
                    <Loader2
                      size={14}
                      className="shrink-0 animate-spin text-gray-400"
                      aria-label="Saving"
                    />
                  )}
                </label>
                <button
                  type="button"
                  onClick={() => toggleExpanded(option.id)}
                  aria-expanded={isOpen}
                  aria-controls={promptId}
                  aria-label={`${isOpen ? 'Hide' : 'Show'} instructions for ${label}`}
                  title={isOpen ? 'Hide instructions' : 'Show instructions'}
                  className="shrink-0 rounded-md p-1 text-gray-400 outline-hidden hover:bg-gray-100 hover:text-gray-700 focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  <ChevronDown
                    size={16}
                    aria-hidden="true"
                    className={`transition-transform duration-base ease-standard ${isOpen ? 'rotate-180' : ''}`}
                  />
                </button>
              </div>
              {isOpen && (
                <div
                  id={promptId}
                  className="animate-collapse-in px-3 pb-3 pl-10"
                >
                  <p className="mb-1 text-xs font-medium text-gray-500">
                    Instructions
                  </p>
                  {option.prompt ? (
                    <p className="rounded-lg border border-gray-200 bg-gray-50 p-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words text-gray-700">
                      {option.prompt}
                    </p>
                  ) : (
                    <p className="text-xs text-gray-400">
                      No instructions available for this column.
                    </p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
