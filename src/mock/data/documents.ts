/**
 * Document store for the mock backend: account and organization documents,
 * the signed-in user's on/off choice for organization documents, and chat
 * attachments. Seeded with synthetic sample files.
 *
 * Smart columns: account documents feed custom smart columns; organization
 * documents feed standard smart columns (never custom ones). A document
 * feeds columns only from the first refresh after it was enabled (`sc_from`)
 * and stops at the first refresh after it was disabled or deleted (`sc_to`).
 * The per-user switch on organization documents affects chat only.
 */

import type {
  AccountDocument,
  DocumentFeature,
  DocumentScope,
  DocumentVisibility,
} from '~/api/documents';
import { PROTOTYPE_USER } from '~/prototype/roles';

import { makePdf } from '../pdf';
import { CURRENT_USER } from '../util';
import { catalog, personalColumns } from './signals';

export interface StoredDocument {
  id: string;
  scope: DocumentScope;
  account_id: string | null;
  name: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  visibility: DocumentVisibility;
  use_in: DocumentFeature[];
  instructions: string | null;
  /** Processing until this time (ms). */
  ready_at: number;
  failed_reason: string | null;
  owner_id: string;
  owner_name: string;
  created_at: string;
  updated_at: string;
  /** Extracted text; null when it couldn't be read. */
  text: string | null;
  /** Uploaded file, or a generator for seeded samples. */
  file: Blob | (() => Blob) | null;
  /** Smart-column window (ms): used by refreshes in [sc_from, sc_to). */
  sc_from: number | null;
  sc_to: number | null;
  deleted_at: number | null;
}

export interface StoredAttachment {
  attachment_id: string;
  account_id: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  text: string | null;
  file: Blob;
}

const DAY = 86_400_000;
const OTHERS = {
  priya: { id: 'priya.menon@philips.com', name: 'Menon, Priya' },
  daniel: { id: 'daniel.brooks@philips.com', name: 'Brooks, Daniel' },
  laura: { id: 'laura.kim@philips.com', name: 'Kim, Laura' },
  me: { id: CURRENT_USER, name: PROTOTYPE_USER.name },
};

/** Seeded smart-column windows start before every seeded column refresh. */
const SEEDED_SC_FROM = Date.UTC(2026, 8, 20);
const FOOTER = 'Synthetic sample document for the Account Intelligence prototype';

interface Seed {
  id: string;
  scope: DocumentScope;
  account_id: string | null;
  name: string;
  ext: 'pdf' | 'txt' | 'csv';
  size_kb: number;
  visibility: DocumentVisibility;
  use_in: DocumentFeature[];
  instructions?: string;
  owner: { id: string; name: string };
  days_ago: number;
  failed?: string;
  text: string;
}

const SEEDS: Seed[] = [
  {
    id: 'doc-hca-plan',
    scope: 'account',
    account_id: 'Acc_001',
    name: 'HCA – FY27 Account Plan',
    ext: 'pdf',
    size_kb: 1840,
    visibility: 'private',
    use_in: ['chat', 'smart_columns'],
    instructions: 'Use for questions about our FY27 targets, priorities and the imaging refresh.',
    owner: OTHERS.me,
    days_ago: 18,
    text: [
      '## Summary',
      'This account plan covers HCA Healthcare for fiscal year 2027.',
      'Our FY27 bookings target for HCA is $42M, up 12% on FY26, with imaging and patient monitoring as the two growth areas.',
      '## Priorities',
      'HCA intends to replace six CT scanners and two MR systems at its Nashville campuses within the next 18 months, funded from the FY27 capital plan.',
      'The TriStar division is evaluating ultrasound fleet standardization across 14 hospitals, with a decision expected in Q2 2027.',
      'The patient monitoring agreement for the Florida division is due for renewal in March 2027 and covers 2,300 beds.',
      '## Competitive situation',
      'Siemens Healthineers renewed the MR service agreement at TriStar Centennial in 2025; it runs through 2028.',
      'GE HealthCare is piloting an AI ultrasound workflow at two Florida hospitals.',
      '## Relationships',
      'The CIO, Marcus Hale, sponsors the enterprise imaging consolidation and prefers vendor-neutral archives.',
      'The next executive briefing is planned for January 2027 in Nashville.',
      '## Risks',
      'Budget pressure from labor costs may push the MR replacement into FY28.',
    ].join('\n'),
  },
  {
    id: 'doc-hca-mpa',
    scope: 'account',
    account_id: 'Acc_001',
    name: 'HCA Master Purchase Agreement 2026',
    ext: 'pdf',
    size_kb: 3260,
    visibility: 'public',
    use_in: ['chat'],
    instructions: 'Use for contract terms, pricing tiers and renewal dates.',
    owner: OTHERS.priya,
    days_ago: 40,
    text: [
      '## Agreement',
      'This Master Purchase Agreement between Philips and HCA Healthcare was signed on 3 February 2026 and runs for five years, until 2 February 2031.',
      '## Pricing',
      'Imaging systems receive a 14% discount off list price, patient monitoring receives 11% and enterprise informatics software receives 9%.',
      'Volume rebates of 2% apply once annual purchases exceed $25M.',
      '## Terms',
      'Either party must give 180 days written notice before the renewal date to renegotiate pricing.',
      'Service response time for critical imaging systems is 4 hours on site.',
      'Payment terms are net 60 days from invoice.',
    ].join('\n'),
  },
  {
    id: 'doc-hca-notes',
    scope: 'account',
    account_id: 'Acc_001',
    name: 'CIO meeting notes – 12 Nov',
    ext: 'txt',
    size_kb: 3,
    visibility: 'private',
    use_in: ['chat'],
    owner: OTHERS.me,
    days_ago: 13,
    text: [
      'CIO call - 12 Nov 2026',
      'Attendees: Marcus Hale (CIO), Dana Ortiz (VP Imaging) and our account team.',
      'Marcus confirmed the enterprise imaging consolidation will go to the board in February 2027.',
      'They want a single vendor-neutral archive across all divisions by the end of 2028.',
      'Dana raised concerns about CT downtime during the replacement program, so they need a phased rollout plan.',
      'Action: send a reference architecture and two customer references by 1 December.',
    ].join('\n'),
  },
  {
    id: 'doc-hca-scan',
    scope: 'account',
    account_id: 'Acc_001',
    name: 'Scanned signature pages',
    ext: 'pdf',
    size_kb: 7420,
    visibility: 'public',
    use_in: ['chat'],
    owner: OTHERS.daniel,
    days_ago: 6,
    failed:
      "We couldn't read any text in this file. It may be a scanned image or password-protected. Upload a searchable PDF instead.",
    text: '',
  },
  {
    id: 'doc-mayo-proposal',
    scope: 'account',
    account_id: 'Acc_010',
    name: 'Mayo Clinic – Enterprise Imaging Proposal',
    ext: 'pdf',
    size_kb: 5120,
    visibility: 'public',
    use_in: ['chat', 'smart_columns'],
    instructions: 'Use when discussing the enterprise imaging opportunity or the proposal timeline.',
    owner: OTHERS.laura,
    days_ago: 25,
    text: [
      '## Proposal',
      'Philips proposed an enterprise imaging platform for Mayo Clinic covering radiology, cardiology and pathology across the Rochester, Arizona and Florida campuses.',
      'The proposal includes replacing 4 MR systems and 3 CT scanners in Rochester over the next 18 months.',
      '## Commercials',
      'The total proposal value is $68M over seven years, including service.',
      '## Timeline',
      "Mayo's evaluation committee will shortlist vendors in January 2027 and award the contract in April 2027.",
      '## Competition',
      'Siemens Healthineers and GE HealthCare were also invited to bid; Canon Medical declined.',
    ].join('\n'),
  },
  {
    id: 'doc-sanford-quote',
    scope: 'account',
    account_id: 'Acc_002',
    name: 'Sanford – Q4 quote lines',
    ext: 'csv',
    size_kb: 2,
    visibility: 'private',
    use_in: ['chat'],
    owner: OTHERS.me,
    days_ago: 9,
    text: [
      'Item,Quantity,Unit price (USD),Discount,Status',
      'EPIQ Elite ultrasound,6,182000,12%,Quoted',
      'IntelliVue MX750 patient monitor,40,21000,10%,Negotiating',
      'Incisive CT 128,1,1150000,14%,Awaiting budget approval',
    ].join('\n'),
  },
  {
    id: 'doc-org-portfolio',
    scope: 'organization',
    account_id: null,
    name: 'Philips Product Portfolio 2026',
    ext: 'pdf',
    size_kb: 9800,
    visibility: 'public',
    use_in: ['chat', 'smart_columns'],
    instructions: "Use when recommending Philips products or matching an account's needs to solutions.",
    owner: OTHERS.laura,
    days_ago: 60,
    text: [
      '## Imaging',
      'Philips CT systems include the Incisive and Spectral CT families; Spectral CT provides spectral data on every scan.',
      'Philips MR systems with BlueSeal helium-free magnets remove the need for helium refills.',
      '## Ultrasound',
      'EPIQ and Affiniti ultrasound systems cover general imaging, cardiology and point of care.',
      '## Monitoring',
      'IntelliVue patient monitors and the Capsule device integration platform support enterprise patient monitoring.',
      '## Informatics',
      'Philips enterprise imaging includes a vendor-neutral archive, a diagnostic viewer and AI workflow orchestration.',
    ].join('\n'),
  },
  {
    id: 'doc-org-battlecard',
    scope: 'organization',
    account_id: null,
    name: 'Competitive Battlecard – Imaging',
    ext: 'pdf',
    size_kb: 2210,
    visibility: 'public',
    use_in: ['chat', 'smart_columns'],
    instructions:
      'Use for competitor comparisons against GE HealthCare, Siemens Healthineers and Canon Medical.',
    owner: OTHERS.laura,
    days_ago: 45,
    text: [
      '## How to position',
      'Against Siemens Healthineers, lead with helium-free MR operations and lower total cost of ownership.',
      'Against GE HealthCare, lead with Spectral CT image quality and the enterprise imaging workflow.',
      'Against Canon Medical, lead with service coverage and enterprise informatics integration.',
      '## Account notes',
      'At Mayo Clinic, Siemens Healthineers holds the MR service contract for the Rochester campus through 2027.',
      'At Sanford Health, GE HealthCare won the 2025 ultrasound refresh for the Fargo region.',
      'At HCA Healthcare, Canon Medical is piloting CT systems in two TriStar hospitals.',
    ].join('\n'),
  },
  {
    id: 'doc-org-tenders',
    scope: 'organization',
    account_id: null,
    name: 'Key Account Tender Calendar 2027',
    ext: 'pdf',
    size_kb: 640,
    visibility: 'public',
    use_in: ['chat', 'smart_columns'],
    instructions: 'Use for questions about upcoming tenders, RFPs and procurement deadlines at key accounts.',
    owner: OTHERS.laura,
    days_ago: 20,
    text: [
      '## Upcoming tenders',
      'Mayo Clinic: the enterprise imaging tender for the Rochester campus closes in April 2027.',
      'HCA Healthcare: an RFP for patient monitoring across the Florida division is expected in Q2 2027.',
      'Sanford Health: a procurement notice for six ultrasound systems was published in November 2026.',
      'Baylor Scott & White Health: the cardiology information system tender was awarded to a competitor in October 2026.',
      'CommonSpirit Health: an open tender for interventional X-ray equipment runs until March 2027.',
    ].join('\n'),
  },
  {
    id: 'doc-org-playbook',
    scope: 'organization',
    account_id: null,
    name: 'Enterprise Sales Playbook',
    ext: 'pdf',
    size_kb: 1350,
    visibility: 'public',
    use_in: ['chat'],
    owner: OTHERS.me,
    days_ago: 70,
    text: [
      '## Discovery',
      'Start every enterprise opportunity with a discovery workshop covering clinical, IT and financial stakeholders.',
      '## Qualification',
      'Qualify opportunities on budget, decision process, timeline and competitive situation before proposing.',
      '## Proposals',
      'Executive proposals should lead with outcomes, a phased plan and a total cost of ownership view.',
    ].join('\n'),
  },
];

const CONTENT_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  txt: 'text/plain',
  csv: 'text/csv',
};

function seedFile(seed: Seed): () => Blob {
  if (seed.ext === 'pdf') return () => makePdf(seed.name, seed.text || ' ', FOOTER);
  return () => new Blob([seed.text], { type: CONTENT_TYPES[seed.ext] });
}

export const documents: StoredDocument[] = SEEDS.map((seed) => {
  const created = Date.now() - seed.days_ago * DAY;
  return {
    id: seed.id,
    scope: seed.scope,
    account_id: seed.account_id,
    name: seed.name,
    file_name: `${seed.name.replace(/[–:]/g, '-').replace(/\s+/g, ' ')}.${seed.ext}`,
    content_type: CONTENT_TYPES[seed.ext],
    size_bytes: seed.size_kb * 1024,
    visibility: seed.visibility,
    use_in: seed.use_in,
    instructions: seed.instructions ?? null,
    ready_at: Math.min(created, SEEDED_SC_FROM),
    failed_reason: seed.failed ?? null,
    owner_id: seed.owner.id,
    owner_name: seed.owner.name,
    created_at: new Date(created).toISOString(),
    updated_at: new Date(created).toISOString(),
    text: seed.failed ? null : seed.text,
    file: seedFile(seed),
    sc_from: seed.use_in.includes('smart_columns') ? Math.min(created, SEEDED_SC_FROM) : null,
    sc_to: null,
    deleted_at: null,
  };
});

/** Organization documents the signed-in user turned off (id → since, ms). */
export const orgDocsTurnedOff = new Map<string, number>();

export const chatAttachments = new Map<string, StoredAttachment>();

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

export function findDocument(id: string): StoredDocument | undefined {
  return documents.find((d) => d.id === id && d.deleted_at === null);
}

export function isOwner(doc: StoredDocument): boolean {
  return doc.owner_id === CURRENT_USER;
}

/** Organization documents are for everyone; account documents per visibility. */
export function canSee(doc: StoredDocument): boolean {
  if (doc.deleted_at !== null) return false;
  return doc.scope === 'organization' || isOwner(doc) || doc.visibility === 'public';
}

export function statusOf(doc: StoredDocument, at = Date.now()) {
  if (doc.failed_reason) return 'failed' as const;
  return at < doc.ready_at ? ('processing' as const) : ('ready' as const);
}

export function enabledForMe(doc: StoredDocument): boolean {
  return doc.scope !== 'organization' || !orgDocsTurnedOff.has(doc.id);
}

/** Documents the assistant may use in this user's chats about an account. */
export function chatDocumentsFor(accountId: string): StoredDocument[] {
  return documents.filter(
    (d) =>
      canSee(d) &&
      (d.scope === 'organization' || d.account_id === accountId) &&
      statusOf(d) === 'ready' &&
      d.use_in.includes('chat') &&
      enabledForMe(d) &&
      d.text
  );
}

export type ColumnKind = 'custom' | 'standard';

/** Organization documents feed standard columns; account documents feed custom ones. */
export function columnKindOf(doc: StoredDocument): ColumnKind {
  return doc.scope === 'organization' ? 'standard' : 'custom';
}

/** Time (ms) of the latest completed refresh of that kind of smart column. */
export function lastSmartColumnRefresh(kind: ColumnKind, now = Date.now()): number {
  let latest = Date.UTC(2026, 10, 24);
  const times =
    kind === 'custom' ? personalColumns.map((c) => c.ready_at) : catalog.map((c) => c.ready_at);
  for (const t of times) {
    if (t <= now && t > latest) latest = t;
  }
  return latest;
}

export function toApi(doc: StoredDocument): AccountDocument {
  const status = statusOf(doc);
  const smartOn = doc.use_in.includes('smart_columns') && status !== 'failed';
  return {
    id: doc.id,
    scope: doc.scope,
    account_id: doc.account_id,
    name: doc.name,
    file_name: doc.file_name,
    content_type: doc.content_type,
    size_bytes: doc.size_bytes,
    visibility: doc.scope === 'organization' ? 'public' : doc.visibility,
    use_in: [...doc.use_in],
    instructions: doc.instructions,
    status,
    status_detail: status === 'failed' ? doc.failed_reason : null,
    uploaded_by: { user_id: doc.owner_id, name: doc.owner_name },
    is_owner: isOwner(doc),
    enabled_for_me: enabledForMe(doc),
    smart_columns_pending:
      smartOn &&
      Math.max(doc.sc_from ?? 0, doc.ready_at) > lastSmartColumnRefresh(columnKindOf(doc)),
    created_at: doc.created_at,
    updated_at: doc.updated_at,
  };
}

/** Starts / ends the smart-column window when the setting changes. */
export function setSmartColumns(doc: StoredDocument, on: boolean, now = Date.now()) {
  const wasOn = doc.use_in.includes('smart_columns');
  if (on && !wasOn) {
    doc.sc_from = now;
    doc.sc_to = null;
  } else if (!on && wasOn) {
    doc.sc_to = now;
  }
}

/**
 * Was the document feeding this kind of column at refresh time `at`?
 * Deleted documents and switched-off ones keep feeding until the next refresh.
 */
export function feedsSmartColumnsAt(
  doc: StoredDocument,
  accountId: string,
  at: number,
  kind: ColumnKind
): boolean {
  if (columnKindOf(doc) !== kind) return false;
  if (doc.scope === 'account') {
    if (doc.account_id !== accountId) return false;
    if (!isOwner(doc) && doc.visibility !== 'public') return false;
  }
  if (doc.failed_reason || doc.ready_at > at || !doc.text) return false;
  if (doc.sc_from === null || doc.sc_from > at) return false;
  if (doc.sc_to !== null && doc.sc_to <= at) return false;
  if (doc.deleted_at !== null && doc.deleted_at <= at) return false;
  return true;
}
