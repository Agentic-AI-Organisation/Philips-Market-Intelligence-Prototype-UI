/**
 * Turns the files a user picked (several files, zips, or both) into the list
 * the upload panel shows: one row per file, with a reason when it can't be
 * uploaded. Files inside a zip are only extracted when they are uploaded.
 */

import {
  MAX_BATCH_BYTES,
  MAX_BATCH_FILES,
  MAX_FILE_BYTES,
  MAX_FILE_LABEL,
  MAX_ZIP_BYTES,
  extensionOf,
  fileKind,
  formatBytes,
  mimeType,
} from './fileKinds';
import { ZipError, extractEntry, isReadableMethod, listZip, type ZipEntry } from './zipReader';

/** A zip with more entries than this is not listed at all. */
const MAX_ZIP_ENTRIES = 1000;

export interface Candidate {
  id: string;
  /** File name without folders, e.g. "Pricing Q3.pdf". */
  fileName: string;
  /** Where it came from, for display: "contracts.zip › Legal/Pricing Q3.pdf". */
  source: string | null;
  size: number;
  /** Why it can't be uploaded; null when it can. */
  problem: string | null;
  /** The file to upload (extracts it first when it comes from a zip). */
  load: () => Promise<File>;
}

export interface PickResult {
  candidates: Candidate[];
  /** Whole zips that couldn't be used, as messages. */
  errors: string[];
}

let nextId = 0;
const newId = () => `pick-${++nextId}`;

export function isZip(file: File): boolean {
  return extensionOf(file.name) === 'zip';
}

/** Operating-system clutter that is skipped without a mention. */
function isClutter(path: string): boolean {
  const parts = path.split('/');
  const base = parts[parts.length - 1];
  return (
    parts.some((part) => part === '__MACOSX') ||
    base.startsWith('.') ||
    base === 'Thumbs.db' ||
    base === 'desktop.ini'
  );
}

function baseName(path: string): string {
  const parts = path.split('/');
  return parts[parts.length - 1];
}

function sizeProblem(size: number): string | null {
  if (size === 0) return 'Empty file';
  if (size > MAX_FILE_BYTES) return `Over ${MAX_FILE_LABEL}`;
  return null;
}

function entryProblem(entry: ZipEntry): string | null {
  const name = baseName(entry.path);
  if (entry.encrypted) return 'Password-protected';
  if (extensionOf(name) === 'zip') return 'Zip inside a zip';
  if (fileKind(name) === 'other') return 'Unsupported type';
  if (!isReadableMethod(entry.method)) return "Can't be read";
  return sizeProblem(entry.size);
}

function fromZipEntry(zip: File, entry: ZipEntry): Candidate {
  const fileName = baseName(entry.path);
  return {
    id: newId(),
    fileName,
    source: `${zip.name} › ${entry.path}`,
    size: entry.size,
    problem: entryProblem(entry),
    load: async () => {
      try {
        const bytes = await extractEntry(zip, entry, MAX_FILE_BYTES);
        return new File([bytes as BlobPart], fileName, { type: mimeType(fileName) });
      } catch (error) {
        const reason = error instanceof ZipError ? error.message : 'Unknown error';
        throw new Error(`Couldn't take the file out of the zip (${reason.toLowerCase()}).`);
      }
    },
  };
}

async function expandZip(zip: File, result: PickResult): Promise<void> {
  if (zip.size > MAX_ZIP_BYTES) {
    result.errors.push(
      `“${zip.name}” is ${formatBytes(zip.size)}. Zip files can be up to ${formatBytes(MAX_ZIP_BYTES)}.`
    );
    return;
  }
  let entries: ZipEntry[];
  try {
    entries = await listZip(zip);
  } catch {
    result.errors.push(`“${zip.name}” couldn't be opened. It may be damaged.`);
    return;
  }
  const files = entries.filter((e) => !e.isDirectory && !isClutter(e.path));
  if (files.length > MAX_ZIP_ENTRIES) {
    result.errors.push(`“${zip.name}” has ${files.length} files. A zip can have up to ${MAX_ZIP_ENTRIES}.`);
    return;
  }
  if (files.length === 0) {
    result.errors.push(`“${zip.name}” has no files in it.`);
    return;
  }
  result.candidates.push(...files.map((entry) => fromZipEntry(zip, entry)));
}

export async function expandPicked(picked: File[]): Promise<PickResult> {
  const result: PickResult = { candidates: [], errors: [] };
  for (const file of picked) {
    if (isZip(file)) {
      await expandZip(file, result);
    } else {
      result.candidates.push({
        id: newId(),
        fileName: file.name,
        source: null,
        size: file.size,
        problem: fileKind(file.name) === 'other' ? 'Unsupported type' : sizeProblem(file.size),
        load: async () => file,
      });
    }
  }
  return result;
}

/** Which rows start ticked: usable ones, in order, while the batch limits allow. */
export function defaultSelection(candidates: Candidate[], alreadySelected: Candidate[] = []): Set<string> {
  const selected = new Set<string>();
  let count = alreadySelected.length;
  let bytes = alreadySelected.reduce((sum, c) => sum + c.size, 0);
  for (const candidate of candidates) {
    if (candidate.problem) continue;
    if (count + 1 > MAX_BATCH_FILES || bytes + candidate.size > MAX_BATCH_BYTES) continue;
    selected.add(candidate.id);
    count += 1;
    bytes += candidate.size;
  }
  return selected;
}
