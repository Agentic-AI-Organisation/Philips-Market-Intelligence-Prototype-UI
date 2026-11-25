/**
 * Canned-but-account-aware answers for POST /query. The question is matched
 * to one or more intents by keyword; the answer is composed from the same
 * profile facts the research output is built from, with numbered [n]
 * citations and sources in chatquery-api's SourceItem shape.
 *
 * HCA (Acc_001) first tries the real UI's own canned answers
 * (src/utils/mockChatResponses.ts) so those stay in use.
 */

import type { ChatSource } from '~/api/client';
import { getMockChatResponse } from '~/utils/mockChatResponses';

import { profileFor, type AccountProfile, type DatedFact } from './accounts';
import { RESEARCH_AREAS, areaTopics } from './research';

export interface CannedAnswer {
  answer: string;
  sources: ChatSource[];
}

type Intent =
  | 'footprint'
  | 'leadership'
  | 'growth'
  | 'technology'
  | 'tenders'
  | 'news'
  | 'briefing';

const INTENT_KEYWORDS: [Intent, string[]][] = [
  ['footprint', ['hospital', 'bed', 'footprint', 'facility', 'facilities', 'site', 'location', 'size', 'workforce', 'employee', 'staff', 'headcount', 'revenue', 'financial']],
  ['leadership', ['leader', 'executive', 'ceo', 'cmo', 'cio', 'cno', 'cfo', 'coo', 'c-suite', 'appoint', 'hire', 'board', 'who runs']],
  ['growth', ['growth', 'expan', 'acqui', 'merger', 'merge', 'construction', 'build', 'capital', 'project', 'strategy', 'plan']],
  ['technology', ['vendor', 'ehr', 'epic', 'cerner', 'technology', 'tech', 'imaging', 'competitor', 'partner', ' it ', 'digital', ' ai ']],
  ['tenders', ['tender', 'rfp', 'procurement', 'bid', 'opportunit', 'buy', 'purchas']],
  ['news', ['news', 'recent', 'latest', 'award', 'recogni', '2025', '2026', 'happened', 'update']],
  ['briefing', ['brief', 'summary', 'summar', 'overview', 'pre-call', 'snapshot', 'everything', 'tell me about', 'qbr']],
];

function detectIntents(query: string): Intent[] {
  const q = ` ${query.toLowerCase().replace(/[^a-z0-9&-]+/g, ' ')} `;
  const hits = INTENT_KEYWORDS.filter(([, words]) => words.some((w) => q.includes(w))).map(([i]) => i);
  const specific = hits.filter((i) => i !== 'briefing');
  // Nothing specific, or a broad "cover everything" ask -> the briefing.
  if (specific.length === 0 || specific.length >= 4) return ['briefing'];
  return specific.slice(0, 3);
}

interface SourcedFact {
  fact: DatedFact;
  areaId: string;
  topic: string;
}

function factsFor(p: AccountProfile, areaId: string, topics?: string[]): SourcedFact[] {
  return areaTopics(p, areaId)
    .filter((t) => !topics || topics.includes(t.topic))
    .flatMap(({ topic, facts }) => facts.map((fact) => ({ fact, areaId, topic })));
}

function recency(date: string): string {
  const months = (Date.UTC(2026, 10, 25) - Date.parse(date)) / (30 * 86_400_000);
  if (Number.isNaN(months)) return 'unknown';
  if (months <= 6) return 'within_6_months';
  if (months <= 12) return 'within_12_months';
  return 'within_24_months';
}

class SourceBook {
  readonly sources: ChatSource[] = [];
  private byTitle = new Map<string, number>();

  cite(sf: SourcedFact): string {
    const existing = this.byTitle.get(sf.fact.title);
    if (existing) return `[${existing}]`;
    const index = this.sources.length + 1;
    this.byTitle.set(sf.fact.title, index);
    this.sources.push({
      index,
      title: sf.fact.title,
      citations: [{ url: sf.fact.url, date: sf.fact.date, source: sf.fact.source }],
      url: null,
      research_group:
        RESEARCH_AREAS.find((a) => a.research_group_id === sf.areaId)?.name ?? sf.areaId,
      sub_requirement: sf.topic,
      recency: recency(sf.fact.date),
    });
    return `[${index}]`;
  }
}

function fmt(n: number) {
  return n.toLocaleString('en-US');
}

function monthYear(date: string) {
  const t = Date.parse(date);
  return Number.isNaN(t)
    ? date
    : new Date(t).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function bullet(sf: SourcedFact, book: SourceBook): string {
  return `- **${sf.fact.title}** (${monthYear(sf.fact.date)}) — ${sf.fact.details} ${book.cite(sf)}`;
}

function section(p: AccountProfile, intent: Intent, book: SourceBook): string {
  switch (intent) {
    case 'footprint': {
      const facts = factsFor(p, 'RG_002', ['organizational_footprint', 'financial_profile']);
      const [hosp, amb, wf, rev] = facts;
      const rows = [
        `| Metric | Value |`,
        `| --- | --- |`,
        `| Hospitals | ${fmt(p.hospitals)} ${hosp ? book.cite(hosp) : ''} |`,
        `| Licensed beds | ${fmt(p.beds)} |`,
        `| Ambulatory / outpatient sites | ~${fmt(p.ambulatorySites)} ${amb ? book.cite(amb) : ''} |`,
        `| Workforce | ~${fmt(p.workforce)} ${wf ? book.cite(wf) : ''} |`,
        `| Operating revenue | ${p.revenue} ${rev ? book.cite(rev) : ''} |`,
      ];
      return `### Footprint\n${p.name} operates across ${p.footprint}.\n\n${rows.join('\n')}`;
    }
    case 'leadership': {
      const facts = factsFor(p, 'RG_001', ['leadership_changes']);
      if (facts.length === 0) return `### Leadership\nNo C-suite changes were found for ${p.short} in the last 12 months.`;
      return `### Leadership changes\n${facts.map((f) => bullet(f, book)).join('\n')}\n\nNew executives typically revisit vendor relationships within their first 6–12 months — a good moment to re-engage.`;
    }
    case 'growth': {
      const facts = factsFor(p, 'RG_003');
      if (facts.length === 0) return `### Growth\nNo growth or corporate events were found for ${p.short}.`;
      return `### Growth & corporate events\n${facts.slice(0, 4).map((f) => bullet(f, book)).join('\n')}`;
    }
    case 'technology': {
      const facts = [
        ...factsFor(p, 'RG_004', ['technology_vendor_landscape']),
        ...factsFor(p, 'RG_003', ['partnerships_alliances']),
      ];
      return `### Technology & vendor landscape\n${facts.slice(0, 4).map((f) => bullet(f, book)).join('\n')}`;
    }
    case 'tenders': {
      const facts = [
        ...factsFor(p, 'RG_001', ['procurement_and_tenders']),
        ...factsFor(p, 'RG_003', ['capital_projects']),
      ];
      if (facts.length === 0) return `### Procurement\nNo open tenders were found for ${p.short}.`;
      return `### Procurement & opportunities\n${facts.map((f) => bullet(f, book)).join('\n')}`;
    }
    case 'news': {
      const facts = factsFor(p, 'RG_001').sort((a, b) => (a.fact.date < b.fact.date ? 1 : -1));
      return `### Recent news\n${facts.slice(0, 4).map((f) => bullet(f, book)).join('\n')}`;
    }
    case 'briefing':
    default: {
      const overview = factsFor(p, 'RG_002', ['hospital_overview'])[0];
      const picks = [
        factsFor(p, 'RG_001', ['leadership_changes'])[0],
        factsFor(p, 'RG_003', ['mergers_acquisitions'])[0] ?? factsFor(p, 'RG_003', ['strategy_transformation_themes'])[0],
        factsFor(p, 'RG_003', ['capital_projects'])[0],
        factsFor(p, 'RG_001', ['procurement_and_tenders'])[0],
      ].filter((x): x is SourcedFact => Boolean(x));
      return [
        `### At a glance`,
        `${p.overview} ${overview ? book.cite(overview) : ''}`,
        '',
        `- **Scale:** ${fmt(p.hospitals)} hospital${p.hospitals === 1 ? '' : 's'}, ${fmt(p.beds)} beds, ~${fmt(p.workforce)} staff, ${p.revenue} revenue`,
        `- **Core platform:** ${p.ehr}`,
        '',
        `### What's changed recently`,
        ...picks.map((f) => bullet(f, book)),
      ].join('\n');
    }
  }
}

const INTRO: Record<Intent, (p: AccountProfile) => string> = {
  footprint: (p) => `Here's the footprint picture for **${p.name}** based on the latest research.`,
  leadership: (p) => `Here are the recent leadership changes at **${p.name}**.`,
  growth: (p) => `**${p.name}** shows the following growth and corporate activity.`,
  technology: (p) => `Here's what we know about **${p.name}**'s technology and vendor landscape.`,
  tenders: (p) => `These are the procurement signals and buying opportunities found for **${p.name}**.`,
  news: (p) => `Here are the most recent notable developments at **${p.name}**.`,
  briefing: (p) => `Here's a skimmable briefing on **${p.name}**.`,
};

export function answerFor(accountId: string, query: string): CannedAnswer {
  if (accountId === 'Acc_001') {
    const canned = getMockChatResponse(query);
    if (canned.sources.length > 0) {
      return { answer: canned.answer, sources: canned.sources };
    }
  }
  const p = profileFor(accountId);
  if (!p) {
    return {
      answer:
        "I couldn't find any research for this account yet. Try running research for it first, or pick another account.",
      sources: [],
    };
  }
  const intents = detectIntents(query);
  const book = new SourceBook();
  const sections = intents.map((i) => section(p, i, book));
  const answer = [INTRO[intents[0]](p), '', ...sections.flatMap((s) => [s, ''])]
    .join('\n')
    .replace(/ +\|/g, ' |')
    .trim();
  return { answer, sources: book.sources };
}

/** Short title for a chat's first question (chatquery-api caps at 60). */
export function titleFor(query: string, accountId: string): string {
  const p = profileFor(accountId);
  const intents = detectIntents(query);
  const label: Record<Intent, string> = {
    footprint: 'footprint & scale',
    leadership: 'leadership changes',
    growth: 'growth & expansion',
    technology: 'technology landscape',
    tenders: 'procurement opportunities',
    news: 'recent news',
    briefing: 'account briefing',
  };
  const base = p ? `${p.short} ${label[intents[0]]}` : query.trim();
  const title = base.charAt(0).toUpperCase() + base.slice(1);
  return title.length > 60 ? `${title.slice(0, 57)}…` : title;
}
