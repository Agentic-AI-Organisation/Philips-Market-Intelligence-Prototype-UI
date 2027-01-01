import { axiosInstance, isAPIError } from '~/utils/apiClient';

import {
  toPageResponse,
  type PageRequest,
  type PageResponse,
} from './pagination';

// Notes on research-api (see "Notes API (UI integration guide)"). Notes are
// private: only their author sees them. There is no autosave; a note changes
// only when the user presses Save.

export type NoteVisibility = 'private';

/** A note in the list: everything except the full body. */
export interface NoteSummary {
  id: string;
  account_id: string;
  /** As typed; "" when the user gave none. */
  title: string;
  /** title, else the body's first line (max 60), else "Untitled note". */
  display_title: string;
  /** Start of the body as plain text, max 300 chars; line breaks kept. */
  preview: string;
  visibility: NoteVisibility;
  /** Goes up by 1 on every save. */
  revision: number;
  created_at: string;
  updated_at: string;
}

/** A whole note (read and edit pages). */
export interface Note {
  id: string;
  account_id: string;
  title: string;
  display_title: string;
  /** Markdown subset produced by the editor (see noteMarkdown.ts). */
  body: string;
  visibility: NoteVisibility;
  revision: number;
  created_at: string;
  updated_at: string;
}

export interface NoteInput {
  title: string;
  body: string;
}

/** Only the fields that changed, plus the revision the edit started from. */
export interface NoteUpdate {
  title?: string;
  body?: string;
  /** Leave out to save regardless of other changes ("Save mine anyway"). */
  base_revision?: number;
}

export const NOTE_TITLE_MAX = 120;
export const NOTE_BODY_MAX = 20_000;
export const NOTE_SEARCH_MAX = 200;
/** Notes per page in the list (the backend's default is 100). */
export const NOTES_PAGE_SIZE = 20;

/** React Query key prefix for an account's notes list (every page/search). */
export function notesListQueryKey(accountId: string) {
  return ['notes', accountId] as const;
}
/** Largest page size GET /accounts/{id}/notes accepts. */
export const NOTES_MAX_LIMIT = 500;

/** One page of the list, optionally searched (`query`, sent as `?q=`). */
export type NotesListRequest = PageRequest & { query?: string };

/** research-api `error_code`s the UI reacts to. */
export const NOTE_ERROR = {
  invalid: 4003,
  unknownAccount: 4042,
  notFound: 4060,
  conflict: 4096,
} as const;

/** A failed Notes call: HTTP status, research-api error_code and a message. */
export class NoteApiError extends Error {
  constructor(
    public status: number,
    public code: number | null,
    message: string
  ) {
    super(message);
    this.name = 'NoteApiError';
  }

  /** Someone else's note, a deleted one, or one that never existed. */
  get isNotFound() {
    return this.status === 404 && this.code !== NOTE_ERROR.unknownAccount;
  }

  /** Saved somewhere else since this edit started. */
  get isConflict() {
    return this.status === 409;
  }
}

/** Readable fallbacks when the backend gives no reason. */
function fallbackMessage(status: number): string {
  switch (status) {
    case 0:
      return 'Couldn’t reach the server. Try again.';
    case 401:
      return 'You don’t have permission to do this.';
    case 404:
      return 'This note may have been deleted, or you don’t have access to it.';
    case 409:
      return 'This note was changed somewhere else since you opened it.';
    default:
      return 'Something went wrong. Try again.';
  }
}

type ErrorBody = {
  error_code?: unknown;
  error_desc?: unknown;
  detail?: unknown;
};

function toNoteError(error: unknown): unknown {
  if (!isAPIError(error)) return error;
  const status = error.response?.status ?? 0;
  const body = error.response?.data as ErrorBody | undefined;
  const code = typeof body?.error_code === 'number' ? body.error_code : null;
  let message: string | undefined;
  if (typeof body?.error_desc === 'string' && body.error_desc.trim()) {
    message = body.error_desc.trim();
  } else if (typeof body?.detail === 'string' && body.detail.trim()) {
    message = body.detail.trim();
  } else if (Array.isArray(body?.detail)) {
    // FastAPI 422: { detail: [{ msg, loc }] }
    message = body.detail
      .map((d: { msg?: unknown }) => (typeof d?.msg === 'string' ? d.msg : ''))
      .filter(Boolean)
      .join('; ');
  }
  return new NoteApiError(status, code, message || fallbackMessage(status));
}

async function call<T>(run: () => Promise<{ data: T }>): Promise<T> {
  try {
    return (await run()).data;
  } catch (error) {
    throw toNoteError(error);
  }
}

const notePath = (id: string) => `/notes/${encodeURIComponent(id)}`;
const accountNotesPath = (accountId: string) =>
  `/accounts/${encodeURIComponent(accountId)}/notes`;

export const notesApi = {
  /**
   * GET /accounts/{id}/notes?limit=&offset=[&q=] — one page of the user's
   * notes, latest edit first: { items, total, limit, offset }. `total`
   * counts every match of the search, not just this page.
   */
  list: async (
    accountId: string,
    { query, limit, offset }: NotesListRequest
  ): Promise<PageResponse<NoteSummary>> => {
    const q = query?.trim().slice(0, NOTE_SEARCH_MAX);
    const request: PageRequest = {
      offset: Math.max(0, offset),
      limit:
        limit === undefined
          ? undefined
          : Math.min(Math.max(1, limit), NOTES_MAX_LIMIT),
    };
    const data = await call(() =>
      axiosInstance.get<unknown>(accountNotesPath(accountId), {
        // undefined params are dropped by axios.
        params: {
          limit: request.limit,
          offset: request.offset,
          q: q || undefined,
        },
      })
    );
    return toPageResponse<NoteSummary>(data, request);
  },

  /** POST /accounts/{id}/notes → 201 Note (revision 1). */
  create: (accountId: string, input: NoteInput) =>
    call(() => axiosInstance.post<Note>(accountNotesPath(accountId), input)),

  /** GET /notes/{id} → 200 Note. */
  get: (id: string) => call(() => axiosInstance.get<Note>(notePath(id))),

  /** PATCH /notes/{id} → 200 Note with the next revision. */
  update: (id: string, input: NoteUpdate) =>
    call(() => axiosInstance.patch<Note>(notePath(id), input)),

  /** DELETE /notes/{id} → 204. Permanent. */
  remove: async (id: string): Promise<void> => {
    await call(() => axiosInstance.delete(notePath(id)));
  },
};

/** The address of a note's read page, as chat sources link to it. */
export function noteHref(accountId: string, noteId: string): string {
  return `/accounts/${encodeURIComponent(accountId)}?tab=notes&note=${encodeURIComponent(noteId)}`;
}
