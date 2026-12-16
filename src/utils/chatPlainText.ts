// Turns an assistant answer (the markdown <ChatMarkdown> renders) into plain
// text for the clipboard: no markdown syntax, no [n] citation markers (they
// only mean something next to the in-app Sources box), lists kept readable
// and tables as tab-separated rows so they paste into Excel as cells.

const TABLE_SEPARATOR = /^\|?[\s\-:|]+\|?$/;

function stripInline(line: string): string {
  return (
    line
      // [text](url) → text (url); a link whose text is the URL stays as-is.
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, text: string, url: string) =>
        text === url ? url : `${text} (${url})`
      )
      // [1] citation markers, with the space before them.
      .replace(/\s*\[\d+\]/g, '')
      .replace(/\*\*\*(.+?)\*\*\*/g, '$1')
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/__(.+?)__/g, '$1')
      .replace(/\*(.+?)\*/g, '$1')
      .replace(/(^|[^\w])_(.+?)_(?=[^\w]|$)/g, '$1$2')
      .replace(/`([^`]+)`/g, '$1')
  );
}

function tableRow(line: string): string {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => stripInline(cell.trim()))
    .join('\t');
}

export function chatToPlainText(markdown: string): string {
  const lines = (markdown ?? '').replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let inCode = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (/^\s*```/.test(line)) {
      inCode = !inCode;
      continue;
    }
    if (inCode) {
      out.push(line);
      continue;
    }

    // Horizontal rule → blank line.
    if (/^\s*(\*{3,}|-{3,}|_{3,})\s*$/.test(line)) {
      out.push('');
      continue;
    }

    // Table: header row followed by a separator row.
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      TABLE_SEPARATOR.test(lines[i + 1].trim())
    ) {
      out.push(tableRow(line));
      i += 2;
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        out.push(tableRow(lines[i]));
        i++;
      }
      i--;
      continue;
    }

    const text = line
      .replace(/^\s*#{1,6}\s+/, '')
      .replace(/^\s*>\s?/, '')
      .replace(/^(\s*)[-*+]\s+/, '$1• ');

    out.push(stripInline(text).replace(/\s+$/, ''));
  }

  return out
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
