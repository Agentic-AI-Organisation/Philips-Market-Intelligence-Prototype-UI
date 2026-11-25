/**
 * Text extraction for the mock backend — the prototype's stand-in for the
 * real parsing service (IDP). Runs in the browser with no extra packages:
 *
 * - txt / md / csv / json: read as text.
 * - docx / pptx / xlsx: these are zip files; the XML parts holding the text
 *   are inflated with the built-in DecompressionStream and the tags stripped.
 * - pdf / images / legacy .doc/.ppt/.xls: not extracted (returns null), the
 *   chat says so instead of inventing an answer.
 */

const TEXT_EXTENSIONS = new Set(['txt', 'md', 'csv', 'json']);

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : '';
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw' as CompressionFormat));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Reads the entries whose names pass `wanted` from a zip archive. */
async function readZip(
  buffer: ArrayBuffer,
  wanted: (name: string) => boolean
): Promise<Map<string, string>> {
  const entries = new Map<string, string>();
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder();

  // End-of-central-directory record: scan back from the end of the file.
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return entries;

  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  for (let n = 0; n < count; n++) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    offset += 46 + nameLength + extraLength + commentLength;
    if (!wanted(name)) continue;

    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const start = localOffset + 30 + localNameLength + localExtraLength;
    const raw = bytes.subarray(start, start + compressedSize);
    const data = method === 0 ? raw : method === 8 ? await inflateRaw(raw) : null;
    if (data) entries.set(name, decoder.decode(data));
  }
  return entries;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, '&');
}

/** XML → text: paragraph ends become newlines, every other tag is dropped. */
function xmlToText(xml: string, paragraphEnd: RegExp): string {
  return decodeEntities(
    xml
      .replace(paragraphEnd, '\n')
      .replace(/<w:tab\/>|<a:tab\/>/g, ' ')
      .replace(/<[^>]+>/g, '')
  )
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

function slideNumber(name: string): number {
  return Number(name.match(/(\d+)\.xml$/)?.[1] ?? 0);
}

export async function extractText(file: Blob, fileName: string): Promise<string | null> {
  const ext = extensionOf(fileName);
  try {
    if (TEXT_EXTENSIONS.has(ext)) return (await file.text()).trim() || null;

    if (ext === 'docx') {
      const parts = await readZip(await file.arrayBuffer(), (n) => n === 'word/document.xml');
      const xml = parts.get('word/document.xml');
      return xml ? xmlToText(xml, /<\/w:p>/g) || null : null;
    }

    if (ext === 'pptx') {
      const parts = await readZip(await file.arrayBuffer(), (n) =>
        /^ppt\/slides\/slide\d+\.xml$/.test(n)
      );
      const slides = [...parts.entries()].sort(
        ([a], [b]) => slideNumber(a) - slideNumber(b)
      );
      const text = slides.map(([, xml]) => xmlToText(xml, /<\/a:p>/g)).join('\n');
      return text.trim() || null;
    }

    if (ext === 'xlsx') {
      const parts = await readZip(await file.arrayBuffer(), (n) => n === 'xl/sharedStrings.xml');
      const xml = parts.get('xl/sharedStrings.xml');
      return xml ? xmlToText(xml, /<\/si>/g) || null : null;
    }
  } catch (error) {
    console.warn('[mock] text extraction failed', error);
  }
  return null;
}
