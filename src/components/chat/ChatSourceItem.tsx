import type { ChatSource } from '~/api/client';

import { SourceDetails } from './SourceDetails';

/**
 * One numbered row of the "Sources used" list. Shared by the floating AI
 * Assistant (PanelChat) and the full-page Chat Assistant (MessageThread);
 * the row itself (SourceDetails) is the same as in a chip's hover card.
 */
export function ChatSourceItem({ source }: { source: ChatSource }) {
  return (
    <div className="flex items-start gap-2 text-xs">
      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded bg-brand-50 text-[10px] font-bold text-brand-700">
        {source.index}
      </span>
      <div className="min-w-0 flex-1">
        <SourceDetails source={source} />
      </div>
    </div>
  );
}
