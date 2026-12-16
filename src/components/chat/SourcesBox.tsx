import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';

import type { ChatSource } from '~/api/client';
import {
  LIST_SOURCE_GROUPS,
  SOURCE_GROUP_LABEL,
  sourceGroup,
} from '~/utils/chatSources';

import { ChatSourceItem } from './ChatSourceItem';
import { SOURCE_GROUP_ICON } from './sourceGroupIcons';

/**
 * "Sources used (N)" under an assistant answer:
 * every source of the answer once, grouped by type, each row as in a
 * chip's hover card. Collapsed by default so the answer stays in focus.
 * Used by Chat Assistant and the AI Assistant, for chip and older [n]
 * answers alike.
 */
export function SourcesBox({ sources }: { sources: ChatSource[] }) {
  const [open, setOpen] = useState(false);
  const listId = useId();

  // `sources` holds one entry per source (unique index), whatever the chips.
  const groups = LIST_SOURCE_GROUPS.map((group) => ({
    group,
    items: sources
      .filter((s) => sourceGroup(s) === group)
      .sort((a, b) => a.index - b.index),
  })).filter((g) => g.items.length > 0);

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={listId}
        className="flex w-full items-center gap-2 px-3.5 py-2.5 text-left transition-colors hover:bg-slate-50 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
      >
        <span className="text-xs font-semibold text-slate-800">
          Sources used
        </span>
        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
          {sources.length}
        </span>
        <ChevronDown
          size={14}
          aria-hidden="true"
          className={`ml-auto text-slate-400 transition-transform duration-base ease-standard ${open ? '' : '-rotate-90'}`}
        />
      </button>
      {open && (
        <div
          id={listId}
          className="animate-collapse-in space-y-3 border-t border-slate-100 px-3.5 py-3"
        >
          {groups.map(({ group, items }) => {
            const Icon = SOURCE_GROUP_ICON[group];
            return (
              <section key={group} aria-label={SOURCE_GROUP_LABEL[group]}>
                <h4 className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                  <Icon size={12} aria-hidden="true" />
                  {SOURCE_GROUP_LABEL[group]}
                </h4>
                <div className="space-y-2.5">
                  {items.map((source) => (
                    <ChatSourceItem key={source.index} source={source} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
