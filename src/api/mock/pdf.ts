/**
 * Builds a small, valid PDF from plain text, so the mock's sample documents
 * download as real files. Helvetica, A4, simple word wrap; non-ASCII
 * punctuation is mapped to ASCII. Ported from the UI prototype.
 */

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN = 56;
const LINE_HEIGHT = 15;
const CHARS_PER_LINE = 92;
const LINES_PER_PAGE = Math.floor((PAGE_HEIGHT - 2 * MARGIN) / LINE_HEIGHT) - 2;

function toAscii(text: string): string {
  return text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/[^\x20-\x7e]/g, '');
}

function escapePdf(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrap(paragraph: string): string[] {
  const words = paragraph.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    if ((line + ' ' + word).trim().length > CHARS_PER_LINE) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

interface Line {
  text: string;
  bold: boolean;
}

/** Lines starting with "## " become bold headings. */
export function makePdf(title: string, body: string, footer: string): Blob {
  const lines: Line[] = [
    { text: toAscii(title), bold: true },
    { text: '', bold: false },
  ];
  for (const paragraph of body.split('\n')) {
    const isHeading = paragraph.startsWith('## ');
    const text = toAscii(isHeading ? paragraph.slice(3) : paragraph);
    if (isHeading) lines.push({ text: '', bold: false });
    for (const l of wrap(text)) lines.push({ text: l, bold: isHeading });
  }

  const pages: Line[][] = [];
  for (let i = 0; i < lines.length; i += LINES_PER_PAGE) {
    pages.push(lines.slice(i, i + LINES_PER_PAGE));
  }

  // Objects: 1 catalog, 2 pages, 3 regular font, 4 bold font, then a
  // (page, content) pair per page.
  const objects: string[] = [];
  const pageIds = pages.map((_, i) => 5 + i * 2);
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`;
  objects[3] =
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[4] =
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';

  pages.forEach((pageLines, i) => {
    const ops: string[] = [
      'BT',
      `${MARGIN} ${PAGE_HEIGHT - MARGIN} Td`,
      `${LINE_HEIGHT} TL`,
    ];
    pageLines.forEach((line, n) => {
      const size = n === 0 && i === 0 ? 15 : 10.5;
      ops.push(
        `/${line.bold ? 'F2' : 'F1'} ${size} Tf`,
        `(${escapePdf(line.text)}) Tj`,
        'T*'
      );
    });
    ops.push('ET');
    ops.push(
      'BT',
      `/F1 8 Tf ${MARGIN} ${MARGIN - 20} Td`,
      `(${escapePdf(toAscii(`${footer}  |  Page ${i + 1} of ${pages.length}`))}) Tj`,
      'ET'
    );
    const stream = ops.join('\n');
    const pageId = pageIds[i];
    objects[pageId] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageId + 1} 0 R >>`;
    objects[pageId + 1] =
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });

  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = out.length;
    out += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xrefAt = out.length;
  out += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) {
    out += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return new Blob([out], { type: 'application/pdf' });
}
