import { axiosInstance, isAPIError } from '~/utils/apiClient';
import { appConfigs } from '~/utils/appConfig';

import { ApiError, errorCodeOf } from './client';

// Documents on research-api (see "Documents API (UI integration guide)").
// Account documents: the signed-in user's own plus everyone's Public ones.
// Organization documents: uploaded by administrators, visible to everyone,
// with a per-user on/off switch for chats. The backend enforces every
// permission; the UI only hides actions the user can't take.

export type DocumentScope = 'account' | 'organization';
export type DocumentVisibility = 'private' | 'public';
export type DocumentFeature = 'chat' | 'smart_columns';
export type DocumentStatus = 'uploaded' | 'processing' | 'ready' | 'failed';

export interface Document {
  id: string;
  scope: DocumentScope;
  /** null for organization documents. */
  account_id: string | null;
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
  /** The signed-in user uploaded it. */
  is_owner: boolean;
  /** Organization documents: this user's "Use in my chats" switch. */
  enabled_for_me: boolean;
  created_at: string;
  updated_at: string;
}

export interface DocumentList {
  documents: Document[];
}

export const DOCUMENT_NAME_MAX = 120;
export const DOCUMENT_INSTRUCTIONS_MAX = 1000;
export const DOCUMENT_MAX_BYTES = 50 * 1024 * 1024;
export const DOCUMENT_EXTENSIONS = [
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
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

/** Only the fields that change; `use_in` replaces the whole list. */
export interface UpdateDocumentInput {
  name?: string;
  instructions?: string | null;
  visibility?: DocumentVisibility;
  use_in?: DocumentFeature[];
}

export interface DocumentsApi {
  listForAccount(accountId: string): Promise<Document[]>;
  listOrganization(): Promise<Document[]>;
  uploadToAccount(
    accountId: string,
    input: UploadDocumentInput
  ): Promise<Document>;
  uploadOrganization(input: UploadDocumentInput): Promise<Document>;
  update(id: string, input: UpdateDocumentInput): Promise<Document>;
  remove(id: string): Promise<void>;
  setEnabledForMe(id: string, enabled: boolean): Promise<Document>;
  download(id: string): Promise<Blob>;
  getUploadRules(): Promise<UploadRules>;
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
      return `“${file.name}” isn’t a supported type. Use a PDF, Word, PowerPoint, Excel, CSV, text or image file.`;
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

/**
 * Whether to offer Edit details / Delete: only to the person who uploaded
 * the document, on the account page and in Settings alike. Organization
 * documents also need the uploader to still be an administrator. `isAdmin`
 * null = role not resolved yet → hide. The backend allows any administrator
 * to change organization documents; the UI is stricter.
 */
export function canManageDocument(
  doc: Pick<Document, 'scope' | 'is_owner'>,
  isAdmin: boolean | null
): boolean {
  if (!doc.is_owner) return false;
  return doc.scope !== 'organization' || isAdmin === true;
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

async function toApiError(error: unknown): Promise<unknown> {
  if (!isAPIError(error)) return error;
  const status = error.response?.status ?? 0;
  let body = error.response?.data as ErrorBody | Blob | undefined;
  // Downloads use responseType 'blob', so their error bodies are Blobs too.
  if (typeof Blob !== 'undefined' && body instanceof Blob) {
    try {
      body = JSON.parse(await readBlobText(body)) as ErrorBody;
    } catch {
      body = undefined;
    }
  }
  return new ApiError(
    status,
    messageFromBody(body as ErrorBody | undefined) ??
      documentErrorMessage(status),
    errorCodeOf(body)
  );
}

async function call<T>(run: () => Promise<{ data: T }>): Promise<T> {
  try {
    return (await run()).data;
  } catch (error) {
    throw await toApiError(error);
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

function upload(url: string, form: FormData, onProgress?: (p: number) => void) {
  // No Content-Type header: the browser adds the multipart boundary.
  return call(() =>
    axiosInstance.post<Document>(url, form, {
      onUploadProgress: (e) => {
        if (onProgress && e.total) {
          onProgress(Math.min(100, Math.round((e.loaded / e.total) * 100)));
        }
      },
    })
  );
}

const docPath = (id: string) => `/documents/${encodeURIComponent(id)}`;
const accountPath = (id: string) =>
  `/accounts/${encodeURIComponent(id)}/documents`;

export const httpDocumentsApi: DocumentsApi = {
  /** GET /accounts/{id}/documents — own + everyone's Public, newest first. */
  listForAccount: async (accountId) =>
    (await call(() => axiosInstance.get<DocumentList>(accountPath(accountId))))
      .documents ?? [],

  /** GET /documents/organization — with this user's enabled_for_me. */
  listOrganization: async () =>
    (
      await call(() =>
        axiosInstance.get<DocumentList>('/documents/organization')
      )
    ).documents ?? [],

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

  /** PUT /documents/{id}/preference — organization documents, this user. */
  setEnabledForMe: (id, enabled) =>
    call(() =>
      axiosInstance.put<Document>(`${docPath(id)}/preference`, { enabled })
    ),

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
      setEnabledForMe: viaMock('setEnabledForMe'),
      download: viaMock('download'),
      getUploadRules: viaMock('getUploadRules'),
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
