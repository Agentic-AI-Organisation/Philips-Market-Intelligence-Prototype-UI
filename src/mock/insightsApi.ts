/**
 * research-api Home insights: GET /insights (the signals already sent to the
 * signed-in user, paged), GET /insights/{id} and
 * POST /insights/{id}/deep-dive-query. Built from the prototype's account
 * research, so every insight opens a real prototype account.
 */

import { INSIGHTS_MAX_LIMIT, type InsightItem } from '~/api/insights';

import { NAMED_ACCOUNT_IDS, profileFor } from './data/accounts';
import { catalog, factFor } from './data/signals';
import { buildDeepDiveQuery } from './deepDive';
import { notFound, reply, route } from './server';
import { queryInt, queryOne } from './util';

/** research-api's default page size for GET /insights. */
const DEFAULT_LIMIT = 100;
const HOUR = 3_600_000;

/** "How this affects Philips" for each standard signal. */
const IMPLICATIONS: Record<string, string> = {
  'C-Suite Change':
    'New executives usually review vendor relationships in their first months. Philips should ask for an introduction and bring uptime and total-cost evidence to the first meeting.',
  'New Acquisition':
    'Acquired hospitals tend to be standardized onto the buyer’s platforms. Philips should map the installed base at the new sites and position a fleet-wide service agreement.',
  'New Construction Site':
    'New facilities are equipped one to two years before opening. Philips should get onto the equipment planning shortlist while specifications are still open.',
  'Tenders & RFPs':
    'An open procurement round is a direct opportunity. Philips should confirm the deadline and the evaluation criteria with the account team this week.',
  'Technology Partnership':
    'A new technology partner can lock in interoperability choices. Philips should check where its monitoring and informatics fit next to the partner’s platform.',
  'Leadership Changes':
    'Changes below the C-suite shift who drives clinical and IT decisions. Philips should update its stakeholder map and meet the new department heads.',
};

function buildInsights(): InsightItem[] {
  const rows: Omit<InsightItem, 'id' | 'sent_at'>[] = [];
  const facts: string[] = [];
  for (const accountId of NAMED_ACCOUNT_IDS) {
    const p = profileFor(accountId);
    if (!p) continue;
    for (const c of catalog.filter((row) => row.is_active)) {
      const fact = factFor(p, c.signal_title);
      if (!fact) continue;
      const cite = `[1](${fact.url})`;
      rows.push({
        account_id: accountId,
        hospital_name: p.name,
        has_logo: false,
        signal_title: c.signal_title,
        headline: fact.title.replace(/\.$/, ''),
        message: `${fact.details} ${cite}`,
        implication: IMPLICATIONS[c.signal_title] ?? null,
        citation_sources: { [fact.url]: `External research: ${fact.source}` },
        signal_prompt: c.signal_prompt,
      });
      facts.push(fact.date);
    }
  }
  // The newest research was sent most recently; one roughly every 30 hours,
  // so the 7/30/90-day filters on Home all have something to show.
  const order = rows
    .map((row, i) => ({ row, date: facts[i] }))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const now = Date.now();
  return order.map(({ row }, i) => ({
    ...row,
    id: 5000 + i,
    sent_at: new Date(now - (2 + i * 30) * HOUR).toISOString(),
  }));
}

let cache: InsightItem[] | null = null;
const insights = () => (cache ??= buildInsights());

function findInsight(id: string): InsightItem {
  const item = insights().find((i) => String(i.id) === id);
  if (!item) throw notFound('Insight not found');
  return item;
}

route('research', 'GET', '/insights', (req) => {
  const limit = queryInt(req, 'limit', DEFAULT_LIMIT);
  const offset = Math.max(0, queryInt(req, 'offset', 0));
  if (limit < 1 || limit > INSIGHTS_MAX_LIMIT) {
    return reply(422, {
      detail: [
        {
          loc: ['query', 'limit'],
          msg: `Input should be less than or equal to ${INSIGHTS_MAX_LIMIT}`,
          type: 'less_than_equal',
        },
      ],
    });
  }
  const asc = queryOne(req, 'sort') === 'asc';
  const sorted = [...insights()].sort((a, b) =>
    asc ? a.sent_at.localeCompare(b.sent_at) : b.sent_at.localeCompare(a.sent_at)
  );
  return {
    items: sorted.slice(offset, offset + limit),
    total: sorted.length,
    limit,
    offset,
  };
});

route('research', 'GET', '/insights/:id', (req) => findInsight(req.params.id));

route('research', 'POST', '/insights/:id/deep-dive-query', (req) => {
  const item = findInsight(req.params.id);
  return {
    query: buildDeepDiveQuery({
      accountName: item.hospital_name,
      title: item.headline ?? item.signal_title,
      signalPrompt: item.signal_prompt,
      summary: item.message,
      implication: item.implication,
      tags: [...new Set(Object.values(item.citation_sources ?? {}))],
    }),
  };
});
