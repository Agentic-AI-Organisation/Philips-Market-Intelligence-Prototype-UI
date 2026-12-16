import { Bookmark, Bot, Loader2 } from 'lucide-react';
import { useEffect, useRef } from 'react';

import type { ChatMessage } from '~/context/chatStore';

import { ChatMarkdown } from '../ChatMarkdown';
import { UserAvatar } from '../UserAvatar';
import { CopyResponseButton } from './CopyResponseButton';
import { SourcesBox } from './SourcesBox';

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
 * assistant responses in crisp white cards with Iris avatar and expandable sources.
 */
export function MessageThread({
  messages,
  pending,
  loading,
  onSaveMessage,
}: MessageThreadProps) {
  const endRef = useRef<HTMLDivElement>(null);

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
              <div className="max-w-[80%] rounded-2xl rounded-br-sm bg-brand-600 px-4 py-3 text-sm leading-relaxed text-white shadow-xs shadow-brand-500/20">
                <p className="whitespace-pre-wrap">{message.text}</p>
              </div>
              <UserAvatar className="ml-3" />
            </div>
          ) : (
            <div key={message.id} className="flex justify-start">
              <div className="mr-3 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-50 border border-brand-100 text-brand-600 shadow-xs">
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
                {/* Copy sits last, under Sources, so it ends the reply. */}
                {!message.error && message.text.trim() && (
                  <div className="flex">
                    <CopyResponseButton text={message.text} />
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
    </div>
  );
}
