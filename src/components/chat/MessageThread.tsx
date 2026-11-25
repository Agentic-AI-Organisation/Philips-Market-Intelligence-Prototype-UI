import { Bookmark, Bot, ChevronDown, Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import type { ChatSource } from '~/api/client';
import type { ChatMessage } from '~/context/chatStore';

import { ChatMarkdown } from '../ChatMarkdown';
import { UserAvatar } from '../UserAvatar';
import { MessageAttachments, PendingStatus } from './attachments';
import { ChatSourceItem } from './ChatSourceItem';

interface MessageThreadProps {
  messages: ChatMessage[];
  pending: boolean;
  loading: boolean;
  /** Opens the "save this question as a prompt" dialog for a user message. */
  onSaveMessage: (text: string) => void;
}

/**
 * "Sources" box under an assistant answer — its own bordered card with a
 * header count. Expanded by default, collapsible for long lists.
 */
function SourcesBox({ sources }: { sources: ChatSource[] }) {
  const [open, setOpen] = useState(true);

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-3.5 py-2.5 text-left transition-colors hover:bg-slate-50"
      >
        <span className="text-xs font-semibold text-slate-800">Sources</span>
        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
          {sources.length}
        </span>
        <ChevronDown
          size={14}
          className={`ml-auto text-slate-400 transition-transform ${open ? '' : '-rotate-90'}`}
        />
      </button>
      {open && (
        <div className="space-y-2.5 border-t border-slate-100 px-3.5 py-3">
          {sources.map((source) => (
            <ChatSourceItem key={source.index} source={source} />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Enterprise AI Healthcare Assistant Workspace message thread.
 * User messages in brand color bubbles with prompt save option;
 * assistant responses in crisp white cards with Iris avatar and expandable sources.
 */
export function MessageThread({
  messages,
  pending,
  loading,
  onSaveMessage,
}: MessageThreadProps) {
  const endRef = useRef<HTMLDivElement>(null);
  const lastUser = [...messages].reverse().find((m) => m.isUser);
  const pendingFiles = (lastUser?.attachments ?? []).map((a) => a.file_name);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, pending, loading]);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-6 py-6 bg-slate-50/60">
      <div className="mx-auto max-w-3xl space-y-5">
        {messages.map((message) =>
          message.isUser ? (
            <div key={message.id} className="group/msg flex justify-end">
              <button
                type="button"
                onClick={() => onSaveMessage(message.text)}
                title="Save question as prompt"
                aria-label="Save question as prompt"
                className="mr-1.5 self-center rounded-lg p-1.5 text-slate-300 opacity-0 transition-all hover:bg-white hover:text-brand-600 hover:shadow-xs group-hover/msg:opacity-100 focus-visible:opacity-100"
              >
                <Bookmark size={14} />
              </button>
              <div className="flex max-w-[80%] flex-col items-end">
                {message.attachments && message.attachments.length > 0 && (
                  <MessageAttachments attachments={message.attachments} />
                )}
                <div className="rounded-2xl rounded-br-sm bg-brand-600 px-4 py-3 text-sm leading-relaxed text-white shadow-xs shadow-brand-500/20">
                  <p className="whitespace-pre-wrap">{message.text}</p>
                </div>
              </div>
              <UserAvatar className="ml-3" />
            </div>
          ) : (
            <div key={message.id} className="flex justify-start">
              <div className="mr-3 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-50 border border-indigo-100 text-brand-600 shadow-xs">
                <Bot className="h-4 w-4" />
              </div>
              {/* Answer and its Sources share one column, so the Sources box
                  is never wider than the response and both edges line up. */}
              <div className="flex min-w-0 max-w-[85%] flex-col gap-1">
                <div
                  className={`min-w-0 px-4 py-3 text-sm leading-relaxed ${
                    message.error
                      ? 'rounded-2xl rounded-bl-sm border border-red-200 bg-red-50 text-red-700'
                      : 'rounded-2xl rounded-bl-sm border border-slate-200/90 bg-white text-slate-800 shadow-xs'
                  }`}
                >
                  <ChatMarkdown
                    content={message.text}
                    sources={message.sources}
                  />
                </div>
                {message.sources && message.sources.length > 0 && (
                  <SourcesBox sources={message.sources} />
                )}
              </div>
            </div>
          )
        )}

        {pending && (
          <div className="flex justify-start">
            <div className="mr-3 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-50 border border-indigo-100 text-brand-600 shadow-xs">
              <Bot className="h-4 w-4" />
            </div>
            <div className="flex items-center gap-2 self-start rounded-2xl rounded-bl-sm border border-slate-200/90 bg-white px-4 py-3 shadow-xs">
              <div className="flex gap-1">
                <div className="h-2 w-2 animate-bounce rounded-full bg-brand-500 [animation-delay:-0.3s]" />
                <div className="h-2 w-2 animate-bounce rounded-full bg-brand-500 [animation-delay:-0.15s]" />
                <div className="h-2 w-2 animate-bounce rounded-full bg-brand-500" />
              </div>
              <PendingStatus key={lastUser?.id} fileNames={pendingFiles} />
            </div>
          </div>
        )}

        {loading && messages.length === 0 && (
          <div className="flex items-center gap-2 text-xs text-slate-500 py-4 justify-center">
            <Loader2 className="h-4 w-4 animate-spin text-brand-600" />
            <span>Loading conversation…</span>
          </div>
        )}

        <div ref={endRef} />
      </div>
    </div>
  );
}
