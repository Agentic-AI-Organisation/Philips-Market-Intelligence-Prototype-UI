/**
 * Notes are stored as a small Markdown subset (what the editor can produce):
 * paragraphs, ### headings, - bullet and 1. numbered lists, **bold**,
 * _italic_ and [links](url). Markdown keeps notes readable as plain text and
 * is what the chat model reads best. These two functions convert between it
 * and the editor's HTML.
 */

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function safeHref(url: string): string | null {
  const trimmed = url.trim();
  return /^(https?:\/\/|mailto:)/i.test(trimmed) ? trimmed : null;
}

function inlineToHtml(text: string): string {
  let html = escapeHtml(text);
  html = html.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (match, label: string, url: string) => {
    const href = safeHref(url);
    return href ? `<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>` : match;
  });
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/(^|[^\w*])_(?!\s)(.+?)(?<!\s)_(?!\w)/g, '$1<em>$2</em>');
  return html;
}

export function markdownToHtml(markdown: string): string {
  const out: string[] = [];
  let list: 'ul' | 'ol' | null = null;
  const closeList = () => {
    if (list) out.push(`</${list}>`);
    list = null;
  };
  for (const raw of markdown.split('\n')) {
    const line = raw.trimEnd();
    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    const numbered = line.match(/^\s*\d+\.\s+(.*)$/);
    const heading = line.match(/^#{1,6}\s+(.*)$/);
    if (bullet || numbered) {
      const kind = bullet ? 'ul' : 'ol';
      if (list !== kind) {
        closeList();
        out.push(`<${kind}>`);
        list = kind;
      }
      out.push(`<li>${inlineToHtml((bullet ?? numbered)![1])}</li>`);
      continue;
    }
    closeList();
    if (!line.trim()) continue;
    out.push(heading ? `<h3>${inlineToHtml(heading[1])}</h3>` : `<p>${inlineToHtml(line)}</p>`);
  }
  closeList();
  return out.join('');
}

function inlineToMarkdown(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? '').replace(/ /g, ' ');
  if (!(node instanceof HTMLElement)) return '';
  const inner = Array.from(node.childNodes).map(inlineToMarkdown).join('');
  switch (node.tagName) {
    case 'BR':
      return '\n';
    case 'B':
    case 'STRONG':
      return inner.trim() ? `**${inner.trim()}**` : inner;
    case 'I':
    case 'EM':
      return inner.trim() ? `_${inner.trim()}_` : inner;
    case 'A': {
      const href = safeHref(node.getAttribute('href') ?? '');
      return href && inner.trim() ? `[${inner.trim()}](${href})` : inner;
    }
    default:
      return inner;
  }
}

type Block = { kind: 'p' | 'h' | 'ul' | 'ol'; text: string };

function collectBlocks(root: Node, blocks: Block[]): void {
  let inline = '';
  const flush = () => {
    for (const line of inline.split('\n')) {
      if (line.trim()) blocks.push({ kind: 'p', text: line.trim() });
    }
    inline = '';
  };
  for (const child of Array.from(root.childNodes)) {
    if (!(child instanceof HTMLElement) || ['B', 'STRONG', 'I', 'EM', 'A', 'SPAN', 'BR'].includes(child.tagName)) {
      inline += inlineToMarkdown(child);
      continue;
    }
    flush();
    if (/^H[1-6]$/.test(child.tagName)) {
      const text = inlineToMarkdown(child).replace(/\n/g, ' ').trim();
      if (text) blocks.push({ kind: 'h', text });
    } else if (child.tagName === 'UL' || child.tagName === 'OL') {
      const kind = child.tagName === 'UL' ? 'ul' : 'ol';
      for (const li of Array.from(child.querySelectorAll('li'))) {
        const text = Array.from(li.childNodes)
          .filter((n) => !(n instanceof HTMLElement && (n.tagName === 'UL' || n.tagName === 'OL')))
          .map(inlineToMarkdown)
          .join('')
          .replace(/\n/g, ' ')
          .trim();
        if (text) blocks.push({ kind, text });
      }
    } else {
      collectBlocks(child, blocks);
    }
  }
  flush();
}

export function htmlToMarkdown(root: HTMLElement): string {
  const blocks: Block[] = [];
  collectBlocks(root, blocks);
  const lines: string[] = [];
  let number = 0;
  blocks.forEach((block, i) => {
    const prev = blocks[i - 1];
    const sameList = prev && prev.kind === block.kind && (block.kind === 'ul' || block.kind === 'ol');
    if (i > 0) lines.push(sameList ? '\n' : '\n\n');
    number = block.kind === 'ol' ? (sameList ? number + 1 : 1) : 0;
    if (block.kind === 'h') lines.push(`### ${block.text}`);
    else if (block.kind === 'ul') lines.push(`- ${block.text}`);
    else if (block.kind === 'ol') lines.push(`${number}. ${block.text}`);
    else lines.push(block.text);
  });
  return lines.join('');
}
