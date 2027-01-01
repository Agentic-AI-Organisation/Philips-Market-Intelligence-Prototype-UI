import type { ChatSource } from '~/api/client';
import {
  LIST_SOURCE_GROUPS,
  SOURCE_GROUP_LABEL,
  sourceGroup,
} from '~/utils/chatSources';

import { ChatSourceItem } from './ChatSourceItem';
import { SOURCE_GROUP_ICON } from './sourceGroupIcons';

/**
 * Every source of an assistant answer once, grouped by type, each row as in
 * a chip's hover card. Shown in Chat Assistant's Sources side panel (see
 * ./SourcesPanel.tsx), for chip and older [n] answers alike.
 */
export function SourcesList({ sources }: { sources: ChatSource[] }) {
  // `sources` holds one entry per source (unique index), whatever the chips.
  const groups = LIST_SOURCE_GROUPS.map((group) => ({
    group,
    items: sources
      .filter((s) => sourceGroup(s) === group)
      .sort((a, b) => a.index - b.index),
  })).filter((g) => g.items.length > 0);

  return (
    <div className="space-y-4">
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
  );
}
