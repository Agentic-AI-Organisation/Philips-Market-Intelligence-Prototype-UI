import { chatAttachmentsApi, documentsApi } from '~/api/documents';
import { toast } from '~/components/admin/toast';

import { opensInBrowser } from './fileKinds';

/**
 * Opens a stored file: PDFs, images and text open in a new browser tab;
 * Office files download. The file is fetched through the API (with the
 * user's token in the real app) and handed to the browser as a blob URL, so
 * storage URLs are never exposed.
 */
async function openBlob(fetchBlob: () => Promise<Blob>, fileName: string, contentType: string) {
  const inTab = opensInBrowser(fileName);
  // Open the tab synchronously, inside the click, so pop-up blockers allow it.
  const tab = inTab ? window.open('', '_blank') : null;
  try {
    const blob = await fetchBlob();
    const typed = blob.type ? blob : new Blob([blob], { type: contentType });
    const url = URL.createObjectURL(typed);
    if (tab) {
      tab.location.href = url;
    } else {
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
    }
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    tab?.close();
    toast.error("Couldn't open the file", {
      description: error instanceof Error ? error.message : undefined,
    });
  }
}

export function openDocument(doc: { id: string; file_name: string; content_type: string }) {
  return openBlob(() => documentsApi.content(doc.id), doc.file_name, doc.content_type);
}

export function openAttachment(att: { attachment_id: string; file_name: string; content_type: string }) {
  return openBlob(() => chatAttachmentsApi.content(att.attachment_id), att.file_name, att.content_type);
}

/** Opens a document or attachment cited as a chat source. */
export function openSource(source: {
  document_id?: string;
  attachment_id?: string;
  file_name?: string;
  title: string;
}) {
  const fileName = source.file_name ?? source.title;
  if (source.attachment_id) {
    const id = source.attachment_id;
    return openBlob(() => chatAttachmentsApi.content(id), fileName, '');
  }
  if (source.document_id) {
    const id = source.document_id;
    return openBlob(() => documentsApi.content(id), fileName, '');
  }
}
