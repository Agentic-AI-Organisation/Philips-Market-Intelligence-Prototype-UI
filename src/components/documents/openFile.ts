import { chatAttachmentsApi, documentsApi } from '~/api/documents';
import { toast } from '~/components/admin/toast';

/**
 * Downloads a stored file. Every type downloads (no in-browser viewing for
 * now). The file is fetched through the API (with the user's token in the
 * real app) and handed to the browser as a blob, so storage URLs are never
 * exposed.
 */
async function downloadBlob(fetchBlob: () => Promise<Blob>, fileName: string) {
  try {
    const blob = await fetchBlob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    toast.error("Couldn't download the file", {
      description: error instanceof Error ? error.message : undefined,
    });
  }
}

export function downloadDocument(doc: { id: string; file_name: string }) {
  return downloadBlob(() => documentsApi.content(doc.id), doc.file_name);
}

export function downloadAttachment(att: { attachment_id: string; file_name: string }) {
  return downloadBlob(() => chatAttachmentsApi.content(att.attachment_id), att.file_name);
}

/** Downloads a document or attachment cited as a chat source. */
export function downloadSource(source: {
  document_id?: string;
  attachment_id?: string;
  file_name?: string;
  title: string;
}) {
  const fileName = source.file_name ?? source.title;
  if (source.attachment_id) {
    const id = source.attachment_id;
    return downloadBlob(() => chatAttachmentsApi.content(id), fileName);
  }
  if (source.document_id) {
    const id = source.document_id;
    return downloadBlob(() => documentsApi.content(id), fileName);
  }
}
