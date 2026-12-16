import { ApiError } from '~/api/client';
import type {
  InsightItem,
  InsightsPage,
  InsightsService,
} from '~/api/insights';
import { INSIGHTS_MAX_LIMIT, insightTitle } from '~/api/insights';

/**
 * LOCAL-DEV-ONLY mock of GET /insights and GET /insights/{id} — same contract
 * as the real research-api (see src/api/insights.ts). Only used when
 * isHomeMockEnabled() is true: on localhost HOME_MOCK_DEFAULT decides, and
 * `?mock=on` / `?mock=off` in the URL (e.g.
 * http://localhost:5180/#/home?mock=on) overrides it for that page load.
 * Every deployed host always uses the real API.
 *
 * Messages deliberately mix the citation shapes the LLM produces, so the
 * Home page's citation badges can be checked without real data.
 */

/** Mimics the backend's configurable default page size. */
const MOCK_DEFAULT_LIMIT = 10;
const LATENCY_MS = 300;

export function readParam(name: string, loc: Location): string | null {
  const fromSearch = new URLSearchParams(loc.search).get(name);
  if (fromSearch !== null) return fromSearch;
  const q = loc.hash.indexOf('?');
  return q >= 0 ? new URLSearchParams(loc.hash.slice(q + 1)).get(name) : null;
}

/** Local-dev default: true = sample data on localhost, false = real API. */
export const HOME_MOCK_DEFAULT = false;

export function isHomeMockEnabled(loc: Location = window.location): boolean {
  if (loc.hostname !== 'localhost' && loc.hostname !== '127.0.0.1') {
    return false;
  }
  const param = readParam('mock', loc);
  if (param === 'on') return true;
  if (param === 'off') return false;
  return HOME_MOCK_DEFAULT;
}

const HOUR = 60 * 60 * 1000;
const ago = (hours: number) =>
  new Date(Date.now() - hours * HOUR).toISOString();

const SEED: Omit<InsightItem, 'id' | 'sent_at'>[] = [
  {
    account_id: 'mock-resmed',
    hospital_name: 'ResMed',
    has_logo: false,
    signal_title: 'strategic initiatives',
    headline: 'ResMed sharpened strategy around AI, diagnostics, and home care',
    message:
      'ResMed’s recent strategic initiatives center on AI-enabled personalization, expansion of its home-based digital health ecosystem, and portfolio reshaping around sleep health [1](https://investor.resmed.com/news-releases/2025-strategy). Public disclosures highlight Smart Comfort as an AI-enabled personalization initiative [2](https://www.resmed.com/en-us/news/smart-comfort/). ResMed also acquired VirtuOx to strengthen at-home diagnostics [3](https://www.fiercehealthcare.com/medtech/resmed-virtuox) and divested MatrixCare [1](https://investor.resmed.com/news-releases/2025-strategy).',
  },
  {
    account_id: 'mock-colsanitas',
    hospital_name: 'CLINICA COLSANITAS SA',
    has_logo: false,
    signal_title: 'strategic initiatives',
    headline:
      'Account initiatives emphasize digital transformation, relationships and Azurion positioning',
    message:
      'The account’s strategic initiatives include C-suite relationship development, a technology and digital transformation agenda, and post-sales service model positioning (https://www.colsanitas.com/noticias/transformacion-digital). Azurion is positioned as the preferred interventional platform.\n\nSources:\n1. https://www.colsanitas.com/noticias/transformacion-digital\n2. https://www.portafolio.co/negocios/colsanitas-inversion-2025',
  },
  {
    account_id: 'mock-rotech',
    hospital_name: 'Rotech Attn: A/P Dept Post Filing',
    has_logo: false,
    signal_title: 'strategic initiatives',
    headline:
      'Digital transformation, connected care, and acquisition-led growth',
    message:
      'Rotech’s publicly described strategic initiatives center on three themes: digital self-service and paperless workflow modernization¹, value-based connected care², and acquisition-led growth in respiratory services¹.\n\nReferences: https://ir.rotech.com/news/2025-q3 https://www.hmenews.com/articles/rotech-connected-care',
  },
  {
    account_id: 'mock-bayamon',
    hospital_name: 'Bayamon Medical Center',
    has_logo: false,
    signal_title: 'renewals',
    headline: '2026–2027 renewal program and HPM entry shape initiatives',
    message:
      'The strategic initiatives are a 2026–2027 integrated installed-base renewal program, consolidation of Philips as the preferred technology partner in DI, and an HPM entry strategy. See https://www.bayamonmedicalcenter.com/news for the board announcement.',
  },
  {
    account_id: 'mock-imed',
    hospital_name: 'I-Med Radiology Network Limited',
    has_logo: false,
    signal_title: 'strategic initiatives',
    headline:
      'Philips initiatives span CT, MRI, ultrasound and enterprise engagement',
    message:
      'The strategic initiatives for this account include relationship-building programs, modality-specific growth plans [1], and broader partnership positioning [2].\n\nSources: i-med.com.au/news, healthcareitnews.com/news/anz/i-med-enterprise-imaging',
  },
  {
    account_id: 'mock-uhb',
    hospital_name: 'UNIVERSITY HOSPITALS BIRMINGHAM NHS FOUNDATION TRUST',
    has_logo: false,
    signal_title: 'strategic initiatives',
    headline: 'Philips initiatives focus on IB growth and MES positioning',
    message:
      'The strategic initiatives recorded for this account are Growing IB, Be Vendor of Choice for Cath Lab MES, Be Vendor of Choice for Radiology MES, and Be Clinical Choice for Patient Monitoring. No external sources were cited for this update.',
  },
  {
    account_id: 'mock-villamaria',
    hospital_name: 'IT-GRUPPO VILLA MARIA',
    has_logo: false,
    signal_title: 'leadership changes',
    headline: null,
    message:
      'A new Chief Medical Officer was appointed in October [1](https://www.gvmnet.it/news/nomina-direttore-sanitario), with a mandate to standardize imaging equipment across the group’s hospitals [2](https://www.quotidianosanita.it/gvm-imaging).',
    implication:
      'An imaging standardization mandate opens a group-wide tender; Philips should engage the new CMO early [2](https://www.quotidianosanita.it/gvm-imaging).',
    citation_sources: {
      'https://www.gvmnet.it/news/nomina-direttore-sanitario':
        'External research: News',
      'https://www.quotidianosanita.it/gvm-imaging': 'External research: News',
    },
  },
];

/** 23 rows (seed repeated) so pagination is visible at the default size. */
const ROWS: InsightItem[] = Array.from({ length: 23 }, (_, i) => ({
  ...SEED[i % SEED.length],
  id: 1000 + i,
  sent_at: ago(2 + i * 9),
}));

const delay = () => new Promise((r) => setTimeout(r, LATENCY_MS));

export const mockInsightsApi: InsightsService = {
  maxLimit: INSIGHTS_MAX_LIMIT,
  list: async ({ limit, offset, sort }): Promise<InsightsPage> => {
    await delay();
    const size = Math.min(limit ?? MOCK_DEFAULT_LIMIT, INSIGHTS_MAX_LIMIT);
    const sorted = [...ROWS].sort((a, b) =>
      sort === 'asc'
        ? a.sent_at.localeCompare(b.sent_at)
        : b.sent_at.localeCompare(a.sent_at)
    );
    return {
      items: sorted.slice(offset, offset + size),
      total: sorted.length,
      limit: size,
      offset,
    };
  },
  get: async (insightId) => {
    await delay();
    const row = ROWS.find((r) => r.id === insightId);
    if (!row) throw new ApiError(404, 'Insight not found');
    return row;
  },
  deepDiveQuery: async (insightId) => {
    await delay();
    const row = ROWS.find((r) => r.id === insightId);
    if (!row) throw new ApiError(404, 'Insight not found');
    return `Deep dive into this ${row.signal_title} insight for ${row.hospital_name}: ${insightTitle(row)}. What does it mean for Philips, and what should the account team do next?`;
  },
};
