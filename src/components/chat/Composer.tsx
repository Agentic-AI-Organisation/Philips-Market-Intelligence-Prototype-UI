import { Library, Loader2, Send, Square } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { AttachButton, AttachmentChips } from './ChatAttachments';
import type { ChatAttachmentsControl } from './useChatAttachments';

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  /** Opens the prompt library modal. */
  onOpenLibrary: () => void;
  disabled: boolean;
  pending: boolean;
  placeholder: string;
  /**
   * Chat attachments: the paperclip button, the chips above the text box,
   * and Send held back while a file is still being read or has failed.
   */
  attachments?: {
    control: ChatAttachmentsControl;
    onPick: (files: File[]) => void;
    /** No "Add files" item (read-only chat, chat full); chips still show. */
    hideButton?: boolean;
  };
  /**
   * Stops the running question. When given, a Stop button replaces Send
   * while `pending` (only pass it when this tab holds the question's id).
   */
  onStop?: () => void;
  /** A stop request is on its way. */
  stopping?: boolean;
}

/**
 * Enterprise AI Healthcare Assistant Workspace composer:
 * Uniform prompt library icon (Library) in a soft brand-50 container,
 * rounded card with focus ring, uniform outline send icon (Send) on the right,
 * contextual quick action tray with shortcut indicator,
 * and clinical data compliance notice.
 */
export function Composer({
  value,
  onChange,
  onSend,
  onOpenLibrary,
  disabled,
  pending,
  placeholder,
  attachments,
  onStop,
  stopping = false,
}: ComposerProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const prevValueRef = useRef(value);

  useEffect(() => {
    if (
      prevValueRef.current !== value &&
      document.activeElement !== inputRef.current
    ) {
      inputRef.current?.focus({ preventScroll: true });
    }
    prevValueRef.current = value;
  }, [value]);

  const attachmentsBlock = attachments?.control.blockedReason ?? null;
  const canSend =
    Boolean(value.trim()) && !disabled && !pending && !attachmentsBlock;

  return (
    <div className="max-w-3xl w-full mx-auto" data-purpose="chat-input-section">
      {/* Interactive Chat Input Card */}
      {/* Slim (one line: 36px controls + 8px padding = 52px tall), with the
          original rounded-square border, shadow and focus ring. */}
      <div className="relative flex flex-col gap-2 rounded-2xl border border-slate-300/80 bg-white p-2 shadow-md transition-all focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/15">
        {attachments && (
          <AttachmentChips
            attachments={attachments.control}
            className="px-3 pt-1"
          />
        )}
        {/* Textarea Prompt Input */}
        <div className="flex items-center gap-2 pr-0.5">
          {/* "+" menu: Add files and the Prompt library. Without
              attachments, the prompt library keeps its own button. */}
          {attachments ? (
            <AttachButton
              attachments={attachments.control}
              onPick={attachments.onPick}
              onOpenLibrary={onOpenLibrary}
              disabled={disabled}
              showFiles={!attachments.hideButton}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
            />
          ) : (
            <button
              type="button"
              onClick={onOpenLibrary}
              disabled={disabled}
              aria-label="Open prompt library"
              title="Prompt library"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600 transition-all hover:bg-brand-100 hover:shadow-xs disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-brand-50 disabled:hover:shadow-none"
            >
              <Library className="h-4 w-4" />
            </button>
          )}

          <textarea
            ref={inputRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (canSend) onSend();
              }
            }}
            placeholder={placeholder}
            rows={1}
            disabled={disabled}
            className="w-full bg-transparent border-none p-0 text-sm text-slate-800 placeholder-slate-400 focus:outline-hidden focus:ring-0 font-normal resize-none max-h-[140px] py-1.5 self-center disabled:cursor-not-allowed"
            onInput={(e) => {
              const target = e.target as HTMLTextAreaElement;
              target.style.height = 'auto';
              target.style.height = Math.min(target.scrollHeight, 140) + 'px';
            }}
          />

          {/* Send Button - uniform outline Send icon across application.
              While answering it becomes Stop, when the answer can be stopped. */}
          {pending && onStop ? (
            <button
              type="button"
              onClick={onStop}
              disabled={stopping}
              aria-label={stopping ? 'Stopping answer' : 'Stop answer'}
              title="Stop answer"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-white shadow-xs transition-all duration-150 hover:bg-brand-700 active:scale-95 disabled:cursor-wait disabled:opacity-70"
            >
              {stopping ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Square className="h-3 w-3 fill-current" />
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={onSend}
              disabled={!canSend}
              aria-label="Send message"
              title={attachmentsBlock ?? undefined}
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-all duration-150 group ${
                canSend
                  ? 'bg-brand-600 hover:bg-brand-700 active:bg-brand-800 text-white shadow-xs shadow-brand-500/25 active:scale-95'
                  : 'bg-slate-100 text-slate-400 cursor-not-allowed'
              }`}
            >
              {pending ? (
                <Loader2 className="h-4 w-4 animate-spin text-white" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Compliance / Disclaimer Notice */}
      <p className="text-center text-[11px] text-slate-400 mt-2.5">
        AI can make mistakes. Verify important information.
      </p>
    </div>
  );
}
