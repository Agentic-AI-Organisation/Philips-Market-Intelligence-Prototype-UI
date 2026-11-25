/** Supported upload types, limits and display helpers for documents. */

export type FileKind = 'pdf' | 'word' | 'excel' | 'powerpoint' | 'text' | 'image' | 'other';

const EXTENSION_KIND: Record<string, FileKind> = {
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

export const ACCEPT_ATTRIBUTE = Object.keys(EXTENSION_KIND)
  .map((ext) => `.${ext}`)
  .join(',');

export const SUPPORTED_TYPES_LABEL = 'PDF, Word, PowerPoint, Excel, CSV, text or image';
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_FILE_LABEL = '50 MB';

export const KIND_LABEL: Record<FileKind, string> = {
  pdf: 'PDF',
  word: 'Word',
  excel: 'Excel',
  powerpoint: 'PowerPoint',
  text: 'Text',
  image: 'Image',
  other: 'File',
};

export function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot >= 0 ? fileName.slice(dot + 1).toLowerCase() : '';
}

export function fileKind(fileName: string): FileKind {
  return EXTENSION_KIND[extensionOf(fileName)] ?? 'other';
}

export function stripExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? fileName.slice(0, dot) : fileName;
}

/** PDFs, text and images open in a browser tab; Office files download. */
export function opensInBrowser(fileName: string): boolean {
  const kind = fileKind(fileName);
  return kind === 'pdf' || kind === 'image' || (kind === 'text' && extensionOf(fileName) === 'txt');
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  const mb = bytes / (1024 * 1024);
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

/** Problem with a picked file, or null when it can be uploaded. */
export function fileProblem(file: File): string | null {
  if (fileKind(file.name) === 'other') {
    return `“${file.name}” isn't a supported type. Use a ${SUPPORTED_TYPES_LABEL} file.`;
  }
  if (file.size > MAX_FILE_BYTES) {
    return `“${file.name}” is ${formatBytes(file.size)}. Files can be up to ${MAX_FILE_LABEL}.`;
  }
  return null;
}

export function formatDate(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = 86_400_000;
  if (date.getTime() >= startOfToday) {
    return `Today, ${date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
  }
  if (date.getTime() >= startOfToday - day) return 'Yesterday';
  return date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
}

/** "Abbas, Sinan Sulaiman (Partner)" → "Sinan Abbas". */
export function displayName(name: string): string {
  const clean = name.replace(/\s*\(.*\)\s*$/, '').trim();
  const [last, first] = clean.split(',').map((s) => s.trim());
  if (!first) return clean;
  return `${first.split(/\s+/)[0]} ${last}`;
}
