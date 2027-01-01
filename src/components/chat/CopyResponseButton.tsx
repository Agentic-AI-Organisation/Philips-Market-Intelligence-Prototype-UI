import { Check, Copy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import type { ChatSource } from '~/api/client';
import { chatToClipboard } from '~/utils/chatPlainText';

import { toast } from '../admin/toast';

/** How long the "Copied" confirmation stays before the icon resets. */
export const COPIED_RESET_MS = 2000;

interface CopyResponseButtonProps {
  /**
   * An assistant answer (markdown, copied formatted and as plain text, see
   * chatToClipboard) or the user's question (copied exactly as typed).
   */
  text: string;
  /** The answer's sources, listed under its citations in the copy. */
  sources?: readonly ChatSource[];
  /** What is copied; sets the labels and how the text is copied. */
  kind?: 'response' | 'question';
  className?: string;
}

/** Copies an assistant answer, or a user question, to the clipboard. */
export function CopyResponseButton({
  text,
  sources,
  kind = 'response',
  className = '',
}: CopyResponseButtonProps) {
  const noun = kind === 'question' ? 'question' : 'response';
  const Noun = kind === 'question' ? 'Question' : 'Response';
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const handleCopy = async () => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard API unavailable');
      }
      if (kind === 'question') {
        await navigator.clipboard.writeText(text);
      } else {
        const copy = chatToClipboard(text, sources);
        // Formatted + plain, so Word/Outlook/Teams get real tables and
        // lists and plain editors get text. Browsers without ClipboardItem
        // get the plain text only.
        if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
          await navigator.clipboard.write([
            new ClipboardItem({
              'text/html': new Blob([copy.html], { type: 'text/html' }),
              'text/plain': new Blob([copy.text], { type: 'text/plain' }),
            }),
          ]);
        } else {
          await navigator.clipboard.writeText(copy.text);
        }
      }
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), COPIED_RESET_MS);
    } catch {
      toast.error(`Couldn't copy the ${noun}`, {
        description:
          'Your browser blocked clipboard access. Select the text and copy it instead.',
      });
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={copied ? 'Copied' : `Copy ${noun}`}
      aria-label={copied ? `${Noun} copied` : `Copy ${noun}`}
      // `relative` keeps the absolutely positioned sr-only text inside the
      // button. Without it, that text is placed against the chat's outer
      // container, makes it scrollable, and scrollIntoView then scrolls the
      // header and messages out of view.
      className={`relative inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-xs transition-colors hover:bg-white hover:shadow-xs focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 ${
        copied ? 'text-green-600' : 'text-slate-400 hover:text-brand-600'
      } ${className}`}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      {copied && <span>Copied</span>}
      <span className="sr-only" aria-live="polite">
        {copied ? `${Noun} copied to clipboard` : ''}
      </span>
    </button>
  );
}
