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
  type DocumentScope,
  type DocumentsApi,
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
 * - account lists: the user's own documents plus everyone's Public ones;
 * - account documents: only the uploader may edit/delete (403);
 * - organization documents: everyone sees them, only admins upload, edit or
 *   delete them (401); each user has their own "Use in my chats" switch;
 * - documents the user can't see are 404, like deleted ones;
 * - new uploads stay "uploaded" (extraction isn't built yet).
 * State lives until the page reloads.
 */

export interface MockUser {
  user_id: string;
  name: string | null;
}

export interface MockOptions {
  /** The signed-in user, read on every call. */
  currentUser: () => MockUser;
  /** Whether the signed-in user has acc_int.admin, read on every call. */
  isAdmin: () => boolean | Promise<boolean>;
  /** Simulated network delay (ms). */
  delayMs?: number;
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
  created_at: string;
  updated_at: string;
  file: () => Blob;
  /** user_ids that switched this organization document off. */
  turned_off_by: Set<string>;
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
    created_at: created,
    updated_at: created,
    file:
      seed.ext === 'pdf'
        ? () => makePdf(seed.name, seed.text, FOOTER)
        : () => new Blob([seed.text], { type: CONTENT_TYPES[seed.ext] }),
    turned_off_by: new Set(),
  };
}

function fail(status: number, message = documentErrorMessage(status)): never {
  throw new ApiError(status, message);
}

export function createMockDocumentsApi(options: MockOptions): DocumentsApi {
  const now = options.now ?? Date.now;
  const delayMs = options.delayMs ?? 350;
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
  const canSee = (d: StoredDocument) =>
    d.scope === 'organization' || isOwner(d) || d.visibility === 'public';
  const newestFirst = (a: StoredDocument, b: StoredDocument) =>
    b.created_at.localeCompare(a.created_at);

  function toApi(d: StoredDocument): Document {
    const owner = ownerOf(d);
    return {
      id: d.id,
      scope: d.scope,
      account_id: d.account_id,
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
      enabled_for_me:
        d.scope !== 'organization' || !d.turned_off_by.has(me().user_id),
      created_at: d.created_at,
      updated_at: d.updated_at,
    };
  }

  /** Visible to this user, or 404 — never reveals other users' documents. */
  function find(id: string): StoredDocument {
    const doc = docs.find((d) => d.id === id);
    if (!doc || !canSee(doc)) fail(404);
    return doc;
  }

  /** The guide's edit/delete rule. */
  async function editable(id: string): Promise<StoredDocument> {
    const doc = find(id);
    if (doc.scope === 'organization') {
      if (!(await options.isAdmin())) fail(401);
    } else if (!isOwner(doc)) {
      fail(403);
    }
    return doc;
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
    accountId: string | null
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
      created_at: created,
      updated_at: created,
      file: () => file,
      turned_off_by: new Set(),
    };
    docs.unshift(doc);
    return toApi(doc);
  }

  return {
    async listForAccount(accountId) {
      await wait();
      ensureSamples(accountId);
      return docs
        .filter(
          (d) =>
            d.scope === 'account' && d.account_id === accountId && canSee(d)
        )
        .sort(newestFirst)
        .map(toApi);
    },

    async listOrganization() {
      await wait();
      return docs
        .filter((d) => d.scope === 'organization')
        .sort(newestFirst)
        .map(toApi);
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
      const doc = await editable(id);
      if (input.name !== undefined) doc.name = checkName(input.name);
      if (input.instructions !== undefined) {
        doc.instructions = checkInstructions(input.instructions);
      }
      if (input.visibility && doc.scope === 'account') {
        // Making it Private also clears other users' settings for it.
        if (input.visibility === 'private') doc.turned_off_by.clear();
        doc.visibility = input.visibility;
      }
      if (input.use_in) {
        const next = input.use_in;
        doc.use_in = FEATURES.filter((f) => next.includes(f));
      }
      doc.updated_at = new Date(now()).toISOString();
      return toApi(doc);
    },

    async remove(id) {
      await wait();
      const doc = await editable(id);
      docs.splice(docs.indexOf(doc), 1);
    },

    async setEnabledForMe(id, enabled) {
      await wait();
      const doc = find(id);
      if (doc.scope !== 'organization') {
        fail(400, 'Only organization documents can be turned on or off.');
      }
      if (enabled) doc.turned_off_by.delete(me().user_id);
      else doc.turned_off_by.add(me().user_id);
      return toApi(doc);
    },

    async download(id) {
      await wait();
      return find(id).file();
    },

    async getUploadRules() {
      await wait();
      return { ...DEFAULT_UPLOAD_RULES };
    },
  };
}
