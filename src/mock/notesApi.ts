/**
 * research-api notes endpoints. Notes are private: every call only sees the
 * signed-in user's own notes, and someone else's note answers 404.
 */

import { NOTE_BODY_MAX, NOTE_TITLE_MAX } from '~/api/notes';

import { findAccount } from './data/accounts';
import { findNote, myNotesFor, notes, toApi, type StoredNote } from './data/notes';
import { notFound, reply, route } from './server';
import { CURRENT_USER, bodyOf, unprocessable, uuid } from './util';

function newestFirst(a: StoredNote, b: StoredNote) {
  return a.updated_at < b.updated_at ? 1 : -1;
}

function validTitle(value: unknown): string {
  const title = typeof value === 'string' ? value.trim() : '';
  if (title.length > NOTE_TITLE_MAX) {
    throw unprocessable(`Title must be at most ${NOTE_TITLE_MAX} characters`, ['body', 'title']);
  }
  return title;
}

function validBody(value: unknown): string {
  const body = typeof value === 'string' ? value.replace(/\s+$/, '') : '';
  if (body.length > NOTE_BODY_MAX) {
    throw unprocessable(`A note can be at most ${NOTE_BODY_MAX.toLocaleString()} characters`, ['body', 'body']);
  }
  return body;
}

/** The note if it exists and belongs to the signed-in user; else 404. */
function myNote(id: string): StoredNote {
  const note = findNote(id);
  if (!note || note.owner_id !== CURRENT_USER) throw notFound('Note not found');
  return note;
}

route('research', 'GET', '/accounts/:accountId/notes', (req) => {
  const { accountId } = req.params;
  if (!findAccount(accountId)) return notFound(`Account ${accountId} not found`);
  return { notes: myNotesFor(accountId).sort(newestFirst).map(toApi) };
});

route(
  'research',
  'POST',
  '/accounts/:accountId/notes',
  (req) => {
    const { accountId } = req.params;
    if (!findAccount(accountId)) return notFound(`Account ${accountId} not found`);
    const body = bodyOf(req);
    const title = validTitle(body.title);
    const text = validBody(body.body);
    if (!title && !text.trim()) {
      return reply(400, { detail: 'A note needs a title or some text.' });
    }
    const now = new Date().toISOString();
    const note: StoredNote = {
      id: `note-${uuid()}`,
      owner_id: CURRENT_USER,
      account_id: accountId,
      title,
      body: text,
      created_at: now,
      updated_at: now,
    };
    notes.unshift(note);
    return reply(201, toApi(note));
  },
  { delayMs: 250 }
);

route(
  'research',
  'PATCH',
  '/notes/:id',
  (req) => {
    const note = myNote(req.params.id);
    const body = bodyOf(req);
    if ('title' in body) note.title = validTitle(body.title);
    if ('body' in body) note.body = validBody(body.body);
    note.updated_at = new Date().toISOString();
    return toApi(note);
  },
  { delayMs: 250 }
);

route('research', 'DELETE', '/notes/:id', (req) => {
  const note = myNote(req.params.id);
  notes.splice(notes.indexOf(note), 1);
  return reply(204);
});
