/**
 * Minimal zip reader for the upload panel, with no extra packages: lists a
 * zip's files from its central directory and extracts one file at a time
 * with the browser's DecompressionStream. Only the parts it needs are read
 * (Blob.slice), so a 50 MB zip is never held in memory as a whole.
 *
 * Supports the two methods Windows, macOS and Office write: stored (0) and
 * deflate (8). Zip64 archives (over 4 GB or 65,535 files) are rejected; the
 * upload limits are far below that.
 */

export class ZipError extends Error {}

export interface ZipEntry {
  /** Full path inside the zip, e.g. "Contracts/2024/Pricing Q3.pdf". */
  path: string;
  isDirectory: boolean;
  encrypted: boolean;
  /** 0 = stored, 8 = deflate; anything else can't be read here. */
  method: number;
  compressedSize: number;
  /** Size once unpacked, as the zip states it (checked again on extraction). */
  size: number;
  localHeaderOffset: number;
}

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const EOCD_MIN = 22;
const EOCD_SEARCH = EOCD_MIN + 0xffff; // record + longest possible comment

async function readBytes(file: Blob, start: number, end: number): Promise<Uint8Array> {
  return new Uint8Array(await file.slice(start, end).arrayBuffer());
}

export function isReadableMethod(method: number): boolean {
  return method === 0 || method === 8;
}

/** All entries of the zip, in the order they are stored. */
export async function listZip(file: Blob): Promise<ZipEntry[]> {
  const tailStart = Math.max(0, file.size - EOCD_SEARCH);
  const tail = await readBytes(file, tailStart, file.size);
  const tailView = new DataView(tail.buffer);

  let eocd = -1;
  for (let i = tail.length - EOCD_MIN; i >= 0; i--) {
    if (tailView.getUint32(i, true) === EOCD_SIGNATURE) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ZipError('Not a zip file');

  const count = tailView.getUint16(eocd + 10, true);
  const directorySize = tailView.getUint32(eocd + 12, true);
  const directoryOffset = tailView.getUint32(eocd + 16, true);
  if (count === 0xffff || directorySize === 0xffffffff || directoryOffset === 0xffffffff) {
    throw new ZipError('Zip64 archives are not supported');
  }
  if (directoryOffset + directorySize > file.size) throw new ZipError('Damaged zip');

  const directory = await readBytes(file, directoryOffset, directoryOffset + directorySize);
  const view = new DataView(directory.buffer);
  const utf8 = new TextDecoder('utf-8');
  const entries: ZipEntry[] = [];

  let offset = 0;
  for (let n = 0; n < count; n++) {
    if (offset + 46 > directory.length || view.getUint32(offset, true) !== CENTRAL_SIGNATURE) {
      throw new ZipError('Damaged zip');
    }
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const size = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);
    // Names are UTF-8 when flag bit 11 is set; older Windows zips use the
    // DOS code page, which decodes the same for plain ASCII names.
    const path = utf8
      .decode(directory.subarray(offset + 46, offset + 46 + nameLength))
      .replace(/\\/g, '/');
    entries.push({
      path,
      isDirectory: path.endsWith('/'),
      encrypted: (flags & 0x1) !== 0,
      method,
      compressedSize,
      size,
      localHeaderOffset,
    });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/**
 * The entry's unpacked bytes. Stops as soon as more than `maxBytes` (or more
 * than the size the zip states) come out, so a zip bomb can't fill memory.
 */
export async function extractEntry(
  file: Blob,
  entry: ZipEntry,
  maxBytes: number
): Promise<Uint8Array> {
  if (entry.encrypted) throw new ZipError('Password-protected');
  if (!isReadableMethod(entry.method)) throw new ZipError('Unsupported compression');
  const limit = Math.min(entry.size, maxBytes);

  const header = await readBytes(file, entry.localHeaderOffset, entry.localHeaderOffset + 30);
  const headerView = new DataView(header.buffer);
  if (header.length < 30 || headerView.getUint32(0, true) !== LOCAL_SIGNATURE) {
    throw new ZipError('Damaged zip');
  }
  const start =
    entry.localHeaderOffset + 30 + headerView.getUint16(26, true) + headerView.getUint16(28, true);
  const raw = file.slice(start, start + entry.compressedSize);

  if (entry.method === 0) {
    const bytes = new Uint8Array(await raw.arrayBuffer());
    if (bytes.length !== entry.size) throw new ZipError('Damaged file');
    return bytes;
  }

  const reader = raw
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw' as CompressionFormat))
    .getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > limit) {
        await reader.cancel();
        throw new ZipError('Larger than the zip states');
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof ZipError) throw error;
    throw new ZipError('Damaged file');
  }
  if (total !== entry.size) throw new ZipError('Damaged file');

  const bytes = new Uint8Array(total);
  let position = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, position);
    position += chunk.length;
  }
  return bytes;
}
