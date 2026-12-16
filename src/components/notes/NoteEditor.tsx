import {
  Bold,
  Heading,
  Italic,
  Link2,
  List,
  ListOrdered,
  Redo2,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';

import { htmlToMarkdown, markdownToHtml, normalizeUrl } from './noteMarkdown';

/**
 * Shared look of a note's body, so the editor shows the text exactly as the
 * read page will.
 */
export const NOTE_BODY_CLASS =
  'text-sm leading-relaxed text-gray-800 break-words ' +
  '[&_p]:my-2 [&_h3]:mt-4 [&_h3]:mb-1 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-gray-900 ' +
  '[&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:my-0.5 ' +
  '[&_strong]:font-semibold [&_b]:font-semibold [&_a]:text-brand-600 [&_a]:underline ' +
  '[&>*:first-child]:mt-0 [&>*:last-child]:mb-0';

const BLOCK_SELECTOR = 'p, div, h1, h2, h3, h4, h5, h6, li';

type Command = 'bold' | 'italic' | 'heading' | 'bullets' | 'numbers';
type ActiveState = Record<Command, boolean>;

const NO_ACTIVE: ActiveState = {
  bold: false,
  italic: false,
  heading: false,
  bullets: false,
  numbers: false,
};

/** document.execCommand, where the browser has it (not in jsdom). */
function exec(command: string, value?: string): boolean {
  if (typeof document.execCommand !== 'function') return false;
  return document.execCommand(command, false, value);
}

function queryState(command: string): boolean {
  try {
    return document.queryCommandState?.(command) ?? false;
  } catch {
    return false;
  }
}

function currentBlockTag(): string {
  try {
    return (document.queryCommandValue?.('formatBlock') ?? '').toLowerCase();
  } catch {
    return '';
  }
}

export interface NoteEditorHandle {
  focus: () => void;
}

interface NoteEditorProps {
  /** Markdown shown when the editor mounts. Key the editor to reset it. */
  initialMarkdown: string;
  onChange: (markdown: string) => void;
  /** Accessible name of the text area. */
  label: string;
  placeholder?: string;
  disabled?: boolean;
}

/**
 * Formatted text editor for a note: a toolbar (heading, bold, italic, lists,
 * link, undo/redo) over a contentEditable area. Like a phone's notes app it
 * also turns "- ", "1. " and "### " at the start of a line into a list or
 * heading. Pasted text arrives as plain text. Reports its content as the
 * Markdown subset notes are stored in.
 */
export const NoteEditor = forwardRef<NoteEditorHandle, NoteEditorProps>(
  function NoteEditor(
    { initialMarkdown, onChange, label, placeholder, disabled },
    ref
  ) {
    const areaRef = useRef<HTMLDivElement>(null);
    const savedRange = useRef<Range | null>(null);
    const [empty, setEmpty] = useState(!initialMarkdown.trim());
    const [active, setActive] = useState<ActiveState>(NO_ACTIVE);
    const [linkOpen, setLinkOpen] = useState(false);
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;

    useImperativeHandle(ref, () => ({
      focus: () => areaRef.current?.focus(),
    }));

    // Set once on mount: React must not manage the editable DOM.
    useEffect(() => {
      const area = areaRef.current;
      if (!area) return;
      area.innerHTML = markdownToHtml(initialMarkdown);
      exec('defaultParagraphSeparator', 'p');
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const emit = useCallback(() => {
      const area = areaRef.current;
      if (!area) return;
      const markdown = htmlToMarkdown(area);
      setEmpty(!markdown.trim() && !area.querySelector('li'));
      onChangeRef.current(markdown);
    }, []);

    const selectionInside = useCallback(() => {
      const sel = window.getSelection();
      const area = areaRef.current;
      return !!(sel && sel.rangeCount && area?.contains(sel.anchorNode));
    }, []);

    const refreshActive = useCallback(() => {
      if (!selectionInside()) return;
      setActive({
        bold: queryState('bold'),
        italic: queryState('italic'),
        heading: /^h[1-6]$/.test(currentBlockTag()),
        bullets: queryState('insertUnorderedList'),
        numbers: queryState('insertOrderedList'),
      });
    }, [selectionInside]);

    useEffect(() => {
      document.addEventListener('selectionchange', refreshActive);
      return () =>
        document.removeEventListener('selectionchange', refreshActive);
    }, [refreshActive]);

    const run = (command: Command) => {
      areaRef.current?.focus();
      switch (command) {
        case 'bold':
          exec('bold');
          break;
        case 'italic':
          exec('italic');
          break;
        case 'heading':
          exec(
            'formatBlock',
            /^h[1-6]$/.test(currentBlockTag()) ? '<p>' : '<h3>'
          );
          break;
        case 'bullets':
          exec('insertUnorderedList');
          break;
        case 'numbers':
          exec('insertOrderedList');
          break;
      }
      emit();
      refreshActive();
    };

    // ---- Link -------------------------------------------------------------

    const openLink = () => {
      const sel = window.getSelection();
      savedRange.current =
        sel && sel.rangeCount && selectionInside()
          ? sel.getRangeAt(0).cloneRange()
          : null;
      setLinkOpen(true);
    };

    const existingLink = (): HTMLAnchorElement | null => {
      const node = savedRange.current?.startContainer;
      const el = node instanceof Element ? node : node?.parentElement;
      const link = el?.closest('a');
      return link && areaRef.current?.contains(link) ? link : null;
    };

    const restoreSelection = () => {
      const area = areaRef.current;
      if (!area) return;
      area.focus();
      const sel = window.getSelection();
      if (sel && savedRange.current) {
        sel.removeAllRanges();
        sel.addRange(savedRange.current);
      }
    };

    const applyLink = (url: string) => {
      restoreSelection();
      const link = existingLink();
      if (link) {
        link.setAttribute('href', url);
      } else if (savedRange.current && !savedRange.current.collapsed) {
        exec('createLink', url);
      } else {
        // Nothing selected: insert the address itself as the link text.
        const a = document.createElement('a');
        a.href = url;
        a.textContent = url.replace(/^mailto:/i, '');
        if (!exec('insertHTML', a.outerHTML)) {
          areaRef.current?.appendChild(a);
        }
      }
      setLinkOpen(false);
      emit();
    };

    const removeLink = () => {
      const link = existingLink();
      if (link) {
        link.replaceWith(...Array.from(link.childNodes));
        emit();
      }
      setLinkOpen(false);
      areaRef.current?.focus();
    };

    // ---- Typing -----------------------------------------------------------

    /** The paragraph/heading/list item holding the caret, or null. */
    const caretBlock = (): HTMLElement | null => {
      const area = areaRef.current;
      let node = window.getSelection()?.anchorNode ?? null;
      while (node && node !== area) {
        if (node instanceof HTMLElement && node.matches(BLOCK_SELECTOR)) {
          return node;
        }
        node = node.parentNode;
      }
      return null;
    };

    /**
     * Turns "-", "*", "1." or "#"\u2013"###" at the start of a line into a
     * bulleted list, numbered list or heading, like a phone's notes app.
     * Called when Space is pressed (`spaceTyped` false), or after a space
     * was inserted where no keydown arrives (`spaceTyped` true: some mobile
     * keyboards). Returns whether it changed the line.
     */
    const applyShortcut = (spaceTyped: boolean): boolean => {
      const area = areaRef.current;
      const sel = window.getSelection();
      if (!area || !sel || !sel.rangeCount || !sel.isCollapsed) return false;
      const anchor = sel.anchorNode;
      if (!anchor || !area.contains(anchor)) return false;

      // Cheap check first: the text before the caret in this text node.
      const typed = (
        anchor.nodeType === Node.TEXT_NODE
          ? (anchor.textContent ?? '').slice(0, sel.anchorOffset)
          : ''
      ).replace(/\u00a0/g, ' ');
      if (spaceTyped ? !/ $/.test(typed) : false) return false;
      const marker = (spaceTyped ? typed.slice(0, -1) : typed).trim();
      const command = /^[-*]$/.test(marker)
        ? 'insertUnorderedList'
        : /^1\.$/.test(marker)
          ? 'insertOrderedList'
          : /^#{1,3}$/.test(marker)
            ? 'heading'
            : null;
      if (!command) return false;

      // The first line of a new note is bare text in the editor, not in a
      // paragraph yet: wrap it so it can become a list or heading.
      let block = caretBlock();
      if (!block) {
        exec('formatBlock', '<p>');
        block = caretBlock();
      }
      if (!block || (block.tagName !== 'P' && block.tagName !== 'DIV')) {
        return false;
      }

      // Only at the very start of the line (nothing before the marker).
      const before = document.createRange();
      before.setStart(block, 0);
      before.setEnd(sel.anchorNode!, sel.anchorOffset);
      const lead = before.toString().replace(/\u00a0/g, ' ');
      if ((spaceTyped ? lead.slice(0, -1) : lead).trim() !== marker) {
        return false;
      }

      // Remove the marker, keep any text after the caret, then convert.
      before.deleteContents();
      if (!block.textContent) block.innerHTML = '<br>';
      const caret = document.createRange();
      caret.setStart(block, 0);
      caret.collapse(true);
      sel.removeAllRanges();
      sel.addRange(caret);
      if (command === 'heading') exec('formatBlock', '<h3>');
      else exec(command);
      return true;
    };

    const onInput = (e: FormEvent<HTMLDivElement>) => {
      const native = e.nativeEvent as InputEvent;
      if (native.inputType === 'insertText' && native.data === ' ') {
        applyShortcut(true);
      }
      // A fully cleared editor can be left holding a bare <br> or <div>.
      const area = areaRef.current;
      if (area && !area.textContent && !area.querySelector('li, h3')) {
        area.innerHTML = '';
      }
      emit();
    };

    const onPaste = (e: ClipboardEvent<HTMLDivElement>) => {
      e.preventDefault();
      const text = e.clipboardData.getData('text/plain');
      if (!exec('insertText', text)) {
        document
          .getSelection()
          ?.getRangeAt(0)
          .insertNode(document.createTextNode(text));
      }
      emit();
    };

    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
      const mod = e.ctrlKey || e.metaKey;
      if (
        e.key === ' ' &&
        !mod &&
        !e.altKey &&
        !e.nativeEvent.isComposing &&
        applyShortcut(false)
      ) {
        // The space only triggered the shortcut; don't type it.
        e.preventDefault();
        emit();
        refreshActive();
        return;
      }
      if (mod && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openLink();
      }
    };

    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <Toolbar
          active={active}
          disabled={disabled}
          onRun={run}
          onLink={openLink}
          onUndo={() => {
            areaRef.current?.focus();
            exec('undo');
            emit();
          }}
          onRedo={() => {
            areaRef.current?.focus();
            exec('redo');
            emit();
          }}
        />
        {linkOpen && (
          <LinkForm
            initialUrl={existingLink()?.getAttribute('href') ?? ''}
            canRemove={existingLink() !== null}
            onApply={applyLink}
            onRemove={removeLink}
            onCancel={() => {
              setLinkOpen(false);
              restoreSelection();
            }}
          />
        )}
        <div className="relative flex-1">
          {empty && placeholder && (
            <p
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-0 text-sm text-gray-400"
            >
              {placeholder}
            </p>
          )}
          <div
            ref={areaRef}
            role="textbox"
            aria-multiline="true"
            aria-label={label}
            contentEditable={!disabled}
            suppressContentEditableWarning
            spellCheck
            onInput={onInput}
            onPaste={onPaste}
            onKeyDown={onKeyDown}
            onKeyUp={refreshActive}
            onMouseUp={refreshActive}
            className={`min-h-[16rem] outline-hidden ${NOTE_BODY_CLASS}`}
          />
        </div>
      </div>
    );
  }
);

// ---- Toolbar ---------------------------------------------------------------

function Toolbar({
  active,
  disabled,
  onRun,
  onLink,
  onUndo,
  onRedo,
}: {
  active: ActiveState;
  disabled?: boolean;
  onRun: (command: Command) => void;
  onLink: () => void;
  onUndo: () => void;
  onRedo: () => void;
}) {
  const isMac =
    typeof navigator !== 'undefined' &&
    /Mac|iP(hone|ad)/.test(navigator.platform);
  const mod = isMac ? '⌘' : 'Ctrl+';

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="sticky top-0 z-10 -mx-1 mb-3 flex flex-wrap items-center gap-0.5 border-b border-gray-100 bg-white px-1 pb-2"
    >
      <ToolButton
        icon={Heading}
        label="Heading"
        pressed={active.heading}
        disabled={disabled}
        onClick={() => onRun('heading')}
      />
      <ToolButton
        icon={Bold}
        label={`Bold (${mod}B)`}
        pressed={active.bold}
        disabled={disabled}
        onClick={() => onRun('bold')}
      />
      <ToolButton
        icon={Italic}
        label={`Italic (${mod}I)`}
        pressed={active.italic}
        disabled={disabled}
        onClick={() => onRun('italic')}
      />
      <Divider />
      <ToolButton
        icon={List}
        label="Bulleted list"
        pressed={active.bullets}
        disabled={disabled}
        onClick={() => onRun('bullets')}
      />
      <ToolButton
        icon={ListOrdered}
        label="Numbered list"
        pressed={active.numbers}
        disabled={disabled}
        onClick={() => onRun('numbers')}
      />
      <ToolButton
        icon={Link2}
        label={`Link (${mod}K)`}
        disabled={disabled}
        onClick={onLink}
      />
      <Divider />
      <ToolButton
        icon={Undo2}
        label={`Undo (${mod}Z)`}
        disabled={disabled}
        onClick={onUndo}
      />
      <ToolButton
        icon={Redo2}
        label={isMac ? 'Redo (⇧⌘Z)' : 'Redo (Ctrl+Y)'}
        disabled={disabled}
        onClick={onRedo}
      />
    </div>
  );
}

function Divider() {
  return <span aria-hidden="true" className="mx-1 h-5 w-px bg-gray-200" />;
}

function ToolButton({
  icon: Icon,
  label,
  pressed,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      // Keep the text selection in the editor while clicking.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`flex h-8 w-8 items-center justify-center rounded-md outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-40 ${
        pressed
          ? 'bg-brand-50 text-brand-700'
          : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
      }`}
    >
      <Icon size={16} aria-hidden="true" />
    </button>
  );
}

// ---- Link form -------------------------------------------------------------

function LinkForm({
  initialUrl,
  canRemove,
  onApply,
  onRemove,
  onCancel,
}: {
  initialUrl: string;
  canRemove: boolean;
  onApply: (url: string) => void;
  onRemove: () => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initialUrl);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();

  const submit = () => {
    const url = normalizeUrl(value);
    if (!url) {
      setError('Enter a web address (https://…) or an email address.');
      return;
    }
    onApply(url);
  };

  return (
    <div className="mb-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
      <label htmlFor={inputId} className="text-xs font-medium text-gray-700">
        Link address
      </label>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <input
          id={inputId}
          autoFocus
          type="text"
          inputMode="url"
          value={value}
          placeholder="https://"
          aria-invalid={error ? true : undefined}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              submit();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              onCancel();
            }
          }}
          className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm outline-hidden focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
        />
        <button
          type="button"
          onClick={submit}
          className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700"
        >
          {canRemove ? 'Update' : 'Add link'}
        </button>
        {canRemove && (
          <button
            type="button"
            onClick={onRemove}
            className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-50"
          >
            Remove link
          </button>
        )}
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg px-3 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-100"
        >
          Cancel
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
