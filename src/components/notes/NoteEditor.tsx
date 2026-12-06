import {
  Bold,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { NOTE_BODY_MAX, NOTE_TITLE_MAX } from '~/api/notes';

import { htmlToMarkdown, markdownToHtml } from './noteMarkdown';

/** Body typography, shared by the editor and the read view. */
export const NOTE_PROSE =
  'leading-relaxed text-gray-800 [&_a]:text-brand-600 [&_a]:underline [&_h3]:mb-1 [&_h3]:mt-5 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-gray-900 [&_li]:my-1 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-2.5 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6';

interface NoteEditorProps {
  /** Changes when another note is opened, so the body is reloaded. */
  noteKey: string;
  title: string;
  body: string;
  /** Shown as the title placeholder: what the note is called without a title. */
  defaultTitle: string;
  autoFocus?: boolean;
  onTitleChange: (title: string) => void;
  onBodyChange: (body: string) => void;
}

/**
 * Title field plus a small rich-text body (bold, italic, heading, lists,
 * links). The body is edited as HTML and handed back as Markdown. Pasting
 * keeps only the text, so styles from Word or web pages don't come along.
 */
export function NoteEditor({
  noteKey,
  title,
  body,
  defaultTitle,
  autoFocus,
  onTitleChange,
  onBodyChange,
}: NoteEditorProps) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const [empty, setEmpty] = useState(!body.trim());

  // Load the body only when another note is opened: re-setting the HTML on
  // every keystroke would move the cursor.
  useEffect(() => {
    if (!bodyRef.current) return;
    bodyRef.current.innerHTML = markdownToHtml(body);
    setEmpty(!body.trim());
    if (autoFocus) titleRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noteKey]);

  function emitBody() {
    if (!bodyRef.current) return;
    const markdown = htmlToMarkdown(bodyRef.current);
    setEmpty(!markdown.trim());
    onBodyChange(markdown);
  }

  function run(command: string, value?: string) {
    bodyRef.current?.focus();
    document.execCommand(command, false, value);
    emitBody();
  }

  function toggleHeading() {
    const current = String(document.queryCommandValue('formatBlock') || '').toLowerCase();
    run('formatBlock', current === 'h3' ? 'p' : 'h3');
  }

  function addLink() {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) {
      window.alert('Select the words to turn into a link first.');
      return;
    }
    const url = window.prompt('Link address (https://…)');
    if (!url) return;
    const href = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
    run('createLink', href);
  }

  const length = body.length;
  const nearLimit = length > NOTE_BODY_MAX * 0.8;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <input
        ref={titleRef}
        value={title}
        maxLength={NOTE_TITLE_MAX}
        onChange={(e) => onTitleChange(e.target.value)}
        placeholder={defaultTitle}
        aria-label="Note title"
        className="w-full border-0 bg-transparent px-0 text-2xl font-bold leading-tight text-gray-900 placeholder:text-gray-300 focus:outline-hidden sm:text-3xl"
      />

      <div
        role="toolbar"
        aria-label="Formatting"
        className="sticky top-0 z-10 mt-4 flex flex-wrap items-center gap-0.5 rounded-lg border border-gray-200 bg-gray-50 p-1"
      >
        <ToolButton icon={Bold} label="Bold (Ctrl+B)" onClick={() => run('bold')} />
        <ToolButton icon={Italic} label="Italic (Ctrl+I)" onClick={() => run('italic')} />
        <ToolButton icon={Heading3} label="Heading" onClick={toggleHeading} />
        <span className="mx-1 h-5 w-px bg-gray-200" aria-hidden="true" />
        <ToolButton icon={List} label="Bulleted list" onClick={() => run('insertUnorderedList')} />
        <ToolButton icon={ListOrdered} label="Numbered list" onClick={() => run('insertOrderedList')} />
        <span className="mx-1 h-5 w-px bg-gray-200" aria-hidden="true" />
        <ToolButton icon={Link2} label="Link" onClick={addLink} />
      </div>

      <div className="relative mt-4 min-h-[360px] flex-1">
        {empty && (
          <p className="pointer-events-none absolute left-0 top-2.5 text-[15px] text-gray-400">
            Write your note. Meeting outcomes, contacts, pricing details, anything the assistant
            should know about this account.
          </p>
        )}
        <div
          ref={bodyRef}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label="Note text"
          onInput={emitBody}
          onPaste={(e) => {
            e.preventDefault();
            document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
          }}
          className={`h-full min-h-[360px] text-[15px] focus:outline-hidden ${NOTE_PROSE}`}
        />
      </div>

      {nearLimit && (
        <p className={`mt-2 text-right text-xs ${length > NOTE_BODY_MAX ? 'text-red-600' : 'text-gray-400'}`}>
          {length.toLocaleString()} / {NOTE_BODY_MAX.toLocaleString()} characters
        </p>
      )}
    </div>
  );
}

function ToolButton({
  icon: Icon,
  label,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      // Keep the text selection in the editor when the button is pressed.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className="flex h-7 w-7 items-center justify-center rounded-md text-gray-600 hover:bg-white hover:text-gray-900 hover:shadow-xs"
    >
      <Icon size={15} />
    </button>
  );
}
