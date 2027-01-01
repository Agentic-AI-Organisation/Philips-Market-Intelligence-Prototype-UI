import { ApiError } from '../client';
import {
  DEFAULT_UPLOAD_RULES,
  DOCUMENT_INSTRUCTIONS_MAX,
  DOCUMENT_NAME_MAX,
  defaultDocumentName,
  documentErrorMessage,
  validateDocumentFile,
  type Document,
  type DocumentFeature,
  type DocumentListRequest,
  type DocumentScope,
  type DocumentsApi,
  type DocumentsPage,
  type DocumentVisibility,
  type UpdateDocumentInput,
  type UploadDocumentInput,
} from '../documents';
import {
  ACCOUNT_TEMPLATE_SEEDS,
  DOCUMENT_SEEDS,
  PEOPLE,
  type DocumentSeed,
} from './documentsData';
import { makePdf } from './pdf';

/**
 * In-memory stand-in for research-api's documents endpoints, following the
 * rules in the Documents API guide:
 * - account lists: the user's own documents plus everyone's Public ones
 *   (administrators see Private ones too);
 * - account documents: the uploader or an administrator may edit/delete
 *   (403 otherwise);
 * - organization documents: everyone sees them, only administrators upload,
 *   edit or delete them (401);
 * - chat attachments: only their owner sees or deletes them, nobody edits
 *   them; a chat's first attach names its account, later ones must match;
 * - can_edit / can_delete say what the signed-in user may do;
 * - documents the user can't see are 404, like deleted ones;
 * - new uploads are "uploaded", then "ready" after `processingMs`.
 * State lives until the page reloads.
 */

export interface MockUser {
  user_id: string;
  name: string | null;
}

export interface MockOptions {
  /** The signed-in user, read on every call. */
  currentUser: () => MockUser;
  /**
   * Whether the signed-in user has acc_int.admin or acc_int.superuser, read
   * on every call.
   */
  isAdmin: () => boolean | Promise<boolean>;
  /** Simulated network delay (ms). */
  delayMs?: number;
  /** How long a new upload takes to become "ready" (ms). Default 4000. */
  processingMs?: number;
  /** Clock, for tests. */
  now?: () => number;
  /**
   * Give every account without its own prototype documents a sample set
   * (ACCOUNT_TEMPLATE_SEEDS) the first time it's used. Default true.
   */
  sampleEveryAccount?: boolean;
}

interface StoredDocument {
  id: string;
  scope: DocumentScope;
  account_id: string | null;
  chat_id: string | null;
  name: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  visibility: DocumentVisibility;
  use_in: DocumentFeature[];
  instructions: string | null;
  status: Document['status'];
  status_detail: string | null;
  owner: MockUser;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  file: () => Blob;
}

const DAY = 86_400_000;
const FEATURES: DocumentFeature[] = ['chat', 'smart_columns'];
const FOOTER =
  'Synthetic sample document for Account Intelligence (local mock)';
const CONTENT_TYPES: Record<DocumentSeed['ext'], string> = {
  pdf: 'application/pdf',
  txt: 'text/plain',
  csv: 'text/csv',
};

function fromSeed(
  seed: DocumentSeed,
  now: number,
  me: MockUser
): StoredDocument {
  const created = new Date(now - seed.days_ago * DAY).toISOString();
  return {
    id: seed.id,
    scope: seed.scope,
    account_id: seed.account_id,
    chat_id: null,
    name: seed.name,
    file_name: `${seed.name.replace(/[–:]/g, '-').replace(/\s+/g, ' ')}.${seed.ext}`,
    content_type: CONTENT_TYPES[seed.ext],
    size_bytes: seed.size_kb * 1024,
    visibility: seed.scope === 'organization' ? 'public' : seed.visibility,
    use_in: [...seed.use_in],
    instructions: seed.instructions ?? null,
    status: seed.failed ? 'failed' : 'ready',
    status_detail: seed.failed ?? null,
    owner: seed.owner === 'me' ? { ...me } : { ...PEOPLE[seed.owner] },
    updated_by: null,
    created_at: created,
    updated_at: created,
    file:
      seed.ext === 'pdf'
        ? () => makePdf(seed.name, seed.text, FOOTER)
        : () => new Blob([seed.text], { type: CONTENT_TYPES[seed.ext] }),
  };
}

function fail(status: number, message = documentErrorMessage(status)): never {
  throw new ApiError(status, message);
}

export function createMockDocumentsApi(options: MockOptions): DocumentsApi {
  const now = options.now ?? Date.now;
  const delayMs = options.delayMs ?? 350;
  const processingMs = options.processingMs ?? 4000;
  /** chat_id → the account its first attachment named. */
  const chatAccounts = new Map<string, string>();
  // Seeds owned by 'me' belong to whoever is signed in when they're created.
  const docs: StoredDocument[] = DOCUMENT_SEEDS.map((s) =>
    fromSeed(s, now(), options.currentUser())
  );
  let nextId = 1;

  /** Accounts that already have documents (the prototype's, or a sample set). */
  const seededAccounts = new Set(
    DOCUMENT_SEEDS.map((s) => s.account_id).filter(
      (id): id is string => id !== null
    )
  );
  function ensureSamples(accountId: string) {
    if (options.sampleEveryAccount === false || seededAccounts.has(accountId))
      return;
    seededAccounts.add(accountId);
    for (const template of ACCOUNT_TEMPLATE_SEEDS) {
      docs.push(
        fromSeed(
          {
            ...template,
            id: `${template.id}--${accountId}`,
            account_id: accountId,
          },
          now(),
          options.currentUser()
        )
      );
    }
  }

  const wait = () =>
    delayMs > 0
      ? new Promise<void>((resolve) => setTimeout(resolve, delayMs))
      : Promise.resolve();
  const me = () => options.currentUser();
  const ownerOf = (d: StoredDocument): MockUser => d.owner;
  const isOwner = (d: StoredDocument) => d.owner.user_id === me().user_id;
  const isAdmin = async () => Boolean(await options.isAdmin());
  const canSee = (d: StoredDocument, admin: boolean) =>
    d.scope === 'organization' ||
    isOwner(d) ||
    (d.scope === 'account' && (admin || d.visibility === 'public'));
  const canEdit = (d: StoredDocument, admin: boolean) =>
    d.scope === 'chat'
      ? false
      : d.scope === 'organization'
        ? admin
        : admin || isOwner(d);
  const canDelete = (d: StoredDocument, admin: boolean) =>
    d.scope === 'chat' ? isOwner(d) : canEdit(d, admin);
  /** A new upload finishes processing `processingMs` after it was made. */
  const settle = (d: StoredDocument) => {
    if (
      d.status === 'uploaded' &&
      now() - Date.parse(d.created_at) >= processingMs
    ) {
      d.status = 'ready';
    }
  };
  /**
   * One page of `rows` as the paged list endpoints answer it: the request's
   * filters, then its order (id breaks ties, as on the server), then
   * limit/offset. `total` counts every match.
   */
  function page(
    rows: StoredDocument[],
    request: DocumentListRequest,
    admin: boolean
  ): DocumentsPage {
    const search = request.search?.trim().toLowerCase();
    const matches = rows.filter((d) => {
      if (
        search &&
        ![d.name, d.file_name, d.instructions ?? '', d.owner.name ?? ''].some(
          (v) => v.toLowerCase().includes(search)
        )
      ) {
        return false;
      }
      if (request.visibility === 'organization' && d.scope !== 'organization')
        return false;
      if (
        (request.visibility === 'private' || request.visibility === 'public') &&
        (d.scope !== 'account' || d.visibility !== request.visibility)
      ) {
        return false;
      }
      if (request.uploadedBy === 'me' && !isOwner(d)) return false;
      if (request.uploadedBy === 'others' && isOwner(d)) return false;
      if (request.useIn && !d.use_in.includes(request.useIn)) return false;
      return true;
    });
    const dir = request.order === 'asc' ? 1 : -1;
    const key = (d: StoredDocument) =>
      request.sort === 'name' ? d.name.toLowerCase() : d.created_at;
    matches.sort(
      (a, b) =>
        (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0) * dir ||
        a.id.localeCompare(b.id) * dir
    );
    const limit = Math.min(Math.max(1, request.limit ?? 25), 100);
    const offset = Math.max(0, request.offset);
    return {
      items: matches.slice(offset, offset + limit).map((d) => toApi(d, admin)),
      total: matches.length,
      limit,
      offset,
    };
  }

  function toApi(d: StoredDocument, admin: boolean): Document {
    settle(d);
    const owner = ownerOf(d);
    return {
      id: d.id,
      scope: d.scope,
      account_id: d.account_id,
      chat_id: d.chat_id,
      name: d.name,
      file_name: d.file_name,
      content_type: d.content_type,
      size_bytes: d.size_bytes,
      visibility: d.visibility,
      use_in: [...d.use_in],
      instructions: d.instructions,
      status: d.status,
      status_detail: d.status_detail,
      uploaded_by: { user_id: owner.user_id, name: owner.name },
      is_owner: isOwner(d),
      can_edit: canEdit(d, admin),
      can_delete: canDelete(d, admin),
      updated_by: d.updated_by,
      created_at: d.created_at,
      updated_at: d.updated_at,
    };
  }

  /** Visible to this user, or 404 — never reveals other users' documents. */
  function find(id: string, admin: boolean): StoredDocument {
    const doc = docs.find((d) => d.id === id);
    if (!doc || !canSee(doc, admin)) fail(404);
    return doc;
  }

  /** The guide's edit/delete rules. */
  async function editable(
    id: string,
    action: 'edit' | 'delete'
  ): Promise<{ doc: StoredDocument; admin: boolean }> {
    const admin = await isAdmin();
    const doc = find(id, admin);
    const allowed =
      action === 'edit' ? canEdit(doc, admin) : canDelete(doc, admin);
    if (!allowed) fail(doc.scope === 'organization' ? 401 : 403);
    return { doc, admin };
  }

  function checkName(value: string): string {
    const name = value.trim();
    if (!name) fail(422, 'Give the document a name.');
    if (name.length > DOCUMENT_NAME_MAX) {
      fail(422, `The name can be up to ${DOCUMENT_NAME_MAX} characters.`);
    }
    return name;
  }

  function checkInstructions(value: string | null | undefined) {
    const text = (value ?? '').trim();
    if (text.length > DOCUMENT_INSTRUCTIONS_MAX) {
      fail(
        400,
        `“When to use” can be up to ${DOCUMENT_INSTRUCTIONS_MAX} characters.`
      );
    }
    return text || null;
  }

  async function create(
    input: UploadDocumentInput,
    scope: DocumentScope,
    accountId: string | null,
    chatId: string | null = null
  ): Promise<Document> {
    const problem = validateDocumentFile(input.file);
    if (problem) {
      const status =
        input.file.size === 0 ? 400 : /50 MB/.test(problem) ? 413 : 415;
      fail(status, problem);
    }
    const name = input.name.trim()
      ? checkName(input.name)
      : defaultDocumentName(input.file.name);
    const instructions = checkInstructions(input.instructions);
    for (const step of [0, 25, 50, 75, 100]) {
      input.onProgress?.(step);
      if (step < 100) await new Promise((r) => setTimeout(r, delayMs / 3));
    }
    const created = new Date(now()).toISOString();
    const file = input.file;
    const doc: StoredDocument = {
      id: `doc-local-${nextId++}`,
      scope,
      account_id: accountId,
      chat_id: chatId,
      name,
      file_name: file.name,
      content_type: file.type || 'application/octet-stream',
      size_bytes: file.size,
      visibility:
        scope === 'organization' ? 'public' : (input.visibility ?? 'private'),
      use_in: FEATURES.filter((f) => input.useIn.includes(f)),
      instructions,
      status: 'uploaded',
      status_detail: null,
      owner: { ...me() },
      updated_by: null,
      created_at: created,
      updated_at: created,
      file: () => file,
    };
    docs.unshift(doc);
    return toApi(doc, await isAdmin());
  }

  return {
    // Like the paged API: the account's documents the user may see plus
    // every organization document.
    async listForAccount(accountId, request) {
      await wait();
      ensureSamples(accountId);
      const admin = await isAdmin();
      return page(
        docs.filter(
          (d) =>
            d.scope === 'organization' ||
            (d.scope === 'account' &&
              d.account_id === accountId &&
              canSee(d, admin))
        ),
        request,
        admin
      );
    },

    async listOrganization(request) {
      await wait();
      const admin = await isAdmin();
      return page(
        docs.filter((d) => d.scope === 'organization'),
        request,
        admin
      );
    },

    async uploadToAccount(accountId, input) {
      await wait();
      ensureSamples(accountId);
      return create(input, 'account', accountId);
    },

    async uploadOrganization(input) {
      await wait();
      if (!(await options.isAdmin())) fail(401);
      return create(input, 'organization', null);
    },

    async update(id, input: UpdateDocumentInput) {
      await wait();
      const { doc, admin } = await editable(id, 'edit');
      if (input.name !== undefined) doc.name = checkName(input.name);
      if (input.instructions !== undefined) {
        doc.instructions = checkInstructions(input.instructions);
      }
      if (input.visibility && doc.scope === 'account') {
        doc.visibility = input.visibility;
      }
      if (input.use_in) {
        const next = input.use_in;
        doc.use_in = FEATURES.filter((f) => next.includes(f));
      }
      doc.updated_by = me().user_id;
      doc.updated_at = new Date(now()).toISOString();
      return toApi(doc, admin);
    },

    async remove(id) {
      await wait();
      const { doc } = await editable(id, 'delete');
      docs.splice(docs.indexOf(doc), 1);
    },

    async download(id) {
      await wait();
      return find(id, await isAdmin()).file();
    },

    async getUploadRules() {
      await wait();
      return { ...DEFAULT_UPLOAD_RULES };
    },

    async listChatAttachments(chatId) {
      await wait();
      const admin = await isAdmin();
      return docs
        .filter((d) => d.chat_id === chatId && isOwner(d))
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .map((d) => toApi(d, admin));
    },

    async uploadChatAttachment(chatId, input) {
      await wait();
      const known = chatAccounts.get(chatId);
      if (!known && !input.accountId) {
        fail(400, 'Name the chat’s account with its first attachment.');
      }
      if (known && input.accountId && input.accountId !== known) {
        fail(400, 'This chat belongs to another account.');
      }
      const accountId = known ?? input.accountId!;
      chatAccounts.set(chatId, accountId);
      return create(
        {
          file: input.file,
          name: input.file.name,
          instructions: '',
          useIn: ['chat'],
          onProgress: input.onProgress,
        },
        'chat',
        accountId,
        chatId
      );
    },

    async removeChatAttachment(chatId, id) {
      await wait();
      const doc = docs.find(
        (d) => d.id === id && d.chat_id === chatId && isOwner(d)
      );
      if (!doc) fail(404);
      docs.splice(docs.indexOf(doc), 1);
    },
  };
}
