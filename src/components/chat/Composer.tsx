import { Library, Loader2, Send } from 'lucide-react';
import { useEffect, useRef } from 'react';

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  /** Opens the prompt library modal. */
  onOpenLibrary: () => void;
  disabled: boolean;
  pending: boolean;
  placeholder: string;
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

  const canSend = Boolean(value.trim()) && !disabled && !pending;

  return (
    <div className="max-w-3xl w-full mx-auto" data-purpose="chat-input-section">
      {/* Interactive Chat Input Card */}
      <div className="relative bg-white rounded-2xl border border-slate-300/80 shadow-md focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/15 transition-all p-2 flex flex-col gap-2">
        {/* Textarea Prompt Input */}
        <div className="flex items-center gap-3 px-3 py-1">
          {/* Prompt Library Button - uniform across application */}
          <button
            type="button"
            onClick={onOpenLibrary}
            disabled={disabled}
            aria-label="Open prompt library"
            title="Prompt library"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 transition-all hover:bg-brand-100 hover:shadow-xs disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-brand-50 disabled:hover:shadow-none"
          >
            <Library className="h-5 w-5" />
          </button>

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

          {/* Send Button - uniform outline Send icon across application */}
          <button
            type="button"
            onClick={onSend}
            disabled={!canSend}
            aria-label="Send message"
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-all duration-150 group ${
              canSend
                ? 'bg-brand-600 hover:bg-brand-700 active:bg-brand-800 text-white shadow-xs shadow-brand-500/25 active:scale-95'
                : 'bg-slate-100 text-slate-400 cursor-not-allowed'
            }`}
          >
            {pending ? (
              <Loader2 className="h-4.5 w-4.5 animate-spin text-white" />
            ) : (
              <Send className="h-4.5 w-4.5" />
            )}
          </button>
        </div>

        
      </div>

      {/* Compliance / Disclaimer Notice */}
      <p className="text-center text-[11px] text-slate-400 mt-2.5">
          AI can make mistakes. Verify important information.
      </p>
    </div>
  );
}
