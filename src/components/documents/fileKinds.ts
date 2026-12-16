import {
  DOCUMENT_EXTENSIONS,
  fileExtension,
  type UploadRules,
} from '~/api/documents';

/** Display helpers for document files: kind, labels and dates. */

export type FileKind =
  'pdf' | 'word' | 'excel' | 'powerpoint' | 'text' | 'image' | 'other';

const EXTENSION_KIND: Record<(typeof DOCUMENT_EXTENSIONS)[number], FileKind> = {
  pdf: 'pdf',
  doc: 'word',
  docx: 'word',
  xls: 'excel',
  xlsx: 'excel',
  csv: 'excel',
  ppt: 'powerpoint',
  pptx: 'powerpoint',
  txt: 'text',
  md: 'text',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
};

/** Content types for files taken out of a zip (they carry none). */
export const EXTENSION_MIME: Record<
  (typeof DOCUMENT_EXTENSIONS)[number],
  string
> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain',
  md: 'text/markdown',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
};

/**
 * For <input type="file" accept>: the server's allowed types plus .zip (zips
 * are opened in the browser, so the server never receives one).
 */
export function acceptAttribute(rules: UploadRules): string {
  return [...rules.allowed_extensions, '.zip'].join(',');
}

export const SUPPORTED_TYPES_LABEL =
  'PDF, Word, PowerPoint, Excel, CSV, text or image';

export const KIND_LABEL: Record<FileKind, string> = {
  pdf: 'PDF',
  word: 'Word',
  excel: 'Excel',
  powerpoint: 'PowerPoint',
  text: 'Text',
  image: 'Image',
  other: 'File',
};

export function fileKind(fileName: string): FileKind {
  return (
    (EXTENSION_KIND as Record<string, FileKind>)[fileExtension(fileName)] ??
    'other'
  );
}

/** "Today, 10:15", "Yesterday", "Nov 18" (year only when not this year). */
export function formatDocumentDate(iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  if (date.getTime() >= startOfToday) {
    return `Today, ${date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
  }
  if (date.getTime() >= startOfToday - 86_400_000) return 'Yesterday';
  return date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
}
