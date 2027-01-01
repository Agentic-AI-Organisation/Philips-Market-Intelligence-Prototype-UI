// What Copy puts on the clipboard for an assistant answer, built from the
// same block parse <ChatMarkdown> renders (chatMarkdownBlocks.ts), so the
// copy has the structure shown on screen:
//  - html: real paragraphs, bullet lists and tables, for Word / Outlook /
//    Teams / Docs.
//  - text: plain text for editors without formatting — a blank line between
//    blocks, one bullet per line, tables as tab-separated rows (they paste
//    into Excel as cells).
// Citations are kept in both: in-text markers as [1] (a paragraph's
// [[src:1,4]] chip becomes [1][4]) and a "Sources" list at the end with each
// cited source's title and link.
import type { ChatSource } from '~/api/client';

import {
  type NestedItem,
  type ParsedBlock,
  parseBlocks,
  splitListItemContent,
  stripEmoji,
} from './chatMarkdownBlocks';
import { sourceUrl } from './chatSources';

export interface ChatClipboard {
  text: string;
  html: string;
}

// Same inline syntax as ChatMarkdown's parseInline, same order.
const INLINE =
  /(\*\*\*(.+?)\*\*\*|\*\*(.+?)\*\*|\*(.+?)\*|__(.+?)__|_(.+?)_|`([^`]+)`|\[(\d+)\]|\[([^\]]+)\]\(([^)]+)\)|\[\[src:(\d+(?:,\d+)*)\]\])/g;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Collects cited source numbers, in order of first mention. */
class Citations {
  readonly order: number[] = [];
  add(indexes: number[]) {
    for (const n of indexes) if (!this.order.includes(n)) this.order.push(n);
    return indexes.map((n) => `[${n}]`).join('');
  }
}

/** One line of inline markdown as plain text and as HTML. */
function inline(
  text: string,
  cites: Citations
): { text: string; html: string } {
  let plain = '';
  let html = '';
  let last = 0;
  // A citation sits after a space, never glued to the word before it;
  // back-to-back markers stay together ([1][2]).
  const marker = (m: string) => {
    const spaced = plain && !/(\s|\[\d+\])$/.test(plain) ? ` ${m}` : m;
    plain += spaced;
    html += escapeHtml(spaced);
  };
  INLINE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = INLINE.exec(text)) !== null) {
    const before = text.slice(last, match.index);
    plain += before;
    html += escapeHtml(before);
    const [
      ,
      ,
      boldItalic,
      bold,
      italic,
      underBold,
      underItalic,
      code,
      citeNumber,
      linkText,
      linkUrl,
      srcToken,
    ] = match;
    if (boldItalic !== undefined) {
      plain += boldItalic;
      html += `<strong><em>${escapeHtml(boldItalic)}</em></strong>`;
    } else if (bold !== undefined || underBold !== undefined) {
      const t = (bold ?? underBold)!;
      plain += t;
      html += `<strong>${escapeHtml(t)}</strong>`;
    } else if (italic !== undefined || underItalic !== undefined) {
      const t = (italic ?? underItalic)!;
      plain += t;
      html += `<em>${escapeHtml(t)}</em>`;
    } else if (code !== undefined) {
      plain += code;
      html += `<code>${escapeHtml(code)}</code>`;
    } else if (citeNumber !== undefined) {
      marker(cites.add([Number(citeNumber)]));
    } else if (linkText !== undefined) {
      plain += linkText === linkUrl ? linkUrl : `${linkText} (${linkUrl})`;
      html += `<a href="${escapeHtml(linkUrl)}">${escapeHtml(linkText)}</a>`;
    } else if (srcToken !== undefined) {
      marker(cites.add(srcToken.split(',').map(Number)));
    }
    last = match.index + match[0].length;
  }
  const rest = text.slice(last);
  plain += rest;
  html += escapeHtml(rest);
  return { text: plain.replace(/[ \t]+$/, ''), html };
}

/** Multi-line inline text (a paragraph keeps its line breaks, as on screen). */
function inlineLines(text: string, cites: Citations) {
  const parts = text.split('\n').map((line) => inline(line, cites));
  return {
    text: parts.map((p) => p.text).join('\n'),
    html: parts.map((p) => p.html).join('<br>'),
  };
}

const CELL_STYLE =
  'border:1px solid #d1d5db;padding:4px 8px;text-align:left;vertical-align:top';

function nestedList(
  items: NestedItem[],
  depth: number,
  cites: Citations
): { text: string[]; html: string } {
  const text: string[] = [];
  let html = '<ul>';
  for (const item of items) {
    const content = inline(item.content, cites);
    text.push(`${'  '.repeat(depth)}• ${content.text}`);
    html += `<li>${content.html}`;
    if (item.children.length) {
      const child = nestedList(item.children, depth + 1, cites);
      text.push(...child.text);
      html += child.html;
    }
    html += '</li>';
  }
  return { text, html: `${html}</ul>` };
}

function block(
  b: ParsedBlock,
  cites: Citations
): { text: string; html: string } | null {
  switch (b.type) {
    case 'heading': {
      const level = Math.min(Math.max(b.level ?? 1, 1), 6);
      const c = inline(b.content, cites);
      return { text: c.text, html: `<h${level}>${c.html}</h${level}>` };
    }
    case 'paragraph': {
      const c = inlineLines(b.content, cites);
      return { text: c.text, html: `<p>${c.html}</p>` };
    }
    case 'blockquote': {
      const c = inlineLines(b.content, cites);
      return { text: c.text, html: `<blockquote>${c.html}</blockquote>` };
    }
    case 'code':
      return {
        text: b.content,
        html: `<pre><code>${escapeHtml(b.content)}</code></pre>`,
      };
    case 'ul':
    case 'ol': {
      const text: string[] = [];
      let html = `<${b.type}>`;
      (b.items ?? []).forEach((item, i) => {
        const { mainContent, nestedItems } = splitListItemContent(item);
        // A wrapped item reads as one line, as it does on screen.
        const main = inline(mainContent.replace(/\s*\n\s*/g, ' '), cites);
        text.push(`${b.type === 'ol' ? `${i + 1}.` : '•'} ${main.text}`);
        html += `<li>${main.html}`;
        if (nestedItems.length) {
          const nested = nestedList(nestedItems, 1, cites);
          text.push(...nested.text);
          html += nested.html;
        }
        html += '</li>';
      });
      return { text: text.join('\n'), html: `${html}</${b.type}>` };
    }
    case 'table': {
      const [header = [], ...body] = b.rows ?? [];
      const row = (cells: string[], tag: 'th' | 'td') => {
        const parts = cells.map((cell) => inline(cell, cites));
        return {
          text: parts.map((p) => p.text).join('\t'),
          html: `<tr>${parts
            .map((p) => `<${tag} style="${CELL_STYLE}">${p.html}</${tag}>`)
            .join('')}</tr>`,
        };
      };
      const head = row(header, 'th');
      const rows = body.map((r) => row(r, 'td'));
      return {
        text: [head.text, ...rows.map((r) => r.text)].join('\n'),
        html:
          `<table style="border-collapse:collapse">` +
          `<thead>${head.html}</thead>` +
          `<tbody>${rows.map((r) => r.html).join('')}</tbody></table>`,
      };
    }
    case 'hr':
      return { text: '', html: '<hr>' };
    default:
      return null;
  }
}

/** "[1] Title – https://…" for each cited source the answer carries. */
function sourcesSection(cites: Citations, sources: readonly ChatSource[]) {
  const lines = [...cites.order]
    .sort((a, b) => a - b)
    .map((n) => sources.find((s) => s.index === n))
    .filter((s): s is ChatSource => Boolean(s))
    .map((s) => {
      // Notes link inside the app only, so they're listed by title.
      const url = s.source_type === 'notes' ? null : sourceUrl(s);
      return { n: s.index, title: s.title?.trim() || `Source ${s.index}`, url };
    });
  if (!lines.length) return null;
  return {
    text: [
      'Sources',
      ...lines.map((l) => `[${l.n}] ${l.title}${l.url ? ` – ${l.url}` : ''}`),
    ].join('\n'),
    html:
      '<p><strong>Sources</strong></p><ol style="list-style:none;padding-left:0">' +
      lines
        .map(
          (l) =>
            `<li>[${l.n}] ${
              l.url
                ? `<a href="${escapeHtml(l.url)}">${escapeHtml(l.title)}</a>`
                : escapeHtml(l.title)
            }</li>`
        )
        .join('') +
      '</ol>',
  };
}

/** An answer as clipboard HTML and plain text, citations included. */
export function chatToClipboard(
  markdown: string,
  sources: readonly ChatSource[] = []
): ChatClipboard {
  const cites = new Citations();
  const blocks = parseBlocks(
    stripEmoji((markdown ?? '').replace(/\r\n/g, '\n'))
  )
    .map((b) => block(b, cites))
    .filter((b): b is { text: string; html: string } => b !== null);
  const sourceList = sourcesSection(cites, sources);
  const all = sourceList ? [...blocks, sourceList] : blocks;
  return {
    text: all
      .map((b) => b.text)
      .filter((t) => t.trim())
      .join('\n\n')
      .trim(),
    html: all.map((b) => b.html).join(''),
  };
}

/** The plain-text half of chatToClipboard. */
export function chatToPlainText(
  markdown: string,
  sources: readonly ChatSource[] = []
): string {
  return chatToClipboard(markdown, sources).text;
}
