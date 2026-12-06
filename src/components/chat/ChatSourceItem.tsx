import { ExternalLink, FileText, StickyNote } from 'lucide-react';

import type { ChatSource } from '~/api/client';
import { Link } from '~/prototype/router';
import { downloadSource } from '~/components/documents/openFile';
import { sourceDetail, sourceUrl } from '~/utils/chatSources';

/**
 * One numbered source row. Shared by the floating AI Assistant (PanelChat)
 * and the full-page Chat Assistant (MessageThread) so both show identical
 * source information for the same conversation.
 */
export function ChatSourceItem({ source }: { source: ChatSource }) {
  const url = sourceUrl(source);
  const detail = sourceDetail(source);

  return (
    <div className="flex items-start gap-2 text-xs">
      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded bg-brand-50 text-[10px] font-bold text-brand-700">
        {source.index}
      </span>
      <div className="min-w-0 flex-1">
        {source.note_id && source.account_id ? (
          <Link
            to={`/accounts/${encodeURIComponent(source.account_id)}?tab=notes&note=${encodeURIComponent(source.note_id)}`}
            title="Open your note"
            className="flex max-w-full items-center gap-1 text-left font-medium text-slate-700 transition-colors hover:text-brand-600 hover:underline"
          >
            <StickyNote size={11} className="shrink-0 text-amber-500" />
            <span className="truncate">{source.title}</span>
          </Link>
        ) : source.document_id || source.attachment_id ? (
          <button
            type="button"
            onClick={() => void downloadSource(source)}
            title={`Download ${source.file_name ?? source.title}`}
            className="flex max-w-full items-center gap-1 text-left font-medium text-slate-700 transition-colors hover:text-brand-600 hover:underline"
          >
            <FileText size={11} className="shrink-0 text-brand-500" />
            <span className="truncate">{source.title}</span>
          </button>
        ) : url ? (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 font-medium text-slate-700 transition-colors hover:text-brand-600 hover:underline"
          >
            <span className="truncate">{source.title}</span>
            <ExternalLink size={11} className="shrink-0" />
          </a>
        ) : (
          <p className="font-medium text-slate-700">{source.title}</p>
        )}
        {detail && (
          <p className="mt-0.5 break-words text-[11px] text-slate-400">
            {detail}
          </p>
        )}
      </div>
    </div>
  );
}
