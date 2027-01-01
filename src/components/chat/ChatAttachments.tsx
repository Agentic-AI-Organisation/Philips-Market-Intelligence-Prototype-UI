import {
  CircleAlert,
  Library,
  Loader2,
  Paperclip,
  Plus,
  X,
} from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import { FileBadge } from '~/components/documents/FileBadge';
import { chatAcceptAttribute } from '~/components/documents/fileKinds';
import type { ChatMessageAttachment } from '~/context/chatStore';

import {
  chatAttachmentProblem,
  chatAttachmentState,
  type ChatAttachment,
  type ChatAttachmentsControl,
} from './useChatAttachments';

/**
 * Release switch for chat uploads. While false, "Add files" is hidden from
 * users: it gets a `hidden` attribute set straight on the element each time
 * the menu opens (a developer can delete it in DevTools → Elements to use
 * it). Set false to hide it again.
 */
const CHAT_UPLOADS_RELEASED = true;

const MENU_ITEM_CLASS =
  'flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm outline-hidden hover:bg-slate-100 focus-visible:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent';

// The "+" is a plain icon: a light grey rounded square on hover, a darker
// grey one while its menu is open. Its size and shape come from `className`.
/**
 * "+" button next to the text box that opens a small menu of things to add
 * to the message: "Add files" (the file picker: several files, no zip) and
 * "Prompt library" (the saved prompts). The button's look comes from
 * `className`, so it matches each chat box's other buttons. The menu opens
 * upwards, since both chat boxes sit at the bottom of their window.
 *
 * `disabled` turns off the whole button; `filesDisabled` / `showFiles` only
 * the "Add files" item (e.g. no account picked yet, or a read-only chat),
 * so the prompt library can still be reached.
 */
export function AttachButton({
  attachments,
  onPick,
  onOpenLibrary,
  disabled,
  filesDisabled,
  showFiles = true,
  className,
  iconClassName = 'h-4 w-4',
}: {
  attachments: ChatAttachmentsControl;
  onPick: (files: File[]) => void;
  /** Adds a "Prompt library" item that calls this. */
  onOpenLibrary?: () => void;
  disabled?: boolean;
  filesDisabled?: boolean;
  showFiles?: boolean;
  className: string;
  iconClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const menuId = useId();
  const max = attachments.rules.chat_attachment_max_files;

  // Unreleased items: hidden on the element itself (see above). Runs before
  // the focus effect, so a hidden item never takes focus.
  useLayoutEffect(() => {
    if (!open) return;
    wrapRef.current
      ?.querySelectorAll<HTMLElement>('[data-unreleased]')
      .forEach((el) => {
        el.hidden = true;
      });
  }, [open]);

  // Focus the first item; close on a click outside or Escape.
  useEffect(() => {
    if (!open) return;
    wrapRef.current
      ?.querySelector<HTMLElement>(
        '[role="menuitem"]:not(:disabled):not([hidden])'
      )
      ?.focus();
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  // The chat box became unavailable (e.g. history loading): close the menu.
  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        disabled={disabled}
        aria-label={onOpenLibrary ? 'Add files and prompts' : 'Add attachments'}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        title={onOpenLibrary ? 'Add files or a saved prompt' : 'Add files'}
        className={`${className} text-slate-700 transition-colors focus-visible:ring-2 focus-visible:ring-slate-300 focus-visible:outline-hidden disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent ${
          open ? 'bg-slate-200' : 'bg-transparent hover:bg-slate-100'
        }`}
      >
        <Plus className={iconClassName} aria-hidden="true" />
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="Add to your message"
          className="animate-popover-in absolute bottom-full left-0 z-30 mb-2 w-48 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg"
        >
          {showFiles && (
            <button
              type="button"
              role="menuitem"
              disabled={filesDisabled || attachments.full}
              data-unreleased={CHAT_UPLOADS_RELEASED ? undefined : 'true'}
              // The limit, when reached, shows on hover only.
              title={
                attachments.full ? `Up to ${max} files per message` : undefined
              }
              onClick={() => {
                setOpen(false);
                inputRef.current?.click();
              }}
              // [hidden] has to beat the item's own `flex` display.
              className={`${MENU_ITEM_CLASS} [&[hidden]]:hidden`}
            >
              <Paperclip
                className="h-4 w-4 shrink-0 text-slate-500"
                aria-hidden="true"
              />
              <span className="shrink-0 font-medium text-slate-800">
                Add files
              </span>
            </button>
          )}
          {onOpenLibrary && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onOpenLibrary();
              }}
              className={MENU_ITEM_CLASS}
            >
              <Library
                className="h-4 w-4 shrink-0 text-slate-500"
                aria-hidden="true"
              />
              <span className="shrink-0 font-medium text-slate-800">
                Prompt library
              </span>
            </button>
          )}
        </div>
      )}
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={chatAcceptAttribute(attachments.rules)}
        aria-label="Choose files to attach"
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          // Picking the same file again after removing it still fires.
          e.target.value = '';
          if (files.length > 0) onPick(files);
        }}
      />
    </div>
  );
}

function ChipStatus({ attachment }: { attachment: ChatAttachment }) {
  const state = chatAttachmentState(attachment);
  if (state === 'uploading') {
    return (
      <span className="flex items-center gap-1 text-[11px] text-slate-500">
        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
        {/* No percentage: the browser reports bytes sent, which hits 100%
            almost at once for small files while the server is still busy. */}
        Uploading…
      </span>
    );
  }
  if (state === 'processing') {
    return (
      <span className="flex items-center gap-1 text-[11px] text-slate-500">
        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
        Reading file…
      </span>
    );
  }
  if (state === 'failed') {
    const problem = chatAttachmentProblem(attachment);
    return (
      <span
        className="flex min-w-0 items-center gap-1 text-[11px] text-red-600"
        title={problem ?? undefined}
      >
        <CircleAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span className="truncate">{problem}</span>
      </span>
    );
  }
  return null;
}

/** One chip per attached file, above the text box. Nothing when empty. */
export function AttachmentChips({
  attachments,
  className = '',
}: {
  attachments: ChatAttachmentsControl;
  className?: string;
}) {
  if (attachments.items.length === 0) return null;
  return (
    <ul
      aria-label="Attached files"
      className={`flex flex-wrap gap-2 ${className}`}
    >
      {attachments.items.map((a) => {
        const failed = chatAttachmentState(a) === 'failed';
        return (
          <li
            key={a.key}
            data-testid="chat-attachment"
            className={`flex max-w-full min-w-0 items-center gap-2 rounded-xl border py-1.5 pr-1.5 pl-2 sm:max-w-[16rem] ${
              failed
                ? 'border-red-200 bg-red-50'
                : 'border-slate-200 bg-slate-50'
            }`}
          >
            <span className="shrink-0 scale-90">
              <FileBadge fileName={a.fileName} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span
                className="truncate text-xs font-medium text-slate-700"
                title={a.fileName}
              >
                {a.fileName}
              </span>
              <ChipStatus attachment={a} />
            </span>
            <button
              type="button"
              onClick={() => attachments.remove(a.key)}
              aria-label={`Remove ${a.fileName}`}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-hidden"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** The files sent with a question, under its text (inside the bubble). */
export function SentAttachments({
  attachments,
}: {
  attachments: ChatMessageAttachment[] | undefined;
}) {
  if (!attachments?.length) return null;
  return (
    <ul
      aria-label="Attached files"
      className="mt-2 flex flex-wrap gap-1.5 border-t border-white/20 pt-2"
    >
      {attachments.map((a) => (
        <li
          key={a.id}
          title={a.file_name}
          className="flex max-w-full min-w-0 items-center gap-1 rounded-md bg-white/15 px-1.5 py-0.5 text-[11px]"
        >
          <Paperclip className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="truncate">{a.file_name}</span>
        </li>
      ))}
    </ul>
  );
}
