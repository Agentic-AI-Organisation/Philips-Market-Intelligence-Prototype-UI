import { axiosInstance, isAPIError } from '~/utils/apiClient';
import { appConfigs } from '~/utils/appConfig';

import { ApiError, errorCodeOf } from './client';
import {
  toPageResponse,
  type PageRequest,
  type PageResponse,
} from './pagination';

// Documents on research-api (see "Documents API (UI integration guide)").
// Account documents: the signed-in user's own plus everyone's Public ones.
// Organization documents: uploaded by administrators, used for everyone.
// Chat attachments: files attached to one chat's questions. The backend
// enforces every permission and says what the user may do (can_edit /
// can_delete); the UI only hides actions the user can't take.

export type DocumentScope = 'account' | 'organization' | 'chat';
export type DocumentVisibility = 'private' | 'public';
export type DocumentFeature = 'chat' | 'smart_columns';
export type DocumentStatus = 'uploaded' | 'processing' | 'ready' | 'failed';

export interface Document {
  id: string;
  scope: DocumentScope;
  /** null for organization documents. */
  account_id: string | null;
  /** Set only for chat attachments. */
  chat_id: string | null;
  /** Display name, 1–120 characters. */
  name: string;
  /** Original file name, used for downloads. */
  file_name: string;
  content_type: string;
  size_bytes: number;
  /** Always "public" for organization documents. */
  visibility: DocumentVisibility;
  /** [] = not used by AI. */
  use_in: DocumentFeature[];
  /** "When to use", up to 1000 characters. */
  instructions: string | null;
  status: DocumentStatus;
  /** Reason, when status is "failed". */
  status_detail: string | null;
  uploaded_by: { user_id: string; name: string | null };
  /** The signed-in user uploaded it (only used to show "You"). */
  is_owner: boolean;
  /** The signed-in user may edit its details / replace its file. */
  can_edit: boolean;
  /** The signed-in user may delete it. */
  can_delete: boolean;
  /** User id of the last person who edited it; null if never edited. */
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Search, filters and order for a document list, applied by the server
 * (GET /accounts/{id}/documents and GET /documents/organization). Leave a
 * field out for "no filter".
 */
export interface DocumentListQuery {
  /** Name, file name, notes or uploader name contains this. */
  search?: string;
  /** Account list only: private / public account documents, or organization ones. */
  visibility?: 'private' | 'public' | 'organization';
  uploadedBy?: 'me' | 'others';
  useIn?: DocumentFeature;
  /** Default created_at. name ignores upper/lower case. */
  sort?: 'created_at' | 'name';
  /** Default desc. */
  order?: 'asc' | 'desc';
}

export type DocumentListRequest = PageRequest & DocumentListQuery;
export type DocumentsPage = PageResponse<Document>;

/** Rows per page in the Documents lists (the server's default is 25). */
export const DOCUMENTS_PAGE_SIZE = 25;
/** The server refuses a bigger page. */
export const DOCUMENTS_MAX_LIMIT = 100;
/** The server refuses a longer search. */
export const DOCUMENT_SEARCH_MAX = 200;

/** Query-string params for a list request; only the fields that are set. */
export function documentListParams(
  request: DocumentListRequest
): Record<string, string | number> {
  const params: Record<string, string | number> = {
    offset: Math.max(0, request.offset),
  };
  if (request.limit !== undefined) {
    params.limit = Math.min(Math.max(1, request.limit), DOCUMENTS_MAX_LIMIT);
  }
  const search = request.search?.trim().slice(0, DOCUMENT_SEARCH_MAX);
  if (search) params.search = search;
  if (request.visibility) params.visibility = request.visibility;
  if (request.uploadedBy) params.uploaded_by = request.uploadedBy;
  if (request.useIn) params.use_in = request.useIn;
  if (request.sort) params.sort = request.sort;
  if (request.order) params.order = request.order;
  return params;
}

/**
 * A list response as a page. The paged API answers { items, total, limit,
 * offset }; an older server still answers { documents } (everything, not
 * filtered), shown as one page so the tab keeps working until it's updated.
 */
export function toDocumentsPage(
  raw: unknown,
  request: DocumentListRequest
): DocumentsPage {
  const legacy = (raw as { documents?: unknown } | null)?.documents;
  if (Array.isArray(legacy)) {
    const items = legacy as Document[];
    return {
      items,
      total: items.length,
      limit: Math.max(items.length, 1),
      offset: 0,
    };
  }
  return toPageResponse<Document>(raw, request);
}

export const DOCUMENT_NAME_MAX = 120;
export const DOCUMENT_INSTRUCTIONS_MAX = 1000;
export const DOCUMENT_MAX_BYTES = 50 * 1024 * 1024;
export const DOCUMENT_EXTENSIONS = [
  'pdf',
  'docx',
  'xlsx',
  'pptx',
  'csv',
  'txt',
  'md',
  'png',
  'jpg',
  'jpeg',
] as const;

/**
 * GET /documents/upload-rules — the server's limits. The upload panel checks
 * files against these, so the UI and the server never disagree.
 */
export interface UploadRules {
  /** With the dot, e.g. ".pdf". Never includes ".zip" (zips are opened in the browser). */
  allowed_extensions: string[];
  max_file_bytes: number;
  /** Largest zip the browser will open. */
  zip_max_bytes: number;
  /** Most files ticked for one upload. */
  batch_max_files: number;
  /** Most bytes ticked for one upload. */
  batch_max_bytes: number;
  /** Most files attached to one chat message. */
  chat_attachment_max_files: number;
  name_max: number;
  instructions_max: number;
}

/** Used until /documents/upload-rules answers, or if it can't be reached. */
export const DEFAULT_UPLOAD_RULES: UploadRules = {
  allowed_extensions: DOCUMENT_EXTENSIONS.map((e) => `.${e}`),
  max_file_bytes: DOCUMENT_MAX_BYTES,
  zip_max_bytes: 50 * 1024 * 1024,
  batch_max_files: 15,
  batch_max_bytes: 500 * 1024 * 1024,
  chat_attachment_max_files: 5,
  name_max: DOCUMENT_NAME_MAX,
  instructions_max: DOCUMENT_INSTRUCTIONS_MAX,
};

export interface UploadDocumentInput {
  file: File;
  name: string;
  instructions: string;
  /** Account uploads only; organization documents are always public. */
  visibility?: DocumentVisibility;
  useIn: DocumentFeature[];
  /** 0–100 while the file is sent. */
  onProgress?: (percent: number) => void;
}

export interface UploadChatAttachmentInput {
  file: File;
  /** The chat's target account; only while the chat has no messages yet. */
  accountId?: string;
  /** 0–100 while the file is sent. */
  onProgress?: (percent: number) => void;
}

/** Only the fields that change; `use_in` replaces the whole list. */
export interface UpdateDocumentInput {
  name?: string;
  instructions?: string | null;
  visibility?: DocumentVisibility;
  use_in?: DocumentFeature[];
}

export interface DocumentsApi {
  /** One page of an account's Documents tab (its documents + organization ones). */
  listForAccount(
    accountId: string,
    request: DocumentListRequest
  ): Promise<DocumentsPage>;
  /** One page of organization documents (Settings → Documents). */
  listOrganization(request: DocumentListRequest): Promise<DocumentsPage>;
  uploadToAccount(
    accountId: string,
    input: UploadDocumentInput
  ): Promise<Document>;
  uploadOrganization(input: UploadDocumentInput): Promise<Document>;
  update(id: string, input: UpdateDocumentInput): Promise<Document>;
  remove(id: string): Promise<void>;
  download(id: string): Promise<Blob>;
  getUploadRules(): Promise<UploadRules>;
  listChatAttachments(chatId: string): Promise<Document[]>;
  uploadChatAttachment(
    chatId: string,
    input: UploadChatAttachmentInput
  ): Promise<Document>;
  removeChatAttachment(chatId: string, id: string): Promise<void>;
}

// ---- Helpers shared by the UI (and the local mock) -----------------------

export function fileExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? fileName.slice(dot + 1).toLowerCase() : '';
}

/** Default display name: the file name without its extension. */
export function defaultDocumentName(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return (dot > 0 ? fileName.slice(0, dot) : fileName).slice(
    0,
    DOCUMENT_NAME_MAX
  );
}

/** "1.8 MB", "640 KB", "512 B". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

export type DocumentFileIssue = 'type' | 'empty' | 'size';

/** Whether the rules allow this extension (given without the dot). */
export function isAllowedExtension(ext: string, rules: UploadRules): boolean {
  return rules.allowed_extensions.some(
    (allowed) => allowed.replace(/^\./, '').toLowerCase() === ext
  );
}

/** Which upload rule a file breaks, or null when it's OK. */
export function documentFileIssue(
  file: { name: string; size: number },
  rules: UploadRules = DEFAULT_UPLOAD_RULES
): DocumentFileIssue | null {
  if (!isAllowedExtension(fileExtension(file.name), rules)) return 'type';
  if (file.size === 0) return 'empty';
  if (file.size > rules.max_file_bytes) return 'size';
  return null;
}

/** Office formats the server no longer takes (415). */
const OLD_OFFICE_EXTENSIONS: ReadonlySet<string> = new Set([
  'doc',
  'xls',
  'ppt',
]);

/**
 * Same type/size rules as the backend, checked before uploading so the user
 * sees the message straight away (the gateway may reject oversized files
 * before research-api does). Returns a message, or null when the file is OK.
 */
export function validateDocumentFile(
  file: { name: string; size: number },
  rules: UploadRules = DEFAULT_UPLOAD_RULES
): string | null {
  switch (documentFileIssue(file, rules)) {
    case 'type':
      return OLD_OFFICE_EXTENSIONS.has(fileExtension(file.name))
        ? `“${file.name}” isn’t a supported type. Old .doc, .xls and .ppt files must be saved as .docx, .xlsx or .pptx first.`
        : `“${file.name}” isn’t a supported type. Use a PDF, Word, PowerPoint, Excel, CSV, text or image file.`;
    case 'empty':
      return `“${file.name}” is empty.`;
    case 'size':
      return `“${file.name}” is ${formatBytes(file.size)}. Files can be up to ${formatBytes(rules.max_file_bytes)}.`;
    default:
      return null;
  }
}

/** "You" for the owner, otherwise the uploader's name as "First Last". */
export function uploaderLabel(
  doc: Pick<Document, 'uploaded_by' | 'is_owner'>
): string {
  if (doc.is_owner) return 'You';
  return personName(doc.uploaded_by);
}

/**
 * "Last, First Middle (Suffix)" → "First Last", e.g.
 * "Abbas, Sinan Sulaiman (Partner)" → "Sinan Abbas". Falls back to user_id
 * when the token carried no name.
 */
export function personName(user: Document['uploaded_by']): string {
  const clean = user.name?.replace(/\s*\(.*\)\s*$/, '').trim();
  if (!clean) return user.user_id;
  const [last, first] = clean.split(',').map((s) => s.trim());
  return first ? `${first.split(/\s+/)[0]} ${last}` : clean;
}

// ---- Errors --------------------------------------------------------------

type ErrorBody = { error_desc?: unknown; detail?: unknown; message?: unknown };

function messageFromBody(body: ErrorBody | undefined): string | undefined {
  const pick = (v: unknown) =>
    typeof v === 'string' && v.trim() ? v.trim() : undefined;
  if (!body) return undefined;
  const direct =
    pick(body.error_desc) ?? pick(body.detail) ?? pick(body.message);
  if (direct) return direct;
  // FastAPI 422: { detail: [{ msg, loc }] }
  if (Array.isArray(body.detail)) {
    const msgs = body.detail
      .map((d) =>
        d && typeof d === 'object'
          ? pick((d as { msg?: unknown }).msg)
          : undefined
      )
      .filter(Boolean);
    if (msgs.length) return msgs.join('; ');
  }
  return undefined;
}

/** Shown when a security check in front of research-api refuses an upload. */
export const UPLOAD_BLOCKED_MESSAGE =
  'This file was blocked by the network’s security check. Try another file or contact support.';

/** 404 with error_code 4064: another user's chat, or an archived one. */
export const CHAT_NOT_FOUND_CODE = 4064;
export const CHAT_NOT_FOUND_MESSAGE = 'This chat is no longer available.';

/** Readable fallbacks when the backend gives no reason. */
export function documentErrorMessage(status: number): string {
  switch (status) {
    case 0:
      return 'Couldn’t reach the server. Try again.';
    case 401:
      return 'You don’t have permission to do this.';
    case 403:
      return 'Only the person who uploaded this document can change it.';
    case 404:
      return 'This document is no longer available.';
    case 413:
      return 'This file is larger than 50 MB.';
    case 415:
      return 'This file type isn’t supported.';
    case 502:
      return 'Upload failed, please try again.';
    default:
      return 'Something went wrong. Try again.';
  }
}

/** Blob.text() where available, else FileReader (jsdom). */
function readBlobText(blob: Blob): Promise<string> {
  if (typeof blob.text === 'function') return blob.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

interface CallOptions {
  /** A file upload: a 403 without a JSON body is a firewall block. */
  upload?: boolean;
  /** A chat endpoint: error_code 4064 means the chat is gone. */
  chat?: boolean;
}

async function toApiError(
  error: unknown,
  options: CallOptions = {}
): Promise<unknown> {
  if (!isAPIError(error)) return error;
  const status = error.response?.status ?? 0;
  let body = error.response?.data as ErrorBody | Blob | string | undefined;
  // A security check in front of the API (e.g. a firewall) answers some
  // uploads with an HTML page instead of the API's JSON error.
  if (
    options.upload &&
    status === 403 &&
    (body === undefined || body === null || typeof body === 'string')
  ) {
    return new ApiError(status, UPLOAD_BLOCKED_MESSAGE);
  }
  // Downloads use responseType 'blob', so their error bodies are Blobs too.
  if (typeof Blob !== 'undefined' && body instanceof Blob) {
    try {
      body = JSON.parse(await readBlobText(body)) as ErrorBody;
    } catch {
      body = undefined;
    }
  }
  const json =
    body && typeof body === 'object' && !(body instanceof Blob)
      ? body
      : undefined;
  const code = errorCodeOf(json);
  if (options.chat && code === CHAT_NOT_FOUND_CODE) {
    return new ApiError(status, CHAT_NOT_FOUND_MESSAGE, code);
  }
  return new ApiError(
    status,
    messageFromBody(json) ?? documentErrorMessage(status),
    code
  );
}

async function call<T>(
  run: () => Promise<{ data: T }>,
  options?: CallOptions
): Promise<T> {
  try {
    return (await run()).data;
  } catch (error) {
    throw await toApiError(error, options);
  }
}

// ---- research-api --------------------------------------------------------

function uploadForm(
  input: UploadDocumentInput,
  withVisibility: boolean
): FormData {
  const form = new FormData();
  form.append('file', input.file);
  form.append('name', input.name.trim());
  form.append('instructions', input.instructions.trim());
  if (withVisibility) form.append('visibility', input.visibility ?? 'private');
  input.useIn.forEach((feature) => form.append('use_in', feature));
  return form;
}

function upload(
  url: string,
  form: FormData,
  onProgress?: (p: number) => void,
  options: CallOptions = {}
) {
  // No Content-Type header: the browser adds the multipart boundary.
  return call(
    () =>
      axiosInstance.post<Document>(url, form, {
        onUploadProgress: (e) => {
          if (onProgress && e.total) {
            onProgress(Math.min(100, Math.round((e.loaded / e.total) * 100)));
          }
        },
      }),
    { ...options, upload: true }
  );
}

const docPath = (id: string) => `/documents/${encodeURIComponent(id)}`;
const accountPath = (id: string) =>
  `/accounts/${encodeURIComponent(id)}/documents`;
const chatPath = (chatId: string) =>
  `/chats/${encodeURIComponent(chatId)}/attachments`;

export const httpDocumentsApi: DocumentsApi = {
  /**
   * GET /accounts/{id}/documents?limit&offset[&search&visibility&uploaded_by
   * &use_in&sort&order] — one page of the account's documents the user may
   * see (own + everyone's Public; managers: all) and every organization
   * document: { items, total, limit, offset }.
   */
  listForAccount: async (accountId, request) =>
    toDocumentsPage(
      await call(() =>
        axiosInstance.get<unknown>(accountPath(accountId), {
          params: documentListParams(request),
        })
      ),
      request
    ),

  /** GET /documents/organization — the same, organization documents only. */
  listOrganization: async (request) =>
    toDocumentsPage(
      await call(() =>
        axiosInstance.get<unknown>('/documents/organization', {
          params: documentListParams(request),
        })
      ),
      request
    ),

  /** POST /accounts/{id}/documents (multipart) → 201 Document. */
  uploadToAccount: (accountId, input) =>
    upload(accountPath(accountId), uploadForm(input, true), input.onProgress),

  /** POST /documents/organization (multipart, admins) → 201 Document. */
  uploadOrganization: (input) =>
    upload(
      '/documents/organization',
      uploadForm(input, false),
      input.onProgress
    ),

  /** PATCH /documents/{id} → 200 Document. */
  update: (id, input) =>
    call(() => axiosInstance.patch<Document>(docPath(id), input)),

  /** DELETE /documents/{id} → 204. */
  remove: async (id) => {
    await call(() => axiosInstance.delete(docPath(id)));
  },

  /** GET /documents/{id}/content as a Blob (needs the token, so no <a href>). */
  download: (id) =>
    call(() =>
      axiosInstance.get<Blob>(`${docPath(id)}/content`, {
        responseType: 'blob',
      })
    ),

  /** GET /documents/upload-rules — limits for the upload panel. */
  getUploadRules: () =>
    call(() => axiosInstance.get<UploadRules>('/documents/upload-rules')),

  /** GET /chats/{chat_id}/attachments — the chat's files, oldest first. */
  listChatAttachments: async (chatId) =>
    (
      await call(
        () => axiosInstance.get<{ attachments?: Document[] }>(chatPath(chatId)),
        { chat: true }
      )
    ).attachments ?? [],

  /**
   * POST /chats/{chat_id}/attachments (multipart: file, plus account_id while
   * the chat has no messages yet) → 201 Document with scope "chat".
   */
  uploadChatAttachment: (chatId, input) => {
    const form = new FormData();
    form.append('file', input.file);
    if (input.accountId) form.append('account_id', input.accountId);
    return upload(chatPath(chatId), form, input.onProgress, { chat: true });
  },

  /** DELETE /chats/{chat_id}/attachments/{id} → 204. */
  removeChatAttachment: async (chatId, id) => {
    await call(
      () =>
        axiosInstance.delete(`${chatPath(chatId)}/${encodeURIComponent(id)}`),
      { chat: true }
    );
  },
};

// ---- Local-dev mock ------------------------------------------------------

// `USE_MOCK_DOCUMENTS` is set only in the local config. The mock is loaded on
// demand, so deployed builds never fetch it.
type MockModule = typeof import('./mock/documentsMock');
let mockModule: Promise<MockModule> | null = null;
const loadMock = () => (mockModule ??= import('./mock/documentsMock'));

function viaMock<K extends keyof DocumentsApi>(key: K): DocumentsApi[K] {
  return ((...args: unknown[]) =>
    loadMock().then((m) =>
      (m.mockDocumentsApi[key] as (...a: unknown[]) => unknown)(...args)
    )) as DocumentsApi[K];
}

export const documentsApi: DocumentsApi = appConfigs.USE_MOCK_DOCUMENTS
  ? {
      listForAccount: viaMock('listForAccount'),
      listOrganization: viaMock('listOrganization'),
      uploadToAccount: viaMock('uploadToAccount'),
      uploadOrganization: viaMock('uploadOrganization'),
      update: viaMock('update'),
      remove: viaMock('remove'),
      download: viaMock('download'),
      getUploadRules: viaMock('getUploadRules'),
      listChatAttachments: viaMock('listChatAttachments'),
      uploadChatAttachment: viaMock('uploadChatAttachment'),
      removeChatAttachment: viaMock('removeChatAttachment'),
    }
  : httpDocumentsApi;

/** Downloads a document and saves it under its original file name. */
export async function saveDocument(doc: Pick<Document, 'id' | 'file_name'>) {
  saveBlob(await documentsApi.download(doc.id), doc.file_name);
}

function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Types a browser can show in a tab, with the type to show them as. Text-like
 * files open as plain text. Anything else (Word, Excel, PowerPoint) can only
 * be downloaded. HTML and SVG are never opened: the tab would run with the
 * app's origin.
 */
const OPEN_AS: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  txt: 'text/plain;charset=utf-8',
  md: 'text/plain;charset=utf-8',
  csv: 'text/plain;charset=utf-8',
};

/** Whether "Open" can show this file in a browser tab. */
export function canOpenDocument(doc: Pick<Document, 'file_name'>): boolean {
  return fileExtension(doc.file_name) in OPEN_AS;
}

/**
 * Opens a document in a new tab (PDF, images, text). The file comes through
 * the API with the user's token, like a download. The tab is opened before
 * the request so popup blockers allow it; if it's blocked anyway, or the type
 * can't be shown, the file is downloaded instead.
 */
export async function openDocument(doc: Pick<Document, 'id' | 'file_name'>) {
  const type = OPEN_AS[fileExtension(doc.file_name)];
  if (!type) return saveDocument(doc);
  const tab = window.open('', '_blank');
  try {
    const blob = await documentsApi.download(doc.id);
    if (!tab) {
      saveBlob(blob, doc.file_name);
      return;
    }
    tab.opener = null;
    const url = URL.createObjectURL(new Blob([blob], { type }));
    tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    tab?.close();
    throw error;
  }
}

/** Extension for a downloaded file's type, so a saved citation keeps one. */
const EXTENSION_FOR_TYPE: Record<string, string> = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation':
    'pptx',
  'text/csv': 'csv',
  'text/plain': 'txt',
  'text/markdown': 'md',
  'image/png': 'png',
  'image/jpeg': 'jpg',
};

/** "FY27 Plan" + "application/pdf" → "FY27 Plan.pdf" (kept if it has one). */
export function citedFileName(title: string, mimeType: string): string {
  const ext = EXTENSION_FOR_TYPE[mimeType.split(';')[0].trim().toLowerCase()];
  return ext && fileExtension(title) !== ext ? `${title}.${ext}` : title;
}

/**
 * Downloads a document cited in a chat answer, known only by id and display
 * title (citations carry no file name). Every type, PDF included, is saved
 * as "<title>.<ext>"; nothing opens in a new tab.
 */
export async function downloadCitedDocument(id: string, title: string) {
  const blob = await documentsApi.download(id);
  saveBlob(blob, citedFileName(title, blob.type));
}
