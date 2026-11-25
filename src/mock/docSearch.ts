/**
 * Keyword retrieval over document text: the mock's stand-in for the real
 * chunk search. Good enough to answer from the actual content of a file the
 * user uploads or attaches during a demo.
 */

const STOP_WORDS = new Set(
  (
    'a an and are as at be been but by can could did do does for from had has have how i if in into is it its ' +
    'me my of on or our out so than that the their them then there these they this those to up us was we were ' +
    'what when where which who why will with would you your about any all also give tell show please there ' +
    'account accounts document documents file files attached attachment uploaded upload say says said ' +
    'according based find found know list summarize summarise summary overview latest recent new'
  ).split(' ')
);

function stem(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && word.endsWith('es') && !word.endsWith('ses')) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

/** Distinct, stemmed content words of a text. */
export function terms(text: string): string[] {
  const words = text.toLowerCase().match(/[a-z0-9][a-z0-9&'-]*/g) ?? [];
  const out = new Set<string>();
  for (const w of words) {
    const word = w.replace(/'s$/, '');
    if (word.length < 2 || STOP_WORDS.has(word)) continue;
    if (word.length < 3 && !/\d/.test(word) && !['ct', 'mr', 'ai', 'it'].includes(word)) continue;
    out.add(stem(word));
  }
  return [...out];
}

/** Sentences (or short lines such as table rows / bullets) of a text. */
export function sentences(text: string): string[] {
  return text
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[.!?])\s+(?=[A-Z0-9“"(])/))
    .map((s) => s.replace(/^[-*•]\s*/, '').replace(/^#+\s*/, '').trim())
    .filter((s) => s.length >= 12);
}

export interface ScoredSentence {
  text: string;
  score: number;
  position: number;
}

/** Sentences ranked by how many query terms they contain. */
export function rankSentences(text: string, queryTerms: string[]): ScoredSentence[] {
  if (queryTerms.length === 0) return [];
  const wanted = new Set(queryTerms);
  return sentences(text)
    .map((s, position) => {
      const score = terms(s).filter((t) => wanted.has(t)).length;
      return { text: s, score, position };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.position - b.position);
}

/** First few sentences, used for "summarize this file" questions. */
export function leadSentences(text: string, count: number): string[] {
  return sentences(text).slice(0, count);
}

export function isSummaryQuestion(query: string): boolean {
  return /\b(summari[sz]e|summary|overview|what is (this|the) (file|document|attachment)|what('s| is) in (this|the|it)|about this|key points|tl;?dr)\b/i.test(
    query
  );
}

export function mentionsFiles(query: string): boolean {
  return /\b(document|documents|doc|docs|file|files|attachment|attached|uploaded|upload|pdf|deck|spreadsheet|contract|proposal|playbook|battlecard|notes)\b/i.test(
    query
  );
}

export function isListQuestion(query: string): boolean {
  return /\b(what|which|list|show)\b.*\b(documents|docs|files)\b.*\b(have|available|uploaded|there|use|can)\b|\b(list|show)( me)?( all)?( the| my| our)? (documents|docs|files)\b/i.test(
    query
  );
}
