import { Check, Copy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { chatToPlainText } from '~/utils/chatPlainText';

import { toast } from '../admin/toast';

/** How long the "Copied" confirmation stays before the icon resets. */
export const COPIED_RESET_MS = 2000;

interface CopyResponseButtonProps {
  /** The assistant answer as markdown; copied as plain text. */
  text: string;
  className?: string;
}

/** Copies an assistant answer to the clipboard as plain text. */
export function CopyResponseButton({
  text,
  className = '',
}: CopyResponseButtonProps) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const handleCopy = async () => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(chatToPlainText(text));
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), COPIED_RESET_MS);
    } catch {
      toast.error("Couldn't copy the response", {
        description: 'Your browser blocked clipboard access. Select the text and copy it instead.',
      });
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={copied ? 'Copied' : 'Copy response'}
      aria-label={copied ? 'Response copied' : 'Copy response'}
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
        {copied ? 'Response copied to clipboard' : ''}
      </span>
    </button>
  );
}
