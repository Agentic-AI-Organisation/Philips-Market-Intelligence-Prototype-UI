import {
  defaultDocumentName,
  documentFileIssue,
  fileExtension,
  formatBytes,
  type DocumentFileIssue,
  type UploadRules,
} from '~/api/documents';
import { ZipError, readZip, type ZipEntry } from '~/utils/zip';

import { EXTENSION_MIME } from './fileKinds';

/** One row in the upload list: a picked file, or a file inside a zip. */
export interface BatchFile {
  id: string;
  /** File name without folders. */
  fileName: string;
  /** Path inside the zip, e.g. "Legal/Pricing Q3.pdf"; null for loose files. */
  path: string | null;
  /** The zip it came from; null for loose files. */
  source: string | null;
  size: number;
  /** Why it can't be ticked (short reason), or null. */
  problem: string | null;
  /** Display name, editable. */
  name: string;
  selected: boolean;
  /**
   * uploading → done, or failed (retryable). "unreadable": couldn't be
   * extracted from the zip — not offered for retry, it would fail the same way.
   */
  status: 'idle' | 'uploading' | 'done' | 'failed' | 'unreadable';
  /** Upload or extraction error, shown in red. */
  error: string | null;
  /** The file to send (zip entries are extracted only now). */
  load: () => Promise<File>;
}

/** A zip with more entries than this isn't opened. */
export const ZIP_MAX_ENTRIES = 1000;

export const UNREADABLE_TEXT =
  'Couldn’t be extracted. The file in the zip is damaged.';

let nextId = 0;
const newId = () => `batch-${++nextId}`;

export const isZipName = (name: string) => fileExtension(name) === 'zip';

/** Mac/Windows clutter and hidden files: never listed. */
function isClutter(path: string): boolean {
  if (path.startsWith('__MACOSX/') || path.includes('/__MACOSX/')) return true;
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase();
  return (
    name === '' ||
    name.startsWith('.') ||
    name === 'thumbs.db' ||
    name === 'desktop.ini'
  );
}

function issueText(issue: DocumentFileIssue, rules: UploadRules): string {
  switch (issue) {
    case 'type':
      return 'Unsupported type';
    case 'empty':
      return 'Empty file';
    case 'size':
      return `Over ${formatBytes(rules.max_file_bytes)}`;
  }
}

function makeRow(
  fields: Pick<
    BatchFile,
    'fileName' | 'path' | 'source' | 'size' | 'problem' | 'load'
  >
): BatchFile {
  return {
    ...fields,
    id: newId(),
    name: defaultDocumentName(fields.fileName),
    selected: false,
    status: 'idle',
    error: null,
  };
}

function fromLooseFile(file: File, rules: UploadRules): BatchFile {
  const issue = documentFileIssue(file, rules);
  return makeRow({
    fileName: file.name,
    path: null,
    source: null,
    size: file.size,
    problem: isZipName(file.name)
      ? null
      : issue
        ? issueText(issue, rules)
        : null,
    load: async () => file,
  });
}

function fromZipEntry(
  zipName: string,
  entry: ZipEntry,
  rules: UploadRules
): BatchFile {
  let problem: string | null = null;
  if (isZipName(entry.name)) problem = 'Zip inside a zip';
  else if (entry.encrypted) problem = 'Password-protected';
  else if (entry.unsupportedMethod) problem = 'Can’t be read';
  else {
    const issue = documentFileIssue(entry, rules);
    if (issue) problem = issueText(issue, rules);
  }
  const type =
    (EXTENSION_MIME as Record<string, string>)[fileExtension(entry.name)] ?? '';
  return makeRow({
    fileName: entry.name,
    path: entry.path,
    source: zipName,
    size: entry.size,
    problem,
    load: async () => new File([await entry.read()], entry.name, { type }),
  });
}

/** Message for a zip that can't be listed at all. */
function zipErrorText(zip: File, error: unknown): string {
  if (error instanceof ZipError) {
    if (error.code === 'too-many-entries') {
      return `“${zip.name}” has more than ${ZIP_MAX_ENTRIES.toLocaleString('en-US')} entries.`;
    }
    if (error.code === 'zip64') {
      return `“${zip.name}” is too large a zip format (ZIP64) to open here.`;
    }
  }
  return `“${zip.name}” is damaged or isn’t a zip file.`;
}

async function fromZip(zip: File, rules: UploadRules): Promise<BatchFile[]> {
  if (zip.size > rules.zip_max_bytes) {
    throw new Error(
      `“${zip.name}” is ${formatBytes(zip.size)}. Zips can be up to ${formatBytes(rules.zip_max_bytes)}.`
    );
  }
  let entries: ZipEntry[];
  try {
    entries = await readZip(zip, { maxEntries: ZIP_MAX_ENTRIES });
  } catch (error) {
    throw new Error(zipErrorText(zip, error));
  }
  const rows = entries
    .filter((e) => !isClutter(e.path))
    .map((e) => fromZipEntry(zip.name, e, rules));
  if (rows.length === 0) throw new Error(`“${zip.name}” is empty.`);
  return rows;
}

/**
 * Turns picked files into rows (none ticked yet); zips are opened and their
 * files listed. A zip that can't be listed becomes a message in `errors`.
 */
export async function filesToBatch(
  files: File[],
  rules: UploadRules
): Promise<{ rows: BatchFile[]; errors: string[] }> {
  const rows: BatchFile[] = [];
  const errors: string[] = [];
  for (const file of files) {
    if (!isZipName(file.name)) {
      rows.push(fromLooseFile(file, rules));
      continue;
    }
    try {
      rows.push(...(await fromZip(file, rules)));
    } catch (error) {
      errors.push(
        error instanceof Error ? error.message : zipErrorText(file, error)
      );
    }
  }
  return { rows, errors };
}

/** Adds new rows after the existing ones, skipping files already listed. */
export function mergeBatch(
  existing: BatchFile[],
  added: BatchFile[]
): BatchFile[] {
  const key = (f: BatchFile) =>
    `${f.source ?? ''}|${f.path ?? f.fileName}|${f.size}`;
  const seen = new Set(existing.map(key));
  const fresh = added.filter((f) => {
    if (seen.has(key(f))) return false;
    seen.add(key(f));
    return true;
  });
  return [...existing, ...fresh];
}

// ---- Selection -----------------------------------------------------------

/** Could be ticked at all (ignoring the batch limits). */
export const isTickable = (f: BatchFile) =>
  f.problem === null && f.status !== 'done' && f.status !== 'unreadable';

/** Will be sent by the next Upload / Retry. */
export const willUpload = (f: BatchFile) => f.selected && isTickable(f);

export function selectionTotals(files: BatchFile[]) {
  const picked = files.filter(willUpload);
  return {
    count: picked.length,
    bytes: picked.reduce((sum, f) => sum + f.size, 0),
  };
}

/** Whether ticking this (unticked) row keeps the batch within the limits. */
export function fitsLimits(
  file: BatchFile,
  files: BatchFile[],
  rules: UploadRules
): boolean {
  const { count, bytes } = selectionTotals(files);
  return (
    count + 1 <= rules.batch_max_files &&
    bytes + file.size <= rules.batch_max_bytes
  );
}

/**
 * Ticks unticked rows that pass `include`, in list order, while the batch
 * stays within `batch_max_files` and `batch_max_bytes`. Used for the default
 * ticks and for "Select all".
 */
export function tickWithinLimits(
  files: BatchFile[],
  rules: UploadRules,
  include: (f: BatchFile) => boolean = () => true
): BatchFile[] {
  let { count, bytes } = selectionTotals(files);
  return files.map((f) => {
    if (f.selected || !isTickable(f) || !include(f)) return f;
    if (
      count + 1 > rules.batch_max_files ||
      bytes + f.size > rules.batch_max_bytes
    ) {
      return f;
    }
    count += 1;
    bytes += f.size;
    return { ...f, selected: true };
  });
}

/** "Clear selection": unticks everything not yet uploaded. */
export function clearSelection(files: BatchFile[]): BatchFile[] {
  return files.map((f) =>
    f.status === 'done' || !f.selected ? f : { ...f, selected: false }
  );
}
