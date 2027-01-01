// Block-level parse of an assistant answer's markdown, shared by
// <ChatMarkdown> (what's shown) and chatPlainText.ts (what Copy puts on the
// clipboard), so a copied answer has exactly the structure on screen.
// Moved here unchanged from ChatMarkdown.tsx.

export function stripEmoji(text: string): string {
  return text
    .replace(/[\u{1F600}-\u{1F64F}]/gu, '')
    .replace(/[\u{1F300}-\u{1F5FF}]/gu, '')
    .replace(/[\u{1F680}-\u{1F6FF}]/gu, '')
    .replace(/[\u{1F1E0}-\u{1F1FF}]/gu, '')
    .replace(/[\u{2600}-\u{26FF}]/gu, '')
    .replace(/[\u{2700}-\u{27BF}]/gu, '')
    .replace(/[\u{FE00}-\u{FE0F}]/gu, '')
    .replace(/[\u{1F900}-\u{1F9FF}]/gu, '')
    .replace(/[\u{1FA00}-\u{1FA6F}]/gu, '')
    .replace(/[\u{1FA70}-\u{1FAFF}]/gu, '')
    .replace(/[\u{200D}]/gu, '')
    .replace(/[\u{20E3}]/gu, '')
    .replace(/[\u{E0020}-\u{E007F}]/gu, '')
    .replace(/\p{Emoji_Presentation}/gu, '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .trim();
}

export interface ParsedBlock {
  type:
    | 'heading'
    | 'paragraph'
    | 'code'
    | 'ul'
    | 'ol'
    | 'blockquote'
    | 'hr'
    | 'table';
  level?: number;
  content: string;
  items?: string[];
  rows?: string[][];
}

export interface NestedItem {
  content: string;
  children: NestedItem[];
}

const RE = {
  hr: /^(\*{3,}|-{3,}|_{3,})\s*$/,
  heading: /^(#{1,6})\s+(.*)$/,
  codeFence: /^```/,
  blockquote: /^>\s?(.*)$/,
  orderedItem: /^(\s*)(\d+\.)\s+(.*)$/,
  unorderedItem: /^(\s*)([-*+])\s+(.*)/,
  tableSeparator: /^\|?[\s\-:|]+\|?$/,
  headingInline: /^(.*?)\s*(#{1,6}\s+.+)$/,
};

function getIndentLen(s: string): number {
  const m = s.match(/^(\s*)/);
  return m ? m[1].length : 0;
}

function isListItem(s: string): boolean {
  return RE.orderedItem.test(s) || RE.unorderedItem.test(s);
}

export function parseBlocks(markdown: string): ParsedBlock[] {
  const lines = markdown.split('\n');
  const blocks: ParsedBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim() === '') {
      i++;
      continue;
    }

    if (RE.hr.test(line)) {
      blocks.push({ type: 'hr', content: '' });
      i++;
      continue;
    }

    const headingMatch = line.match(RE.heading);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        content: headingMatch[2],
      });
      i++;
      continue;
    }

    if (RE.codeFence.test(line)) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !RE.codeFence.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      blocks.push({ type: 'code', content: codeLines.join('\n') });
      if (i < lines.length) i++;
      continue;
    }

    const bqMatch = line.match(RE.blockquote);
    if (bqMatch) {
      const bqLines: string[] = [bqMatch[1]];
      i++;
      while (i < lines.length && RE.blockquote.test(lines[i])) {
        bqLines.push(lines[i].replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({ type: 'blockquote', content: bqLines.join('\n') });
      continue;
    }

    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      RE.tableSeparator.test(lines[i + 1])
    ) {
      const parseRow = (row: string) =>
        row
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headerRow = parseRow(line);
      i += 2;
      const bodyRows: string[][] = [];
      while (
        i < lines.length &&
        lines[i].includes('|') &&
        lines[i].trim() !== ''
      ) {
        bodyRows.push(parseRow(lines[i]));
        i++;
      }
      blocks.push({
        type: 'table',
        content: '',
        rows: [headerRow, ...bodyRows],
      });
      continue;
    }

    if (isListItem(line)) {
      const baseIndent = getIndentLen(line);
      const isOl = RE.orderedItem.test(line);
      const items: string[] = [];
      let currentItemContent = '';

      const pushCurrentItem = () => {
        if (currentItemContent.trim()) {
          items.push(currentItemContent.trim());
          currentItemContent = '';
        }
      };

      while (i < lines.length) {
        const cur = lines[i];

        if (cur.trim() === '') {
          i++;
          continue;
        }

        if (RE.heading.test(cur)) {
          pushCurrentItem();
          break;
        }
        if (RE.codeFence.test(cur)) {
          pushCurrentItem();
          break;
        }
        if (RE.blockquote.test(cur)) {
          pushCurrentItem();
          break;
        }

        if (isListItem(cur)) {
          const curIndent = getIndentLen(cur);
          if (curIndent < baseIndent) {
            pushCurrentItem();
            break;
          }
          if (curIndent > baseIndent) {
            currentItemContent += '\n' + cur;
            i++;
            continue;
          }
          pushCurrentItem();
          const itemMatch =
            cur.match(RE.orderedItem) || cur.match(RE.unorderedItem);
          if (itemMatch) {
            currentItemContent =
              itemMatch[3] ?? itemMatch[itemMatch.length - 1];
          }
          i++;
          continue;
        }

        if (getIndentLen(cur) >= baseIndent + 2) {
          const trimmed = cur.trim();
          const needsNewline =
            /^[-*+]\s/.test(trimmed) || /^\d+\.\s/.test(trimmed);
          currentItemContent += needsNewline ? '\n' + trimmed : ' ' + trimmed;
          i++;
          continue;
        }
        break;
      }

      pushCurrentItem();

      if (items.length > 0) {
        blocks.push({ type: isOl ? 'ol' : 'ul', content: '', items });
      }
      continue;
    }

    const headingInline = line.match(RE.headingInline);
    if (headingInline) {
      if (headingInline[1].trim()) {
        blocks.push({ type: 'paragraph', content: headingInline[1].trim() });
      }
      blocks.push({
        type: 'heading',
        level: headingInline[2].match(/^(#{1,6})/)?.[1].length ?? 1,
        content: headingInline[2].replace(/^#{1,6}\s+/, ''),
      });
      i++;
      continue;
    }

    const paraLines: string[] = [line];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !RE.heading.test(lines[i]) &&
      !RE.codeFence.test(lines[i]) &&
      !RE.blockquote.test(lines[i]) &&
      !isListItem(lines[i]) &&
      !RE.hr.test(lines[i])
    ) {
      const hi = lines[i].match(RE.headingInline);
      if (hi) {
        if (hi[1].trim()) paraLines.push(hi[1].trim());
        break;
      }
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push({ type: 'paragraph', content: paraLines.join('\n') });
  }

  return blocks;
}

export function splitListItemContent(itemContent: string): {
  mainContent: string;
  nestedItems: NestedItem[];
} {
  const lines = itemContent.split('\n');
  const mainLines: string[] = [];
  const nestedItems: NestedItem[] = [];

  let minListIndent = Infinity;
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^[-*+]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
      const indent = line.length - line.trimStart().length;
      minListIndent = Math.min(minListIndent, indent);
    }
  }

  if (minListIndent === Infinity) {
    return { mainContent: lines.join('\n'), nestedItems: [] };
  }

  const stack: { indent: number; item: NestedItem }[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    const indent = line.length - line.trimStart().length;

    if (/^[-*+]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
      const content = trimmed.replace(/^[-*+]\s+/, '').replace(/^\d+\.\s+/, '');
      const relIndent = indent - minListIndent;
      const newItem: NestedItem = { content, children: [] };

      while (stack.length > 0 && stack[stack.length - 1].indent >= relIndent) {
        stack.pop();
      }

      if (stack.length === 0) {
        nestedItems.push(newItem);
      } else {
        stack[stack.length - 1].item.children.push(newItem);
      }

      stack.push({ indent: relIndent, item: newItem });
    } else if (trimmed !== '') {
      if (stack.length > 0) {
        stack[stack.length - 1].item.content += ' ' + trimmed;
      } else {
        mainLines.push(line);
      }
    }
  }

  return { mainContent: mainLines.join('\n'), nestedItems };
}
