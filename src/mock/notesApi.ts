/**
 * research-api notes endpoints (see the real UI's src/api/notes.ts). Notes
 * are private: every call only sees the signed-in user's own notes, and
 * someone else's note answers 404. Every save bumps `revision`; a PATCH whose
 * base_revision is out of date answers 409, as research-api does.
 */

import { NOTES_MAX_LIMIT, NOTE_BODY_MAX, NOTE_ERROR, NOTE_TITLE_MAX } from '~/api/notes';

import { findAccount } from './data/accounts';
import {
  findNote,
  myNotesFor,
  notes,
  plainText,
  toNote,
  toSummary,
  type StoredNote,
} from './data/notes';
import { reply, route } from './server';
import {
  CURRENT_USER,
  accountNotFound,
  apiError,
  bodyOf,
  queryInt,
  queryOne,
  uuid,
} from './util';

/** research-api's default page size for GET /accounts/{id}/notes. */
const DEFAULT_LIMIT = 100;

function invalid(desc: string) {
  return apiError(400, NOTE_ERROR.invalid, desc);
}

function validTitle(value: unknown): string {
  const title = typeof value === 'string' ? value.trim() : '';
  if (title.length > NOTE_TITLE_MAX) {
    throw invalid(`The title can be up to ${NOTE_TITLE_MAX} characters.`);
  }
  return title;
}

function validBody(value: unknown): string {
  const body = typeof value === 'string' ? value.replace(/\s+$/, '') : '';
  if (body.length > NOTE_BODY_MAX) {
    throw invalid(`A note can be up to ${NOTE_BODY_MAX.toLocaleString('en-US')} characters.`);
  }
  return body;
}

/** The note if it exists and belongs to the signed-in user; else 404. */
function myNote(id: string): StoredNote {
  const note = findNote(id);
  if (!note || note.owner_id !== CURRENT_USER) {
    throw apiError(404, NOTE_ERROR.notFound, 'Note not found');
  }
  return note;
}

route('research', 'GET', '/accounts/:accountId/notes', (req) => {
  const { accountId } = req.params;
  if (!findAccount(accountId)) return accountNotFound(accountId);
  const limit = queryInt(req, 'limit', DEFAULT_LIMIT);
  const offset = Math.max(0, queryInt(req, 'offset', 0));
  if (limit < 1 || limit > NOTES_MAX_LIMIT) {
    return reply(422, {
      detail: [
        {
          loc: ['query', 'limit'],
          msg: `Input should be between 1 and ${NOTES_MAX_LIMIT}`,
          type: 'value_error',
        },
      ],
    });
  }
  const q = queryOne(req, 'q')?.trim().toLowerCase();
  const matched = myNotesFor(accountId).filter(
    (n) => !q || `${n.title}\n${plainText(n.body)}`.toLowerCase().includes(q)
  );
  return {
    items: matched.slice(offset, offset + limit).map(toSummary),
    total: matched.length,
    limit,
    offset,
  };
});

route(
  'research',
  'POST',
  '/accounts/:accountId/notes',
  (req) => {
    const { accountId } = req.params;
    if (!findAccount(accountId)) return accountNotFound(accountId);
    const body = bodyOf(req);
    const title = validTitle(body.title);
    const text = validBody(body.body);
    if (!title && !text.trim()) return invalid('A note needs a title or some text.');
    const now = new Date().toISOString();
    const note: StoredNote = {
      id: `note-${uuid()}`,
      owner_id: CURRENT_USER,
      account_id: accountId,
      title,
      body: text,
      revision: 1,
      created_at: now,
      updated_at: now,
    };
    notes.unshift(note);
    return reply(201, toNote(note));
  },
  { delayMs: 250 }
);

route('research', 'GET', '/notes/:id', (req) => toNote(myNote(req.params.id)));

route(
  'research',
  'PATCH',
  '/notes/:id',
  (req) => {
    const note = myNote(req.params.id);
    const body = bodyOf(req);
    if (typeof body.base_revision === 'number' && body.base_revision !== note.revision) {
      return apiError(
        409,
        NOTE_ERROR.conflict,
        'This note was changed somewhere else since you opened it.'
      );
    }
    const title = 'title' in body ? validTitle(body.title) : note.title;
    const text = 'body' in body ? validBody(body.body) : note.body;
    if (!title && !text.trim()) return invalid('A note needs a title or some text.');
    note.title = title;
    note.body = text;
    note.revision += 1;
    note.updated_at = new Date().toISOString();
    return toNote(note);
  },
  { delayMs: 250 }
);

route('research', 'DELETE', '/notes/:id', (req) => {
  const note = myNote(req.params.id);
  notes.splice(notes.indexOf(note), 1);
  return reply(204);
});
