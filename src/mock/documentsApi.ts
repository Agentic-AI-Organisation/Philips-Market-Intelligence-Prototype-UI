/**
 * research-api documents endpoints, as deployed on dev:
 * - account documents: GET/POST /accounts/{id}/documents (the list also
 *   holds every organization document)
 * - organization documents: GET /documents/organization (everyone),
 *   POST /documents/organization (admins and super users)
 * - shared: PATCH / DELETE /documents/{id}, GET /documents/{id}/content,
 *   GET /documents/upload-rules
 * - chat attachments: POST/GET /chats/{chat_id}/attachments,
 *   DELETE /chats/{chat_id}/attachments/{id}
 *
 * Both lists are paged, searched, filtered and sorted here, like research-api:
 * { items, total, limit, offset } (see listPage).
 *
 * Every document carries can_edit / can_delete, worked out here exactly like
 * research-api (see data/documents.ts). Errors use research-api's body
 * { error_code, error_desc }.
 *
 * Uploads arrive as multipart FormData, like the real API; text is extracted
 * on upload (src/mock/fileText.ts) so chat answers can use it.
 */

import {
  DEFAULT_UPLOAD_RULES,
  type DocumentFeature,
  type DocumentVisibility,
} from '~/api/documents';
import { PROTOTYPE_USER, prototypeCanManageDocuments } from '~/prototype/roles';

import { findAccount } from './data/accounts';
import {
  canDelete,
  canEdit,
  canSee,
  chatAttachments,
  documents,
  findDocument,
  isOwner,
  setSmartColumns,
  toApi,
  type StoredDocument,
} from './data/documents';
import { extractText } from './fileText';
import { reply, route, type MockRequest } from './server';
import {
  CURRENT_USER,
  accountNotFound,
  apiError,
  bodyOf,
  queryInt,
  queryOne,
  unprocessable,
  uuid,
} from './util';

export const MAX_FILE_BYTES = 50 * 1024 * 1024;
const ALLOWED_EXTENSIONS = DEFAULT_UPLOAD_RULES.allowed_extensions.map((e) =>
  e.replace(/^\./, '')
);
const NAME_MAX = 120;
const INSTRUCTIONS_MAX = 1000;
const FEATURES: DocumentFeature[] = ['chat', 'smart_columns'];

// research-api error codes (app/exceptions/service_errors.py).
const invalid = (reason: string) => apiError(400, 4002, reason);
const documentNotFound = (id: string) => apiError(404, 4059, `No document found with id ${id}`);
const chatNotFound = (id: string) => apiError(404, 4064, `No chat found with id ${id}`);

function forbiddenReason(doc: StoredDocument): string {
  if (doc.scope === 'organization') {
    return 'Only administrators and super users can change organization documents.';
  }
  if (doc.scope === 'chat') {
    return "Chat attachments can't be edited; remove the attachment and attach the file again.";
  }
  return 'Only the person who uploaded this document, administrators and super users can change it.';
}

function requireDocumentManager() {
  if (!prototypeCanManageDocuments()) {
    throw reply(401, { detail: 'Missing required role: acc_int.admin or acc_int.superuser' });
  }
}

function formOf(req: MockRequest): FormData {
  if (req.body instanceof FormData) return req.body;
  throw invalid('Expected multipart/form-data.');
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : '';
}

/**
 * Same order of checks as research-api's _validated_upload: a file is
 * required, the type must be allowed (415), the size within the limit (413),
 * and it can't be empty (400).
 */
function validFile(form: FormData): File {
  const file = form.get('file');
  if (!(file instanceof File)) throw invalid('A file is required.');
  const ext = extensionOf(file.name);
  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    throw apiError(
      415,
      4151,
      `File type '.${ext}' is not supported. Allowed: ${DEFAULT_UPLOAD_RULES.allowed_extensions.join(', ')}.`
    );
  }
  if (file.size > MAX_FILE_BYTES) {
    throw apiError(413, 4131, 'The file is larger than the 50 MB limit.');
  }
  if (file.size === 0) throw invalid('The file is empty.');
  return file;
}

function validName(value: unknown, fallback: string): string {
  const name = typeof value === 'string' && value.trim() ? value.trim() : fallback;
  if (!name) throw invalid('Name is required.');
  if (name.length > NAME_MAX) throw invalid(`Name must be at most ${NAME_MAX} characters.`);
  return name;
}

function validInstructions(value: unknown): string | null {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text.length > INSTRUCTIONS_MAX) {
    throw invalid(`Instructions must be at most ${INSTRUCTIONS_MAX} characters.`);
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

function fileNameStem(name: string): string {
  const dot = name.lastIndexOf('.');
  return (dot > 0 ? name.slice(0, dot) : name).slice(0, NAME_MAX);
}

/**
 * Prototype stand-in for research-agent's failure cases: a file whose name
 * contains "corrupt", "broken" or "password" fails after ~2 s with the
 * message research-agent gives for a damaged or protected file.
 */
function simulatedFailure(file: File): string | null {
  return /corrupt|broken|password/i.test(file.name)
    ? "The file couldn't be read (damaged or password-protected)."
    : null;
}

/**
 * Timings measured on dev (E2E, 2026-12-23): text files ~2 s, office/PDF/
 * images 4–8 s; a 60-page PDF ~40 s. The mock scales with size, capped.
 */
function timings(file: File, now: number) {
  const processingAt = now + 800;
  if (simulatedFailure(file)) return { processingAt, readyAt: now + 2_000 };
  const ext = extensionOf(file.name);
  const base = ['txt', 'md', 'csv'].includes(ext) ? 1_500 : 4_000;
  const perMb = Math.min(30_000, Math.round((file.size / (1024 * 1024)) * 1_500));
  return { processingAt, readyAt: now + base + perMb + Math.floor(Math.random() * 1_500) };
}

async function storeDocument(
  file: File,
  fields: Pick<
    StoredDocument,
    'scope' | 'account_id' | 'chat_id' | 'name' | 'instructions' | 'visibility' | 'use_in'
  >
): Promise<StoredDocument> {
  const now = Date.now();
  const { processingAt, readyAt } = timings(file, now);
  const failed = simulatedFailure(file);
  const doc: StoredDocument = {
    id: uuid(),
    ...fields,
    file_name: file.name,
    content_type: mimeFor(file),
    size_bytes: file.size,
    processing_at: processingAt,
    ready_at: readyAt,
    failed_reason: failed,
    owner_id: CURRENT_USER,
    owner_name: PROTOTYPE_USER.name,
    updated_by: null,
    created_at: new Date(now).toISOString(),
    updated_at: new Date(now).toISOString(),
    text: failed ? null : await extractText(file, file.name),
    file,
    sc_from: fields.use_in.includes('smart_columns') ? now : null,
    sc_to: null,
    deleted_at: null,
  };
  documents.unshift(doc);
  return doc;
}

async function createDocument(
  form: FormData,
  scope: 'account' | 'organization',
  accountId: string | null
): Promise<StoredDocument> {
  const file = validFile(form);
  return storeDocument(file, {
    scope,
    account_id: accountId,
    chat_id: null,
    name: validName(form.get('name'), fileNameStem(file.name)),
    instructions: validInstructions(form.get('instructions')),
    visibility: scope === 'organization' ? 'public' : validVisibility(form.get('visibility')),
    use_in: validFeatures(form.getAll('use_in')),
  });
}

/** A document this user can see, or 404 (4059) — same answer for "doesn't exist". */
function visible(id: string): StoredDocument {
  const doc = findDocument(id);
  if (!doc || !canSee(doc)) throw documentNotFound(id);
  return doc;
}

// ---------------------------------------------------------------------------
// Account documents
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Lists: paged, searched, filtered and sorted by the server, like research-api
// (GET /accounts/{id}/documents and GET /documents/organization take
// limit, offset, search, visibility (account list only), uploaded_by, use_in,
// sort and order, and return { items, total, limit, offset }).
// ---------------------------------------------------------------------------

const PAGE_SIZE_DEFAULT = 25;
const PAGE_SIZE_MAX = 100;
const SEARCH_MAX = 200;

const LIST_CHOICES = {
  visibility: ['private', 'public', 'organization'],
  uploaded_by: ['me', 'others'],
  use_in: FEATURES as string[],
  sort: ['created_at', 'name'],
  order: ['desc', 'asc'],
} as const;

type ListParam = keyof typeof LIST_CHOICES;

/** FastAPI's 422 for a query parameter, as research-api sends it. */
const badQuery = (key: string, msg: string) => unprocessable(msg, ['query', key]);

/** The rows of one list page (or a 422 reply for a bad parameter). */
function listPage(req: MockRequest, rows: StoredDocument[], params: ListParam[]) {
  const limit = queryInt(req, 'limit', PAGE_SIZE_DEFAULT);
  const offset = queryInt(req, 'offset', 0);
  if (limit < 1 || limit > PAGE_SIZE_MAX) {
    return badQuery('limit', `Input should be between 1 and ${PAGE_SIZE_MAX}`);
  }
  if (offset < 0) return badQuery('offset', 'Input should be greater than or equal to 0');
  const rawSearch = queryOne(req, 'search') ?? '';
  if (rawSearch.length > SEARCH_MAX) {
    return badQuery('search', `String should have at most ${SEARCH_MAX} characters`);
  }
  const chosen: Partial<Record<ListParam, string>> = {};
  for (const key of params) {
    const value = queryOne(req, key);
    if (value === undefined || value === '') continue;
    if (!(LIST_CHOICES[key] as readonly string[]).includes(value)) {
      return badQuery(key, `Input should be ${LIST_CHOICES[key].map((c) => `'${c}'`).join(', ')}`);
    }
    chosen[key] = value;
  }

  const search = rawSearch.trim().toLowerCase();
  const matching = rows.filter((d) => {
    if (chosen.visibility === 'organization' && d.scope !== 'organization') return false;
    if (
      (chosen.visibility === 'private' || chosen.visibility === 'public') &&
      (d.scope !== 'account' || d.visibility !== chosen.visibility)
    ) {
      return false;
    }
    if (chosen.uploaded_by === 'me' && !isOwner(d)) return false;
    if (chosen.uploaded_by === 'others' && isOwner(d)) return false;
    if (chosen.use_in && !d.use_in.includes(chosen.use_in as DocumentFeature)) return false;
    if (
      search &&
      ![d.name, d.file_name, d.instructions ?? '', d.owner_name].some((text) =>
        text.toLowerCase().includes(search)
      )
    ) {
      return false;
    }
    return true;
  });

  // id breaks ties, so a document never shows on two pages.
  const direction = chosen.order === 'asc' ? 1 : -1;
  const byName = chosen.sort === 'name';
  matching.sort((a, b) => {
    const first = byName
      ? a.name.toLowerCase().localeCompare(b.name.toLowerCase())
      : a.created_at.localeCompare(b.created_at);
    return (first || a.id.localeCompare(b.id)) * direction;
  });

  return {
    items: matching.slice(offset, offset + limit).map(toApi),
    total: matching.length,
    limit,
    offset,
  };
}

route('research', 'GET', '/accounts/:accountId/documents', (req) => {
  const { accountId } = req.params;
  if (!findAccount(accountId)) return accountNotFound(accountId);
  // The account's documents this user may see, and every organization document.
  const rows = documents.filter(
    (d) =>
      canSee(d) &&
      ((d.scope === 'account' && d.account_id === accountId) || d.scope === 'organization')
  );
  return listPage(req, rows, ['visibility', 'uploaded_by', 'use_in', 'sort', 'order']);
});

route(
  'research',
  'POST',
  '/accounts/:accountId/documents',
  async (req) => {
    const { accountId } = req.params;
    if (!findAccount(accountId)) return accountNotFound(accountId);
    return reply(201, toApi(await createDocument(formOf(req), 'account', accountId)));
  },
  { delayMs: 900 }
);

// ---------------------------------------------------------------------------
// Organization documents
// ---------------------------------------------------------------------------

route('research', 'GET', '/documents/organization', (req) =>
  listPage(
    req,
    documents.filter((d) => d.scope === 'organization' && canSee(d)),
    ['uploaded_by', 'use_in', 'sort', 'order']
  )
);

// The upload panel and the chat box check files against these limits.
route('research', 'GET', '/documents/upload-rules', () => ({
  ...DEFAULT_UPLOAD_RULES,
  max_file_bytes: MAX_FILE_BYTES,
}));

route(
  'research',
  'POST',
  '/documents/organization',
  async (req) => {
    requireDocumentManager();
    return reply(201, toApi(await createDocument(formOf(req), 'organization', null)));
  },
  { delayMs: 900 }
);

// ---------------------------------------------------------------------------
// Shared: edit, delete, content
// ---------------------------------------------------------------------------

route('research', 'PATCH', '/documents/:id', (req) => {
  const doc = visible(req.params.id);
  if (!canEdit(doc)) return apiError(403, 4031, forbiddenReason(doc));
  const body = bodyOf(req);
  let changed = false;
  if (typeof body.name === 'string') {
    if (!body.name.trim()) return invalid("Name can't be empty.");
    doc.name = validName(body.name, '');
    changed = true;
  }
  if ('instructions' in body) {
    doc.instructions = validInstructions(body.instructions);
    changed = true;
  }
  if ('visibility' in body && doc.scope === 'account') {
    doc.visibility = validVisibility(body.visibility);
    changed = true;
  }
  if (Array.isArray(body.use_in)) {
    const next = validFeatures(body.use_in);
    setSmartColumns(doc, next.includes('smart_columns'));
    doc.use_in = next;
    changed = true;
  }
  if (changed) {
    doc.updated_at = new Date().toISOString();
    doc.updated_by = CURRENT_USER;
  }
  return toApi(doc);
});

route('research', 'DELETE', '/documents/:id', (req) => {
  const doc = visible(req.params.id);
  if (!canDelete(doc)) return apiError(403, 4031, forbiddenReason(doc));
  doc.deleted_at = Date.now();
  return reply(204, null);
});

route('research', 'GET', '/documents/:id/content', (req) => {
  const doc = findDocument(req.params.id);
  if (!doc || !canSee(doc) || !doc.file) return documentNotFound(req.params.id);
  return typeof doc.file === 'function' ? doc.file() : doc.file;
});

// ---------------------------------------------------------------------------
// Chat attachments
// ---------------------------------------------------------------------------

/** Filled in by chatApi.ts (the chat store lives there). */
let chatInfo: (chatId: string) => { account_id: string; active: boolean } | undefined = () =>
  undefined;
export function setChatLookup(lookup: typeof chatInfo) {
  chatInfo = lookup;
}

/**
 * Which account a file attached to this chat belongs to — research-api's
 * _chat_account. A chat with messages must be this user's and active, and
 * its account is used. A new chat (id minted by the UI, no messages yet)
 * needs account_id.
 */
function chatAccount(chatId: string, accountId: string | null): string {
  const chat = chatInfo(chatId);
  if (chat) {
    if (!chat.active) throw chatNotFound(chatId);
    if (accountId && accountId !== chat.account_id) {
      throw invalid("account_id doesn't match the chat's account.");
    }
    return chat.account_id;
  }
  if (!accountId) throw invalid('account_id is required for a chat that has no messages yet.');
  if (!findAccount(accountId)) throw accountNotFound(accountId);
  return accountId;
}

route(
  'research',
  'POST',
  '/chats/:chatId/attachments',
  async (req) => {
    const { chatId } = req.params;
    const form = formOf(req);
    const rawAccount = form.get('account_id');
    const account = chatAccount(chatId, typeof rawAccount === 'string' && rawAccount ? rawAccount : null);
    const file = validFile(form);
    const doc = await storeDocument(file, {
      scope: 'chat',
      account_id: account,
      chat_id: chatId,
      name: fileNameStem(file.name),
      instructions: null,
      visibility: 'private',
      use_in: ['chat'],
    });
    return reply(201, toApi(doc));
  },
  { delayMs: 700 }
);

route('research', 'GET', '/chats/:chatId/attachments', (req) => ({
  attachments: chatAttachments(req.params.chatId).map(toApi),
}));

route('research', 'DELETE', '/chats/:chatId/attachments/:id', (req) => {
  const { chatId, id } = req.params;
  const doc = findDocument(id);
  if (!doc || doc.scope !== 'chat' || doc.chat_id !== chatId || !isOwner(doc)) {
    return documentNotFound(id);
  }
  doc.deleted_at = Date.now();
  return reply(204, null);
});
