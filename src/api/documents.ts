import { axiosInstance, chatAxiosInstance } from '~/utils/apiClient';

// ---------------------------------------------------------------------------
// Types — the proposed research-api contract for documents
// ---------------------------------------------------------------------------

/** Where a document lives: one account, or the whole organization. */
export type DocumentScope = 'account' | 'organization';
/** Account documents only: private = uploader only, public = everyone on the account. */
export type DocumentVisibility = 'private' | 'public';
/** Features allowed to use the document. */
export type DocumentFeature = 'chat' | 'smart_columns';
export type DocumentStatus = 'processing' | 'ready' | 'failed';

export interface DocumentUser {
  user_id: string;
  name: string;
}

export interface AccountDocument {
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
  status: DocumentStatus;
  /** Why processing failed, when status is "failed". */
  status_detail: string | null;
  uploaded_by: DocumentUser;
  /** True when the signed-in user uploaded it (may edit/delete). */
  is_owner: boolean;
  /** Organization documents: whether the signed-in user has it turned on. */
  enabled_for_me: boolean;
  /**
   * Smart columns are enabled but have not refreshed since the document
   * (or the change) arrived, so they don't use it yet.
   */
  smart_columns_pending: boolean;
  created_at: string;
  updated_at: string;
}

export interface DocumentUploadInput {
  file: File;
  name: string;
  instructions: string;
  visibility: DocumentVisibility;
  use_in: DocumentFeature[];
}

export interface DocumentUpdateInput {
  name?: string;
  instructions?: string | null;
  visibility?: DocumentVisibility;
  use_in?: DocumentFeature[];
}

/** A file attached in a chat — used by that chat only. */
export interface ChatAttachment {
  attachment_id: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
}

function uploadForm(input: DocumentUploadInput): FormData {
  const form = new FormData();
  form.append('file', input.file);
  form.append('name', input.name);
  form.append('instructions', input.instructions);
  form.append('visibility', input.visibility);
  input.use_in.forEach((feature) => form.append('use_in', feature));
  return form;
}

// ---------------------------------------------------------------------------
// research-api
// ---------------------------------------------------------------------------

export const documentsApi = {
  listForAccount: (accountId: string) =>
    axiosInstance
      .get<AccountDocument[]>(`/accounts/${encodeURIComponent(accountId)}/documents`)
      .then((r) => r.data),

  listOrganization: () =>
    axiosInstance.get<AccountDocument[]>('/documents/organization').then((r) => r.data),

  uploadToAccount: (accountId: string, input: DocumentUploadInput) =>
    axiosInstance
      .post<AccountDocument>(
        `/accounts/${encodeURIComponent(accountId)}/documents`,
        uploadForm(input)
      )
      .then((r) => r.data),

  /** Admin only. */
  uploadToOrganization: (input: DocumentUploadInput) =>
    axiosInstance
      .post<AccountDocument>('/documents/organization', uploadForm(input))
      .then((r) => r.data),

  update: (id: string, patch: DocumentUpdateInput) =>
    axiosInstance.patch<AccountDocument>(`/documents/${id}`, patch).then((r) => r.data),

  remove: (id: string) => axiosInstance.delete(`/documents/${id}`).then(() => undefined),

  /** Organization documents: turn one on/off for the signed-in user. */
  setEnabledForMe: (id: string, enabled: boolean) =>
    axiosInstance
      .put<AccountDocument>(`/documents/${id}/preference`, { enabled })
      .then((r) => r.data),

  content: (id: string) =>
    axiosInstance
      .get<Blob>(`/documents/${id}/content`, { responseType: 'blob' })
      .then((r) => r.data),
};

// ---------------------------------------------------------------------------
// chatquery-api — chat attachments
// ---------------------------------------------------------------------------

export const chatAttachmentsApi = {
  upload: (file: File, accountId: string) => {
    const form = new FormData();
    form.append('file', file);
    form.append('account_id', accountId);
    return chatAxiosInstance
      .post<ChatAttachment>('/chat-attachments', form)
      .then((r) => r.data);
  },

  content: (attachmentId: string) =>
    chatAxiosInstance
      .get<Blob>(`/chat-attachments/${attachmentId}/content`, { responseType: 'blob' })
      .then((r) => r.data),
};
