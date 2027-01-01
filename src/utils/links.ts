// Turning links the backend sends into clickable links, the same way
// everywhere: chat answers, research output, account websites.

/** A bare http(s) link inside text (no spaces, quotes, brackets or <>). */
export const BARE_URL_PATTERN = String.raw`https?:\/\/[^\s<>"'()\[\]]+`;

const TRAILING_PUNCTUATION = /[.,;:!?]+$/;

/**
 * Splits sentence punctuation off the end of a matched link, so
 * "see https://x.com." links to https://x.com and keeps the full stop.
 */
export function splitTrailingPunctuation(raw: string): {
  url: string;
  trailing: string;
} {
  const trailing = raw.match(TRAILING_PUNCTUATION)?.[0] ?? '';
  return { url: raw.slice(0, raw.length - trailing.length), trailing };
}

/**
 * The href to use for a link from the backend, or null when it must not be
 * a link: script and data URLs could run code when clicked.
 */
export function safeHref(href: string | null | undefined): string | null {
  const value = href?.trim();
  if (!value) return null;
  // Browsers ignore control characters and spaces inside the scheme.
  const scheme = Array.from(value)
    .filter((ch) => ch.charCodeAt(0) > 0x20)
    .join('')
    .toLowerCase();
  if (/^(javascript|data|vbscript):/.test(scheme)) return null;
  return value;
}

/**
 * An account website as a link: kept as is when it has http(s), given
 * https:// when it is a bare domain ("example.com", "www.example.com/en"),
 * otherwise null (shown as plain text).
 */
export function websiteHref(website: string | null | undefined): string | null {
  const value = website?.trim();
  if (!value) return null;
  if (/^https?:\/\/\S+$/i.test(value)) return value;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/\S*)?$/i.test(value)) {
    return `https://${value}`;
  }
  return null;
}

export type TextPart =
  { kind: 'text'; text: string } | { kind: 'link'; text: string; href: string };

/** Text split into plain parts and bare http(s) links. */
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  const pattern = new RegExp(BARE_URL_PATTERN, 'g');
  let last = 0;
  let match: RegExpExecArray | null;
  const pushText = (value: string) => {
    if (!value) return;
    const prev = parts[parts.length - 1];
    if (prev?.kind === 'text') prev.text += value;
    else parts.push({ kind: 'text', text: value });
  };
  while ((match = pattern.exec(text)) !== null) {
    const { url, trailing } = splitTrailingPunctuation(match[0]);
    pushText(text.slice(last, match.index));
    if (/^https?:\/\/.+/i.test(url)) {
      parts.push({ kind: 'link', text: url, href: url });
    } else {
      pushText(url);
    }
    pushText(trailing);
    last = match.index + match[0].length;
  }
  pushText(text.slice(last));
  return parts;
}
