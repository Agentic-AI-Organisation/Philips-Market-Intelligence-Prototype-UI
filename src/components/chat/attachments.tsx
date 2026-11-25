import { CircleAlert, Loader2, Paperclip, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { chatAttachmentsApi, type ChatAttachment } from '~/api/documents';
import { toast } from '~/components/admin/toast';
import { FileBadge } from '~/components/documents/FileBadge';
import {
  ACCEPT_ATTRIBUTE,
  fileProblem,
  formatBytes,
} from '~/components/documents/fileKinds';
import { downloadAttachment } from '~/components/documents/openFile';

/**
 * Chat attachments: files added with the paperclip are uploaded straight
 * away, their text is extracted when the message is sent, and they are
 * used by that chat only (never by other chats or smart columns).
 */

export const MAX_ATTACHMENTS = 3;

export interface DraftAttachment {
  key: string;
  file: File;
  status: 'uploading' | 'ready' | 'error';
  error?: string;
  attachment?: ChatAttachment;
}

export interface DraftAttachments {
  items: DraftAttachment[];
  add: (files: FileList | File[]) => void;
  remove: (key: string) => void;
  clear: () => void;
  /** Uploaded and ready to send. */
  ready: ChatAttachment[];
  uploading: boolean;
}

export function useDraftAttachments(accountId: string | null | undefined): DraftAttachments {
  const [items, setItems] = useState<DraftAttachment[]>([]);
  const countRef = useRef(0);
  countRef.current = items.length;

  // Attachments belong to one account's chat; switching account drops drafts.
  useEffect(() => {
    setItems([]);
  }, [accountId]);

  const update = (key: string, patch: Partial<DraftAttachment>) =>
    setItems((prev) => prev.map((item) => (item.key === key ? { ...item, ...patch } : item)));

  const add = useCallback(
    (files: FileList | File[]) => {
      if (!accountId) return;
      const list = Array.from(files);
      const room = MAX_ATTACHMENTS - countRef.current;
      if (list.length > room) {
        toast.warning(`You can attach up to ${MAX_ATTACHMENTS} files to a message`);
      }
      for (const file of list.slice(0, Math.max(0, room))) {
        const problem = fileProblem(file);
        if (problem) {
          toast.warning("Can't attach this file", { description: problem });
          continue;
        }
        const key = `${file.name}-${Date.now()}-${Math.random()}`;
        countRef.current += 1;
        setItems((prev) => [...prev, { key, file, status: 'uploading' }]);
        chatAttachmentsApi
          .upload(file, accountId)
          .then((attachment) => update(key, { status: 'ready', attachment }))
          .catch(() => update(key, { status: 'error', error: 'Upload failed' }));
      }
    },
    [accountId]
  );

  const remove = useCallback((key: string) => {
    setItems((prev) => prev.filter((item) => item.key !== key));
  }, []);

  const clear = useCallback(() => setItems([]), []);

  return {
    items,
    add,
    remove,
    clear,
    ready: items.filter((i) => i.status === 'ready' && i.attachment).map((i) => i.attachment!),
    uploading: items.some((i) => i.status === 'uploading'),
  };
}

/** Paperclip button with a hidden file input. */
export function AttachButton({
  onPick,
  disabled,
  className = '',
}: {
  onPick: (files: FileList) => void;
  disabled?: boolean;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={disabled}
        aria-label="Attach files"
        title="Attach files (used in this chat only)"
        className={`flex shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-brand-600 disabled:cursor-not-allowed disabled:opacity-40 ${className}`}
      >
        <Paperclip className="h-[18px] w-[18px]" />
      </button>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPT_ATTRIBUTE}
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) onPick(e.target.files);
          e.target.value = '';
        }}
      />
    </>
  );
}

/** Files waiting to be sent, shown above the input. */
export function DraftAttachmentList({
  draft,
  compact,
}: {
  draft: DraftAttachments;
  compact?: boolean;
}) {
  if (draft.items.length === 0) return null;
  return (
    <div className={compact ? 'px-1 pt-1' : 'px-3 pt-1'}>
      <div className="flex flex-wrap gap-2">
        {draft.items.map((item) => (
          <div
            key={item.key}
            className={`flex max-w-[240px] items-center gap-2 rounded-xl border py-1.5 pl-1.5 pr-1 ${
              item.status === 'error' ? 'border-red-200 bg-red-50' : 'border-slate-200 bg-slate-50'
            }`}
          >
            <FileBadge fileName={item.file.name} size="sm" />
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-slate-800" title={item.file.name}>
                {item.file.name}
              </p>
              <p className="flex items-center gap-1 text-[11px] text-slate-500">
                {item.status === 'uploading' ? (
                  <>
                    <Loader2 size={10} className="animate-spin" /> Uploading…
                  </>
                ) : item.status === 'error' ? (
                  <span className="flex items-center gap-1 text-red-600">
                    <CircleAlert size={10} /> {item.error}
                  </span>
                ) : (
                  formatBytes(item.file.size)
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => draft.remove(item.key)}
              aria-label={`Remove ${item.file.name}`}
              className="rounded-md p-1 text-slate-400 hover:bg-white hover:text-slate-600"
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
      <p className="mt-1.5 text-[11px] text-slate-400">
        Attached files are used in this chat only.
      </p>
    </div>
  );
}

/** Files sent with a user message (click to download). */
export function MessageAttachments({ attachments }: { attachments: ChatAttachment[] }) {
  return (
    <div className="mb-1.5 flex flex-wrap justify-end gap-1.5">
      {attachments.map((att) => (
        <button
          key={att.attachment_id}
          type="button"
          onClick={() => void downloadAttachment(att)}
          title={`Download ${att.file_name}`}
          className="flex max-w-[220px] items-center gap-2 rounded-xl border border-slate-200 bg-white py-1.5 pl-1.5 pr-3 text-left shadow-xs transition-colors hover:border-brand-300"
        >
          <FileBadge fileName={att.file_name} size="sm" />
          <span className="min-w-0">
            <span className="block truncate text-xs font-medium text-slate-800">{att.file_name}</span>
            <span className="block text-[11px] text-slate-500">{formatBytes(att.size_bytes)}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

/**
 * Status next to the typing dots while an answer with attachments is on its
 * way: "Extracting contents…" first, then "Writing an answer…".
 */
export function PendingStatus({ fileNames }: { fileNames: string[] }) {
  const [extracting, setExtracting] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setExtracting(false), 2600);
    return () => window.clearTimeout(timer);
  }, []);
  if (fileNames.length === 0) return null;
  const what = fileNames.length === 1 ? fileNames[0] : `${fileNames.length} files`;
  return (
    <span className="text-xs text-slate-500">
      {extracting ? `Extracting contents from ${what}…` : 'Writing an answer…'}
    </span>
  );
}
