// Converts between a note's stored Markdown and the editor's HTML.
//
// The stored format is the small subset the editor produces: paragraphs
// (blank line between them, single line breaks inside), `### ` headings,
// `- ` and `1. ` lists, `**bold**`, `_italic_` and `[links](https://…)`.
// markdownToHtml escapes all text and only keeps http(s) and mailto links,
// so its output is safe to render with innerHTML.

const SAFE_URL = /^(https?:\/\/|mailto:)/i;

export function isSafeUrl(url: string): boolean {
  return SAFE_URL.test(url.trim());
}

/** "example.com" → "https://example.com"; null when it can't be a link. */
export function normalizeUrl(input: string): string | null {
  const url = input.trim();
  if (!url || /\s/.test(url)) return null;
  if (isSafeUrl(url)) return url;
  if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return null; // javascript:, data:, …
  if (/^[^@/]+@[^@/]+\.[^@/]+$/.test(url)) return `mailto:${url}`;
  return `https://${url}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ---- Markdown → HTML -----------------------------------------------------

// Order matters: escapes first, then links, bold, italic.
const INLINE =
  /\\([\\*_[\]()#.-])|\[([^\]]+)\]\(([^)\s]+)\)|\*\*(.+?)\*\*|(?<![\p{L}\p{N}_\\])_(.+?)_(?![\p{L}\p{N}_])/gu;

function inlineToHtml(text: string): string {
  let html = '';
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    html += escapeHtml(text.slice(last, m.index));
    last = m.index! + m[0].length;
    const [, escaped, linkText, url, bold, italic] = m;
    if (escaped !== undefined) {
      html += escapeHtml(escaped);
    } else if (linkText !== undefined) {
      html += isSafeUrl(url)
        ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${inlineToHtml(linkText)}</a>`
        : inlineToHtml(linkText);
    } else if (bold !== undefined) {
      html += `<strong>${inlineToHtml(bold)}</strong>`;
    } else if (italic !== undefined) {
      html += `<em>${inlineToHtml(italic)}</em>`;
    }
  }
  return html + escapeHtml(text.slice(last));
}

const HEADING = /^#{1,6}\s+(.*)$/;
const BULLET = /^[-*]\s+(.*)$/;
const NUMBERED = /^\d+\.\s+(.*)$/;

export function markdownToHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  let paragraph: string[] = [];
  let list = null as { tag: 'ul' | 'ol'; items: string[] } | null;

  const flushParagraph = () => {
    if (paragraph.length) {
      out.push(`<p>${paragraph.map(inlineToHtml).join('<br>')}</p>`);
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list) {
      const items = list.items.map((i) => `<li>${inlineToHtml(i)}</li>`);
      out.push(`<${list.tag}>${items.join('')}</${list.tag}>`);
      list = null;
    }
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    const heading = HEADING.exec(line);
    const bullet = BULLET.exec(line);
    const numbered = NUMBERED.exec(line);
    if (!line.trim()) {
      flushParagraph();
      flushList();
    } else if (heading) {
      flushParagraph();
      flushList();
      out.push(`<h3>${inlineToHtml(heading[1])}</h3>`);
    } else if (bullet || numbered) {
      flushParagraph();
      const tag = bullet ? 'ul' : 'ol';
      if (list?.tag !== tag) {
        flushList();
        list = { tag, items: [] };
      }
      list!.items.push((bullet ?? numbered)![1]);
    } else {
      flushList();
      paragraph.push(line);
    }
  }
  flushParagraph();
  flushList();
  return out.join('');
}

// ---- HTML → Markdown -----------------------------------------------------

/** Characters that would otherwise read as formatting. */
function escapeInline(text: string): string {
  return (
    text
      .replace(/\u00a0/g, ' ')
      .replace(/([\\*[\]])/g, '\\$1')
      // Underscores inside words (snake_case) can't start italics; leave them.
      .replace(/(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu, '\\_')
  );
}

/** A line that would read as a heading or list item when it's plain text. */
function escapeLineStart(line: string): string {
  return line
    .replace(/^(\s*)(#)/, '$1\\$2')
    .replace(/^(\s*)([-*])(\s)/, '$1\\$2$3')
    .replace(/^(\s*\d+)\.(\s)/, '$1\\.$2');
}

/** Wraps text in a marker, keeping surrounding spaces outside it. */
function wrap(inner: string, marker: string): string {
  const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner)!;
  if (!match[2]) return inner;
  return `${match[1]}${marker}${match[2]}${marker}${match[3]}`;
}

function isBold(el: HTMLElement): boolean {
  const weight = el.style?.fontWeight;
  return (
    el.tagName === 'B' ||
    el.tagName === 'STRONG' ||
    weight === 'bold' ||
    Number(weight) >= 600
  );
}

function isItalic(el: HTMLElement): boolean {
  return (
    el.tagName === 'I' ||
    el.tagName === 'EM' ||
    el.style?.fontStyle === 'italic'
  );
}

/** Inline Markdown of a node's contents; <br> becomes "\n". */
function inlineToMarkdown(node: Node): string {
  let md = '';
  node.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      md += escapeInline(child.textContent ?? '');
      return;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) return;
    const el = child as HTMLElement;
    if (el.tagName === 'BR') {
      md += '\n';
      return;
    }
    let inner = inlineToMarkdown(el);
    if (el.tagName === 'A') {
      const href = el.getAttribute('href') ?? '';
      if (isSafeUrl(href) && inner.trim()) {
        inner = `[${inner.trim()}](${href.trim().replace(/[()\s]/g, encodeURIComponent)})`;
      }
    } else {
      if (isItalic(el)) inner = wrap(inner, '_');
      if (isBold(el)) inner = wrap(inner, '**');
    }
    // Block elements nested inline (e.g. a <div> inside a <li>) end a line.
    if (BLOCK_TAGS.has(el.tagName) && inner && !inner.endsWith('\n')) {
      inner += '\n';
    }
    md += inner;
  });
  return md;
}

const BLOCK_TAGS = new Set([
  'P',
  'DIV',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'UL',
  'OL',
  'LI',
  'BLOCKQUOTE',
  'PRE',
]);

/** Lines of a paragraph: line breaks kept, line starts escaped. */
function paragraphLines(md: string): string[] {
  return md
    .split('\n')
    .map((l) => escapeLineStart(l.trim()))
    .filter((l, i, all) => l || (i > 0 && i < all.length - 1));
}

/**
 * Markdown for the editor's HTML. Each block (paragraph, heading, list)
 * is separated by a blank line; empty paragraphs are dropped.
 */
export function htmlToMarkdown(root: HTMLElement): string {
  const blocks: string[] = [];
  let loose = '';

  const pushParagraph = (md: string) => {
    const lines = paragraphLines(md).filter(Boolean);
    if (lines.length) blocks.push(lines.join('\n'));
  };
  const flushLoose = () => {
    pushParagraph(loose);
    loose = '';
  };

  const visitBlock = (el: HTMLElement) => {
    const tag = el.tagName;
    if (/^H[1-6]$/.test(tag)) {
      const text = inlineToMarkdown(el)
        .replace(/\s*\n\s*/g, ' ')
        .trim();
      if (text) blocks.push(`### ${text}`);
    } else if (tag === 'UL' || tag === 'OL') {
      const items: string[] = [];
      // Nested lists are flattened into one list, in document order.
      el.querySelectorAll('li').forEach((li) => {
        const clone = li.cloneNode(true) as HTMLElement;
        clone.querySelectorAll('ul, ol').forEach((n) => n.remove());
        const text = inlineToMarkdown(clone)
          .replace(/\s*\n\s*/g, ' ')
          .trim();
        if (text) {
          items.push(
            tag === 'UL' ? `- ${text}` : `${items.length + 1}. ${text}`
          );
        }
      });
      if (items.length) blocks.push(items.join('\n'));
    } else if (Array.from(el.children).some((c) => BLOCK_TAGS.has(c.tagName))) {
      // A wrapper (e.g. <div> holding <p>s): walk its children.
      walk(el);
    } else {
      pushParagraph(inlineToMarkdown(el));
    }
  };

  const walk = (parent: HTMLElement) => {
    parent.childNodes.forEach((child) => {
      if (
        child.nodeType === Node.ELEMENT_NODE &&
        BLOCK_TAGS.has((child as HTMLElement).tagName)
      ) {
        flushLoose();
        visitBlock(child as HTMLElement);
      } else {
        const holder = document.createElement('span');
        holder.appendChild(child.cloneNode(true));
        loose += inlineToMarkdown(holder);
      }
    });
    flushLoose();
  };

  walk(root);
  return blocks.join('\n\n');
}
