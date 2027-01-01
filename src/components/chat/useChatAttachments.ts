import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '~/api/client';
import {
  DEFAULT_UPLOAD_RULES,
  documentsApi,
  fileExtension,
  validateDocumentFile,
  type Document,
  type UploadRules,
} from '~/api/documents';
import { toast } from '~/components/admin/toast';
import { useUploadRules } from '~/components/documents/useUploadRules';

/** How often a chat's attachments are read again while one is processing. */
export const CHAT_ATTACHMENT_POLL_MS = 2000;

/** One file in the chat box, from the moment it's picked until it's sent. */
export interface ChatAttachment {
  /** Local key (the document id isn't known while uploading). */
  key: string;
  fileName: string;
  size: number;
  /** The server's document, once the upload answered. */
  doc: Document | null;
  /** 0–100 while the file is being sent; null otherwise. */
  progress: number | null;
  /** The upload request failed. */
  error: string | null;
}

export type ChatAttachmentState =
  'uploading' | 'processing' | 'ready' | 'failed';

export function chatAttachmentState(a: ChatAttachment): ChatAttachmentState {
  if (a.error) return 'failed';
  if (!a.doc) return 'uploading';
  if (a.doc.status === 'ready') return 'ready';
  if (a.doc.status === 'failed') return 'failed';
  // "uploaded" (waiting) and "processing" both mean "still reading".
  return 'processing';
}

/** Why a file can't be used, for a failed chip. */
export function chatAttachmentProblem(a: ChatAttachment): string | null {
  if (a.error) return a.error;
  if (a.doc?.status === 'failed') {
    return a.doc.status_detail ?? 'The file couldn’t be read.';
  }
  return null;
}

/** Where a picked file goes: the chat, plus its account while it's new. */
export interface AttachTarget {
  chatId: string;
  /** Only while the chat has no messages yet. */
  accountId?: string;
}

type ByChat = Record<string, ChatAttachment[]>;

const NO_ATTACHMENTS: ChatAttachment[] = [];
let nextKey = 0;

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Try again.';

/** A message for a file the chat box refuses before uploading, or null. */
function pickProblem(file: File, rules: UploadRules): string | null {
  if (fileExtension(file.name) === 'zip') {
    return `“${file.name}”: zip files can’t be attached. Attach the files inside it instead.`;
  }
  return validateDocumentFile(file, rules);
}

/**
 * The files attached in a chat box, kept per chat so they're still there
 * when the user comes back to that chat before sending.
 *
 * - Each picked file is checked against GET /documents/upload-rules (type,
 *   size, no zip, at most `chat_attachment_max_files` per message) and then
 *   uploaded straight away, so it's processed while the user types.
 * - While any file is still being read, GET /chats/{chat_id}/attachments is
 *   polled every 2 s (one request at a time) until none is.
 * - ✕ deletes the file on the server. One removed while still uploading is
 *   deleted as soon as its upload answers.
 * - Send takes the ready files (`take`) and clears the chips; `restore` puts
 *   them back if the question couldn't be sent.
 */
export function useChatAttachments(chatId: string | null) {
  const rules = useUploadRules() ?? DEFAULT_UPLOAD_RULES;
  const [byChat, setByChat] = useState<ByChat>({});
  // The source of truth, so several picks in a row see each other at once.
  const byChatRef = useRef<ByChat>(byChat);
  const removedKeys = useRef(new Set<string>());

  const write = useCallback((next: (prev: ByChat) => ByChat) => {
    const value = next(byChatRef.current);
    if (value === byChatRef.current) return;
    byChatRef.current = value;
    setByChat(value);
  }, []);

  const patch = useCallback(
    (chat: string, key: string, change: Partial<ChatAttachment>) =>
      write((prev) => {
        const list = prev[chat];
        if (!list?.some((a) => a.key === key)) return prev;
        return {
          ...prev,
          [chat]: list.map((a) => (a.key === key ? { ...a, ...change } : a)),
        };
      }),
    [write]
  );

  const add = useCallback(
    (target: AttachTarget, files: File[]) => {
      const max = rules.chat_attachment_max_files;
      const already = byChatRef.current[target.chatId]?.length ?? 0;
      const accepted: File[] = [];
      for (const file of files) {
        const problem = pickProblem(file, rules);
        if (problem) {
          toast.error('Couldn’t attach the file', { description: problem });
          continue;
        }
        if (already + accepted.length >= max) {
          toast.warning(`You can attach up to ${max} files to one message.`);
          break;
        }
        accepted.push(file);
      }

      for (const file of accepted) {
        const key = `attachment-${++nextKey}`;
        const chat = target.chatId;
        write((prev) => ({
          ...prev,
          [chat]: [
            ...(prev[chat] ?? []),
            {
              key,
              fileName: file.name,
              size: file.size,
              doc: null,
              progress: 0,
              error: null,
            },
          ],
        }));
        documentsApi
          .uploadChatAttachment(chat, {
            file,
            accountId: target.accountId,
            onProgress: (progress) => patch(chat, key, { progress }),
          })
          .then((doc) => {
            if (removedKeys.current.delete(key)) {
              // ✕ was pressed while it uploaded: take it off the chat too.
              void documentsApi
                .removeChatAttachment(chat, doc.id)
                .catch(() => {});
              return;
            }
            patch(chat, key, { doc, progress: null });
          })
          .catch((error: unknown) => {
            if (removedKeys.current.delete(key)) return;
            patch(chat, key, { error: errorText(error), progress: null });
          });
      }
    },
    [rules, write, patch]
  );

  const remove = useCallback(
    (key: string) => {
      if (!chatId) return;
      const chat = chatId;
      const item = byChatRef.current[chat]?.find((a) => a.key === key);
      if (!item) return;
      write((prev) => ({
        ...prev,
        [chat]: (prev[chat] ?? []).filter((a) => a.key !== key),
      }));
      if (!item.doc) {
        // Still uploading: delete it once the upload answers.
        if (!item.error) removedKeys.current.add(key);
        return;
      }
      documentsApi
        .removeChatAttachment(chat, item.doc.id)
        .catch((error: unknown) => {
          // Already gone on the server: nothing to put back.
          if (error instanceof ApiError && error.status === 404) return;
          toast.error('Couldn’t remove the file', {
            description: errorText(error),
          });
          write((prev) => ({ ...prev, [chat]: [...(prev[chat] ?? []), item] }));
        });
    },
    [chatId, write]
  );

  /** The chat's ready files for Send; clears its chips. */
  const take = useCallback(
    (chat: string): Document[] => {
      const list = byChatRef.current[chat] ?? [];
      const ready = list
        .filter((a) => chatAttachmentState(a) === 'ready')
        .map((a) => a.doc!);
      if (list.length > 0) {
        write((prev) => {
          const next = { ...prev };
          delete next[chat];
          return next;
        });
      }
      return ready;
    },
    [write]
  );

  /** Puts sent files back as chips (the question couldn't be sent). */
  const restore = useCallback(
    (chat: string, docs: Document[]) => {
      if (docs.length === 0) return;
      write((prev) => ({
        ...prev,
        [chat]: [
          ...docs.map((doc) => ({
            key: `attachment-${++nextKey}`,
            fileName: doc.file_name,
            size: doc.size_bytes,
            doc,
            progress: null,
            error: null,
          })),
          ...(prev[chat] ?? []),
        ],
      }));
    },
    [write]
  );

  const items = (chatId && byChat[chatId]) || NO_ATTACHMENTS;
  const processing = items.some((a) => chatAttachmentState(a) === 'processing');

  // Status polling for the chat on screen, while a file is being read.
  useEffect(() => {
    if (!chatId || !processing) return;
    const chat = chatId;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      if (!stopped) timer = setTimeout(tick, CHAT_ATTACHMENT_POLL_MS);
    };
    function tick() {
      if (document.hidden) {
        schedule();
        return;
      }
      documentsApi
        .listChatAttachments(chat)
        .then((docs) => {
          if (stopped) return;
          const byId = new Map(docs.map((d) => [d.id, d]));
          write((prev) => {
            const list = prev[chat];
            if (!list) return prev;
            let changed = false;
            const next = list.map((a) => {
              const latest = a.doc ? byId.get(a.doc.id) : undefined;
              if (
                !latest ||
                (latest.status === a.doc!.status &&
                  latest.status_detail === a.doc!.status_detail)
              ) {
                return a;
              }
              changed = true;
              return { ...a, doc: latest };
            });
            return changed ? { ...prev, [chat]: next } : prev;
          });
        })
        // A failed poll changes nothing on screen; the next one retries.
        .catch(() => {})
        .finally(schedule);
    }
    schedule();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [chatId, processing, write]);

  const waiting = items.some((a) => {
    const state = chatAttachmentState(a);
    return state === 'uploading' || state === 'processing';
  });
  const failed = items.some((a) => chatAttachmentState(a) === 'failed');

  return {
    items,
    rules,
    add,
    remove,
    take,
    restore,
    /** At the per-message limit: the attach button stops taking files. */
    full: items.length >= rules.chat_attachment_max_files,
    /** Why Send is held back by the attachments, or null. */
    blockedReason: waiting
      ? 'Wait until your files are ready, then send.'
      : failed
        ? 'Remove the file that couldn’t be read, then send.'
        : null,
  };
}

export type ChatAttachmentsControl = ReturnType<typeof useChatAttachments>;
