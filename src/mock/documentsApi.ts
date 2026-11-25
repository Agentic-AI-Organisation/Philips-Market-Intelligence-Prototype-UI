/**
 * research-api documents endpoints (account + organization documents) and
 * chatquery-api chat attachments. Uploads arrive as multipart FormData, like
 * the real API; text is extracted on upload (src/mock/fileText.ts).
 */

import type { DocumentFeature, DocumentVisibility } from '~/api/documents';
import { PROTOTYPE_USER } from '~/prototype/roles';

import { findAccount } from './data/accounts';
import {
  canSee,
  chatAttachments,
  documents,
  findDocument,
  isOwner,
  orgDocsTurnedOff,
  setSmartColumns,
  toApi,
  type StoredDocument,
} from './data/documents';
import { extractText } from './fileText';
import { notFound, reply, route, type MockRequest } from './server';
import { CURRENT_USER, bodyOf, requireAdmin, unprocessable, uuid } from './util';

export const MAX_FILE_BYTES = 50 * 1024 * 1024;
const ALLOWED_EXTENSIONS = new Set([
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'ppt', 'pptx', 'txt', 'md', 'png', 'jpg', 'jpeg',
]);
const NAME_MAX = 120;
const INSTRUCTIONS_MAX = 1000;
const FEATURES: DocumentFeature[] = ['chat', 'smart_columns'];

function formOf(req: MockRequest): FormData {
  if (req.body instanceof FormData) return req.body;
  throw unprocessable('Expected multipart/form-data');
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : '';
}

function validFile(form: FormData): File {
  const file = form.get('file');
  if (!(file instanceof File)) throw unprocessable('Field required', ['body', 'file']);
  if (!ALLOWED_EXTENSIONS.has(extensionOf(file.name))) {
    throw reply(415, { detail: `File type .${extensionOf(file.name)} is not supported.` });
  }
  if (file.size > MAX_FILE_BYTES) {
    throw reply(413, { detail: 'File is larger than the 50 MB limit.' });
  }
  return file;
}

function validName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name) throw unprocessable('Name is required', ['body', 'name']);
  if (name.length > NAME_MAX) throw unprocessable(`Name must be at most ${NAME_MAX} characters`, ['body', 'name']);
  return name;
}

function validInstructions(value: unknown): string | null {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text.length > INSTRUCTIONS_MAX) {
    throw unprocessable(`Instructions must be at most ${INSTRUCTIONS_MAX} characters`, ['body', 'instructions']);
  }
  return text || null;
}

function validFeatures(values: unknown[]): DocumentFeature[] {
  return FEATURES.filter((f) => values.includes(f));
}

function validVisibility(value: unknown): DocumentVisibility {
  return value === 'public' ? 'public' : 'private';
}

function mimeFor(file: File): string {
  if (file.type) return file.type;
  const ext = extensionOf(file.name);
  return ext === 'md' ? 'text/markdown' : ext === 'csv' ? 'text/csv' : 'application/octet-stream';
}

async function createDocument(
  form: FormData,
  scope: 'account' | 'organization',
  accountId: string | null
): Promise<StoredDocument> {
  const file = validFile(form);
  const name = validName(form.get('name'));
  const instructions = validInstructions(form.get('instructions'));
  const useIn = validFeatures(form.getAll('use_in'));
  const now = Date.now();
  const doc: StoredDocument = {
    id: `doc-${uuid()}`,
    scope,
    account_id: accountId,
    name,
    file_name: file.name,
    content_type: mimeFor(file),
    size_bytes: file.size,
    visibility: scope === 'organization' ? 'public' : validVisibility(form.get('visibility')),
    use_in: useIn,
    instructions,
    // "Processing" for a few seconds — parsing + indexing in the real system.
    ready_at: now + 4_000 + Math.floor(Math.random() * 2_000),
    failed_reason: file.size === 0 ? 'The file is empty.' : null,
    owner_id: CURRENT_USER,
    owner_name: PROTOTYPE_USER.name,
    created_at: new Date(now).toISOString(),
    updated_at: new Date(now).toISOString(),
    text: await extractText(file, file.name),
    file,
    sc_from: useIn.includes('smart_columns') ? now : null,
    sc_to: null,
    deleted_at: null,
  };
  documents.unshift(doc);
  return doc;
}

function newestFirst(a: StoredDocument, b: StoredDocument) {
  return a.created_at < b.created_at ? 1 : -1;
}

/** Owners edit their account documents; admins edit organization documents. */
function editable(id: string): StoredDocument {
  const doc = findDocument(id);
  if (!doc || !canSee(doc)) throw notFound('Document not found');
  if (doc.scope === 'organization') requireAdmin();
  else if (!isOwner(doc)) throw reply(403, { detail: 'Only the person who uploaded this document can change it.' });
  return doc;
}

// ---------------------------------------------------------------------------
// Account documents
// ---------------------------------------------------------------------------

route('research', 'GET', '/accounts/:accountId/documents', (req) => {
  const { accountId } = req.params;
  if (!findAccount(accountId)) return notFound(`Account ${accountId} not found`);
  return documents
    .filter((d) => d.scope === 'account' && d.account_id === accountId && canSee(d))
    .sort(newestFirst)
    .map(toApi);
});

route(
  'research',
  'POST',
  '/accounts/:accountId/documents',
  async (req) => {
    const { accountId } = req.params;
    if (!findAccount(accountId)) return notFound(`Account ${accountId} not found`);
    return toApi(await createDocument(formOf(req), 'account', accountId));
  },
  { delayMs: 900 }
);

// ---------------------------------------------------------------------------
// Organization documents
// ---------------------------------------------------------------------------

route('research', 'GET', '/documents/organization', () =>
  documents
    .filter((d) => d.scope === 'organization' && canSee(d))
    .sort(newestFirst)
    .map(toApi)
);

route(
  'research',
  'POST',
  '/documents/organization',
  async (req) => {
    requireAdmin();
    return toApi(await createDocument(formOf(req), 'organization', null));
  },
  { delayMs: 900 }
);

// ---------------------------------------------------------------------------
// Shared: edit, delete, per-user preference, content
// ---------------------------------------------------------------------------

route('research', 'PATCH', '/documents/:id', (req) => {
  const doc = editable(req.params.id);
  const body = bodyOf(req);
  if ('name' in body) doc.name = validName(body.name);
  if ('instructions' in body) doc.instructions = validInstructions(body.instructions);
  if ('visibility' in body && doc.scope === 'account') doc.visibility = validVisibility(body.visibility);
  if (Array.isArray(body.use_in)) {
    const next = validFeatures(body.use_in);
    setSmartColumns(doc, next.includes('smart_columns'));
    doc.use_in = next;
  }
  doc.updated_at = new Date().toISOString();
  return toApi(doc);
});

route('research', 'DELETE', '/documents/:id', (req) => {
  const doc = editable(req.params.id);
  doc.deleted_at = Date.now();
  return reply(204, null);
});

route('research', 'PUT', '/documents/:id/preference', (req) => {
  const doc = findDocument(req.params.id);
  if (!doc || !canSee(doc)) return notFound('Document not found');
  if (doc.scope !== 'organization') {
    return unprocessable('Only organization documents can be turned on or off per person.');
  }
  const enabled = bodyOf(req).enabled;
  if (typeof enabled !== 'boolean') return unprocessable('Field required', ['body', 'enabled']);
  if (enabled) orgDocsTurnedOff.delete(doc.id);
  else if (!orgDocsTurnedOff.has(doc.id)) orgDocsTurnedOff.set(doc.id, Date.now());
  return toApi(doc);
});

route('research', 'GET', '/documents/:id/content', (req) => {
  const doc = findDocument(req.params.id);
  if (!doc || !canSee(doc) || !doc.file) return notFound('Document not found');
  return typeof doc.file === 'function' ? doc.file() : doc.file;
});

// ---------------------------------------------------------------------------
// chatquery-api: chat attachments (chat-only, extracted straight away)
// ---------------------------------------------------------------------------

route(
  'chat',
  'POST',
  '/chat-attachments',
  async (req) => {
    const form = formOf(req);
    const file = validFile(form);
    const accountId = form.get('account_id');
    if (typeof accountId !== 'string' || !accountId) {
      return unprocessable('Field required', ['body', 'account_id']);
    }
    const attachment = {
      attachment_id: `att-${uuid()}`,
      account_id: accountId,
      file_name: file.name,
      content_type: mimeFor(file),
      size_bytes: file.size,
      text: await extractText(file, file.name),
      file,
    };
    chatAttachments.set(attachment.attachment_id, attachment);
    return {
      attachment_id: attachment.attachment_id,
      file_name: attachment.file_name,
      content_type: attachment.content_type,
      size_bytes: attachment.size_bytes,
    };
  },
  { delayMs: 700 }
);

route('chat', 'GET', '/chat-attachments/:id/content', (req) => {
  const att = chatAttachments.get(req.params.id);
  return att ? att.file : notFound('Attachment not found');
});

