/**
 * Minimal ZIP reader for the browser, built on the native DecompressionStream
 * (no dependency). It reads only the parts of the zip it needs: the central
 * directory to list the files, then one file's bytes when `read()` is called.
 *
 * Supports "stored" and "deflate" entries — what Windows, macOS and most tools
 * produce. ZIP64 archives aren't supported; encrypted entries and other
 * compression methods are listed but can't be read.
 */

export interface ZipEntry {
  /** Full path inside the archive, e.g. "Legal/Pricing Q3.pdf". */
  path: string;
  /** File name without folders, e.g. "Pricing Q3.pdf". */
  name: string;
  /** Uncompressed size in bytes, as recorded in the archive. */
  size: number;
  /** Password-protected; `read()` rejects. */
  encrypted: boolean;
  /** Not stored/deflate; `read()` rejects. */
  unsupportedMethod: boolean;
  /**
   * The file's bytes. Stops as soon as it unpacks to more than the archive
   * states, so a zip bomb can't fill the browser's memory.
   */
  read(): Promise<Uint8Array<ArrayBuffer>>;
}

export type ZipErrorCode =
  | 'invalid'
  | 'damaged'
  | 'zip64'
  | 'too-many-entries'
  | 'encrypted'
  | 'unsupported-method';

const ZIP_ERROR_TEXT: Record<ZipErrorCode, string> = {
  invalid: 'This isn’t a valid zip file.',
  damaged: 'The archive is damaged.',
  zip64: 'ZIP64 archives aren’t supported.',
  'too-many-entries': 'The archive has too many entries.',
  encrypted: 'The file is password-protected.',
  'unsupported-method': 'The file uses an unsupported compression.',
};

export class ZipError extends Error {
  readonly code: ZipErrorCode;
  constructor(code: ZipErrorCode) {
    super(ZIP_ERROR_TEXT[code]);
    this.name = 'ZipError';
    this.code = code;
  }
}

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const EOCD_LENGTH = 22;
const MAX_COMMENT_LENGTH = 0xffff;
const LOCAL_HEADER_LENGTH = 30;
const CENTRAL_HEADER_LENGTH = 46;

const METHOD_STORED = 0;
const METHOD_DEFLATE = 8;

interface ReadZipOptions {
  /** Reject archives with more entries than this (folders included). */
  maxEntries?: number;
}

/** Lists the files in a zip (folders are left out). */
export async function readZip(
  blob: Blob,
  { maxEntries = Infinity }: ReadZipOptions = {}
): Promise<ZipEntry[]> {
  if (blob.size < EOCD_LENGTH) throw new ZipError('invalid');

  // The end record sits in the last 22 bytes plus an optional comment.
  const tailStart = Math.max(0, blob.size - EOCD_LENGTH - MAX_COMMENT_LENGTH);
  const tail = await bytesOf(blob.slice(tailStart));
  const tailView = view(tail);
  const eocd = findEndOfCentralDirectory(tailView);

  const entryCount = tailView.getUint16(eocd + 10, true);
  const centralSize = tailView.getUint32(eocd + 12, true);
  const centralOffset = tailView.getUint32(eocd + 16, true);
  if (entryCount === 0xffff || centralOffset === 0xffffffff) {
    throw new ZipError('zip64');
  }
  if (entryCount > maxEntries) throw new ZipError('too-many-entries');
  if (centralOffset + centralSize > blob.size) throw new ZipError('damaged');

  const central = await bytesOf(
    blob.slice(centralOffset, centralOffset + centralSize)
  );
  const cv = view(central);
  const decoder = new TextDecoder('utf-8');
  const entries: ZipEntry[] = [];
  let p = 0;
  for (let i = 0; i < entryCount; i++) {
    if (
      p + CENTRAL_HEADER_LENGTH > central.byteLength ||
      cv.getUint32(p, true) !== CENTRAL_SIGNATURE
    ) {
      throw new ZipError('damaged');
    }
    const flags = cv.getUint16(p + 8, true);
    const method = cv.getUint16(p + 10, true);
    const compressedSize = cv.getUint32(p + 20, true);
    const size = cv.getUint32(p + 24, true);
    const nameLength = cv.getUint16(p + 28, true);
    const extraLength = cv.getUint16(p + 30, true);
    const commentLength = cv.getUint16(p + 32, true);
    const localOffset = cv.getUint32(p + 42, true);
    const nameStart = p + CENTRAL_HEADER_LENGTH;
    const path = decoder.decode(
      central.subarray(nameStart, nameStart + nameLength)
    );
    p = nameStart + nameLength + extraLength + commentLength;

    if (path.endsWith('/')) continue;
    if (
      compressedSize === 0xffffffff ||
      size === 0xffffffff ||
      localOffset === 0xffffffff
    ) {
      throw new ZipError('zip64');
    }

    const encrypted = (flags & 0x1) !== 0;
    const unsupportedMethod =
      method !== METHOD_STORED && method !== METHOD_DEFLATE;
    entries.push({
      path,
      name: path.slice(path.lastIndexOf('/') + 1),
      size,
      encrypted,
      unsupportedMethod,
      read: async () => {
        if (encrypted) throw new ZipError('encrypted');
        if (unsupportedMethod) throw new ZipError('unsupported-method');
        const data = await entryData(blob, localOffset, compressedSize);
        const out =
          method === METHOD_STORED ? data : await inflateRaw(data, size);
        if (out.byteLength !== size) throw new ZipError('damaged');
        return out;
      },
    });
  }
  return entries;
}

function findEndOfCentralDirectory(v: DataView): number {
  for (let i = v.byteLength - EOCD_LENGTH; i >= 0; i--) {
    if (v.getUint32(i, true) === EOCD_SIGNATURE) return i;
  }
  throw new ZipError('invalid');
}

/** The compressed bytes of one entry, read from its local header onwards. */
async function entryData(
  blob: Blob,
  offset: number,
  compressedSize: number
): Promise<Uint8Array<ArrayBuffer>> {
  const header = await bytesOf(
    blob.slice(offset, offset + LOCAL_HEADER_LENGTH)
  );
  if (
    header.byteLength < LOCAL_HEADER_LENGTH ||
    view(header).getUint32(0, true) !== LOCAL_SIGNATURE
  ) {
    throw new ZipError('damaged');
  }
  const hv = view(header);
  const start =
    offset +
    LOCAL_HEADER_LENGTH +
    hv.getUint16(26, true) +
    hv.getUint16(28, true);
  const data = await bytesOf(blob.slice(start, start + compressedSize));
  if (data.byteLength !== compressedSize) throw new ZipError('damaged');
  return data;
}

/**
 * Inflates raw deflate data, stopping as soon as the output passes the size
 * the archive recorded (guards against zip bombs).
 */
async function inflateRaw(
  data: Uint8Array<ArrayBuffer>,
  expectedSize: number
): Promise<Uint8Array<ArrayBuffer>> {
  const reader = new ReadableStream<BufferSource>({
    start(controller) {
      controller.enqueue(data);
      controller.close();
    },
  })
    .pipeThrough(new DecompressionStream('deflate-raw'))
    .getReader();

  const out = new Uint8Array(expectedSize);
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.byteLength > expectedSize) {
        throw new ZipError('damaged');
      }
      out.set(value, length);
      length += value.byteLength;
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error instanceof ZipError ? error : new ZipError('damaged');
  }
  return out.subarray(0, length);
}

const view = (bytes: Uint8Array) =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** Blob.arrayBuffer() where available, else FileReader (jsdom). */
async function bytesOf(blob: Blob): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer());
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}
