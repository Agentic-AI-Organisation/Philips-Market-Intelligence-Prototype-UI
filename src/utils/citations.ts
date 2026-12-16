// Citation extraction for generated signal text (smart-column cells on the
// Accounts table and Home insights). The text comes back from the LLM with
// sources in several shapes — [1](url) links, (url) asides, a trailing
// "Sources:" list, a numbered URL list or bare URLs — so this pulls them out
// into a numbered list and leaves [n] markers in the body for <CitedText>.

export interface CitationSource {
  index: number;
  url: string;
  title?: string;
}

export interface CitedTextParts {
  bodyText: string;
  sources: CitationSource[];
}

/**
 * Splits `text` into the body (with [n] markers left in place) and its
 * sources. `directSources` is an optional structured sources/citations field
 * (strings or { url | link | uri | source, title } objects), read first.
 */
export function extractCitations(
  text: string,
  directSources?: unknown
): CitedTextParts {
  let bodyText = text;
  const sourcesMap = new Map<string, CitationSource>();

  const addSource = (urlCandidate: unknown, title?: unknown) => {
    if (!urlCandidate || typeof urlCandidate !== 'string') return;
    let url = urlCandidate.trim();
    url = url.replace(/^\[+|\]+$/g, '').replace(/[),;.\s]+$/, '');
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) {
      if (/^(www\.|[a-zA-Z0-9-]+\.[a-zA-Z]{2,})/i.test(url)) {
        url = `https://${url}`;
      }
    }
    if (!sourcesMap.has(url)) {
      sourcesMap.set(url, {
        index: sourcesMap.size + 1,
        url,
        title: (typeof title === 'string' && title.trim()) || url,
      });
    }
  };

  // 1. Direct fields: sources, citations, source
  if (Array.isArray(directSources)) {
    for (const s of directSources) {
      if (typeof s === 'string') {
        const urls = s.match(/https?:\/\/[^\s,]+/gi);
        if (urls) {
          for (const u of urls) addSource(u);
        } else {
          addSource(s);
        }
      } else if (s && typeof s === 'object') {
        const o = s as Record<string, unknown>;
        const u = o.url || o.link || o.uri || o.source;
        if (typeof u === 'string') addSource(u, o.title || o.source);
      }
    }
  } else if (typeof directSources === 'string' && directSources.trim()) {
    const urls = directSources.match(/https?:\/\/[^\s,]+/gi);
    if (urls) {
      for (const u of urls) addSource(u);
    } else {
      addSource(directSources);
    }
  }

  // 2. Extract and remove markdown citation links like [1](https://...) or [1] (https://...)
  bodyText = bodyText.replace(
    /\[(\d+)\]\s*\((https?:\/\/[^\s)]+)\)/gi,
    (_m, idxStr: string, url: string) => {
      addSource(url);
      return `[${idxStr}]`;
    }
  );

  // 3. Extract and remove standalone parenthesized URLs like (https://...)
  bodyText = bodyText.replace(
    /\s*\((https?:\/\/[^\s)]+)\)/gi,
    (_m, url: string) => {
      addSource(url);
      return '';
    }
  );

  // 4. Trailing "Source:" / "Sources:" section in body text
  const sourceHeadingRegex =
    /(?:(?:\r?\n)+|\s+)(?:Sources?|References?)\s*:\s*([\s\S]+)$/i;
  const headingMatch = bodyText.match(sourceHeadingRegex);
  if (headingMatch && headingMatch.index !== undefined) {
    const sectionText = headingMatch[1];
    const urls = sectionText.match(/https?:\/\/[^\s)\]]+/gi);
    if (urls && urls.length > 0) {
      bodyText = bodyText.slice(0, headingMatch.index).trim();
      for (const u of urls) addSource(u);
    } else {
      const domains = sectionText.match(
        /(?:[a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}[^\s)\]]*/gi
      );
      if (domains && domains.length > 0) {
        bodyText = bodyText.slice(0, headingMatch.index).trim();
        for (const d of domains) addSource(d);
      }
    }
  }

  // 5. Numbered URL list at the end
  const numberedListRegex = /(?:(?:\r?\n)+\s*\d+\.\s+https?:\/\/[^\s]+)+$/i;
  const numListMatch = bodyText.match(numberedListRegex);
  if (numListMatch && numListMatch.index !== undefined) {
    const sectionText = numListMatch[0];
    const urls = sectionText.match(/https?:\/\/[^\s)\]]+/gi);
    if (urls && urls.length > 0) {
      bodyText = bodyText.slice(0, numListMatch.index).trim();
      for (const u of urls) addSource(u);
    }
  }

  // 6. Fallback if no sources found yet: look for raw URLs
  if (sourcesMap.size === 0) {
    const allUrls = bodyText.match(/https?:\/\/[^\s)\]]+/gi);
    if (allUrls && allUrls.length > 0) {
      for (const u of allUrls) addSource(u);
    }
  }

  return {
    bodyText,
    sources: Array.from(sourcesMap.values()),
  };
}

/**
 * One-line plain-text preview for list rows: the cited body with [n] markers,
 * superscript digits, markdown links and bare URLs removed.
 */
export function plainCitedText(text: string): string {
  return extractCitations(text)
    .bodyText.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
    .replace(/\s*\[\d+\]/g, '')
    .replace(/[¹²³⁴⁵⁶⁷⁸⁹]/g, '')
    .replace(/\s*https?:\/\/[^\s)\]]+/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * Names each source by its category from a citation_sources map (citation
 * url -> e.g. "External research: News Mentions"), sent on insights and on
 * account/personal signals. The citation badge's tooltip shows that name
 * above the link. URLs match even if only one side has a trailing slash.
 */
export function labelSources(
  sources: CitationSource[],
  labels: Record<string, string> | null | undefined
): CitationSource[] {
  if (!labels) return sources;
  return sources.map((s) => {
    const bare = s.url.replace(/\/+$/, '');
    const label = labels[s.url] ?? labels[bare] ?? labels[`${bare}/`];
    return label ? { ...s, title: label } : s;
  });
}
