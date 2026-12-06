import { axiosInstance } from '~/utils/apiClient';

// ---------------------------------------------------------------------------
// Types: the proposed research-api contract for notes
// ---------------------------------------------------------------------------

/**
 * A note the signed-in user wrote for one account. Notes are private: only
 * their author sees them, and the assistant uses them only in the author's
 * own chats about that account.
 */
export interface AccountNote {
  id: string;
  account_id: string;
  /** Empty when the user gave none; show displayTitle() instead. */
  title: string;
  /** Markdown: paragraphs, **bold**, _italic_, ### headings, lists, [links](url). */
  body: string;
  created_at: string;
  updated_at: string;
}

export interface NoteInput {
  title: string;
  body: string;
}

export const NOTE_TITLE_MAX = 120;
export const NOTE_BODY_MAX = 20_000;

/** The note's title, or its first line when it has none. */
export function displayTitle(note: Pick<AccountNote, 'title' | 'body'>): string {
  const title = note.title.trim();
  if (title) return title;
  const firstLine = plainText(note.body)
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean);
  if (!firstLine) return 'Untitled note';
  return firstLine.length > 60 ? `${firstLine.slice(0, 57).trimEnd()}…` : firstLine;
}

/** Markdown without its syntax, for snippets and search. */
export function plainText(markdown: string): string {
  return markdown
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*(?:[-*]|\d+\.)\s+/gm, '')
    .replace(/(\*\*|__|\*|_)(.+?)\1/g, '$2')
    .trim();
}

// ---------------------------------------------------------------------------
// research-api
// ---------------------------------------------------------------------------

export const notesApi = {
  list: (accountId: string) =>
    axiosInstance
      .get<{ notes: AccountNote[] }>(`/accounts/${encodeURIComponent(accountId)}/notes`)
      .then((r) => r.data.notes),

  create: (accountId: string, input: NoteInput) =>
    axiosInstance
      .post<AccountNote>(`/accounts/${encodeURIComponent(accountId)}/notes`, input)
      .then((r) => r.data),

  update: (id: string, input: Partial<NoteInput>) =>
    axiosInstance.patch<AccountNote>(`/notes/${id}`, input).then((r) => r.data),

  remove: (id: string) => axiosInstance.delete(`/notes/${id}`).then(() => undefined),
};
