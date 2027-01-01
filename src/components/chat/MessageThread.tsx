import { Bookmark, Bot, CircleStop, Loader2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { ChatSource } from '~/api/client';
import type { ChatMessage } from '~/context/chatStore';

import { ChatMarkdown } from '../ChatMarkdown';
import { UserAvatar } from '../UserAvatar';
import { SentAttachments } from './ChatAttachments';
import { CopyResponseButton } from './CopyResponseButton';
import { SourcesSheet, ViewSourcesButton } from './SourcesPanel';

interface MessageThreadProps {
  messages: ChatMessage[];
  pending: boolean;
  loading: boolean;
  /** Opens the "save this question as a prompt" dialog for a user message. */
  onSaveMessage: (text: string) => void;
}

/**
 * Enterprise AI Healthcare Assistant Workspace message thread.
 * User messages in brand color bubbles with prompt save option;
 * assistant responses in crisp white cards with Iris avatar; under each,
 * Copy and a Sources button, which opens the answer's sources in a side panel.
 */
export function MessageThread({
  messages,
  pending,
  loading,
  onSaveMessage,
}: MessageThreadProps) {
  const endRef = useRef<HTMLDivElement>(null);
  // Sources shown in the side panel; null = closed.
  const [panelSources, setPanelSources] = useState<ChatSource[] | null>(null);
  const closePanel = useCallback(() => setPanelSources(null), []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, pending, loading]);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-6 py-6 bg-slate-50/60">
      <div className="mx-auto max-w-3xl space-y-5">
        {messages.map((message) =>
          !message.isUser && message.stopped ? (
            // A stopped answer: a muted marker, not an error, with no Copy
            // or Sources.
            <div
              key={message.id}
              className="flex justify-start pl-11"
              data-testid="stopped-answer"
            >
              <p className="inline-flex items-center gap-1.5 text-xs italic text-slate-500">
                <CircleStop className="h-3.5 w-3.5" aria-hidden="true" />
                {message.text}
              </p>
            </div>
          ) : message.isUser ? (
            <div key={message.id} className="flex justify-end">
              {/* Question and its actions share one column, so Save and
                  Copy line up under the bubble's right edge. */}
              <div className="flex min-w-0 max-w-[80%] flex-col items-end gap-1">
                <div className="max-w-full rounded-2xl rounded-br-sm bg-brand-600 px-4 py-3 text-sm leading-relaxed text-white shadow-xs shadow-brand-500/20">
                  <p className="whitespace-pre-wrap break-words">
                    {message.text}
                  </p>
                  <SentAttachments attachments={message.attachments} />
                </div>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => onSaveMessage(message.text)}
                    title="Save question as prompt"
                    aria-label="Save question as prompt"
                    className="inline-flex items-center rounded-lg px-1.5 py-1 text-xs text-slate-400 transition-colors hover:bg-white hover:text-brand-600 hover:shadow-xs focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500"
                  >
                    <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <CopyResponseButton text={message.text} kind="question" />
                </div>
              </div>
              <UserAvatar className="ml-3" />
            </div>
          ) : (
            <div key={message.id} className="flex justify-start">
              <div className="mr-3 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-50 border border-brand-100 text-brand-600 shadow-xs">
                <Bot className="h-4 w-4" />
              </div>
              {/* Answer and its actions share one column, so the actions line
                  up with the response's left edge. */}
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
                {/* Actions end the reply: Copy, then Sources (book icon). */}
                {!message.error && message.text.trim() && (
                  <div className="flex items-center gap-0.5">
                    <CopyResponseButton
                      text={message.text}
                      sources={message.sources}
                    />
                    {message.sources && message.sources.length > 0 && (
                      <ViewSourcesButton
                        count={message.sources.length}
                        onClick={() => setPanelSources(message.sources ?? null)}
                      />
                    )}
                  </div>
                )}
              </div>
            </div>
          )
        )}

        {pending && (
          <div className="flex justify-start">
            <div className="mr-3 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-50 border border-brand-100 text-brand-600 shadow-xs">
              <Bot className="h-4 w-4" />
            </div>
            <div className="flex items-center gap-2 self-start rounded-2xl rounded-bl-sm border border-slate-200/90 bg-white px-4 py-3 shadow-xs">
              <div className="flex gap-1">
                <div className="h-2 w-2 animate-bounce rounded-full bg-brand-500 [animation-delay:-0.3s]" />
                <div className="h-2 w-2 animate-bounce rounded-full bg-brand-500 [animation-delay:-0.15s]" />
                <div className="h-2 w-2 animate-bounce rounded-full bg-brand-500" />
              </div>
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
      <SourcesSheet sources={panelSources} onClose={closePanel} />
    </div>
  );
}
