import { ApiError } from '~/api/client';
import type { Contact, ContactsService } from '~/api/contacts';
import type {
  OpportunitiesService,
  Opportunity,
  OpportunityLineItem,
} from '~/api/opportunities';

import { readParam } from './insightsMock';

/**
 * LOCAL-DEV-ONLY sample data for the Account page's Contacts and
 * Opportunities tabs — same payloads as GET /accounts/{id}/contacts and
 * GET /accounts/{id}/opportunities. Every name, email and figure is
 * fictitious. Off by default: add `?mock=on` to the URL on localhost.
 * Deployed hosts never use it.
 */

const LATENCY_MS = 300;
const DAY = 24 * 60 * 60 * 1000;

export function isAccountTabsMockEnabled(
  loc: Location = window.location
): boolean {
  if (loc.hostname !== 'localhost' && loc.hostname !== '127.0.0.1') {
    return false;
  }
  return readParam('mock', loc) === 'on';
}

const delay = () => new Promise((r) => setTimeout(r, LATENCY_MS));
const daysAgo = (days: number) => new Date(Date.now() - days * DAY);

// ---- Contacts ------------------------------------------------------------

export const MOCK_CONTACTS: Contact[] = (
  [
    ['Alex', 'Morgan', 'Chief Medical Officer', true],
    ['Jordan', 'Lee', 'Director of Radiology', true],
    ['Sam', 'Patel', 'Head of Procurement', false],
    ['Taylor', 'Kim', 'Cardiology Lead', true],
    ['Casey', 'Novak', 'Biomedical Engineer', false],
    ['Riley', 'Santos', 'IT Infrastructure Manager', false],
    ['Morgan', 'Diaz', 'Nurse Manager, ICU', false],
    ['Jamie', 'Chen', 'Chief Financial Officer', true],
    ['Drew', 'Fischer', 'Imaging Technologist', false],
    ['Avery', 'Brooks', 'Quality & Safety Officer', false],
    ['Quinn', 'Rossi', 'Director of Nursing', false],
    ['Parker', 'Okafor', 'Sleep Lab Coordinator', false],
    ['Reese', 'Larsen', 'Contracts Specialist', false],
    ['Skyler', 'Haddad', 'Chief Information Officer', true],
  ] as const
).map(([firstname, lastname, job_title, linkedin], i) => ({
  name: `${firstname} ${lastname}`,
  firstname,
  lastname,
  email:
    i % 5 === 4 ? null : `${firstname}.${lastname}@example.org`.toLowerCase(),
  phone: i % 3 === 2 ? null : `+1 555 01${String(i).padStart(2, '0')}`,
  job_title,
  kol_linkedin_page: linkedin
    ? `https://www.linkedin.com/in/example-${firstname.toLowerCase()}`
    : null,
  last_modified_date: daysAgo(i * 5 + 1).toISOString(),
}));

export const mockContactsApi: ContactsService = {
  async list() {
    await delay();
    return MOCK_CONTACTS;
  },
};

// ---- Opportunities -------------------------------------------------------

export const MOCK_OPPORTUNITIES: Opportunity[] = (
  [
    [
      'MRI fleet upgrade',
      'Negotiation',
      false,
      1_850_000,
      70,
      30,
      'Precision Diagnosis',
      'New business',
      'Confirm budget sign-off with CFO',
      null,
    ],
    [
      'Patient monitoring refresh – ICU',
      'Proposal',
      false,
      640_000,
      50,
      60,
      'Connected Care',
      'Replacement',
      'Send revised quote',
      null,
    ],
    [
      'Enterprise imaging informatics',
      'Qualification',
      false,
      920_000,
      20,
      120,
      'Precision Diagnosis',
      'New business',
      'Discovery workshop',
      null,
    ],
    [
      'Ultrasound point-of-care rollout',
      'Proposal',
      false,
      310_000,
      45,
      75,
      'Precision Diagnosis',
      'Expansion',
      null,
      null,
    ],
    [
      'Cath lab replacement',
      'Closed Won',
      true,
      2_400_000,
      100,
      -40,
      'Image Guided Therapy',
      'Replacement',
      null,
      'Best clinical fit',
    ],
    [
      'Sleep therapy devices – home care',
      'Closed Lost',
      true,
      180_000,
      0,
      -15,
      'Connected Care',
      'New business',
      null,
      'Lost on price',
    ],
    [
      'CT service contract renewal',
      'Negotiation',
      false,
      450_000,
      80,
      14,
      'Services',
      'Renewal',
      'Legal review of terms',
      null,
    ],
    [
      'Telehealth platform pilot',
      'Qualification',
      false,
      null,
      10,
      150,
      'Connected Care',
      'New business',
      'Identify sponsor',
      null,
    ],
    [
      'Defibrillators – emergency department',
      'Closed Won',
      true,
      95_000,
      100,
      -90,
      'Connected Care',
      'Replacement',
      null,
      'Existing relationship',
    ],
    [
      'Radiology AI workflow',
      'Proposal',
      false,
      275_000,
      40,
      95,
      'Precision Diagnosis',
      'Expansion',
      'Demo for radiologists',
      null,
    ],
    [
      'Respiratory care consumables',
      'Qualification',
      false,
      60_000,
      25,
      45,
      'Connected Care',
      'Expansion',
      null,
      null,
    ],
    [
      'Hybrid OR imaging',
      'Negotiation',
      false,
      1_200_000,
      65,
      50,
      'Image Guided Therapy',
      'New business',
      'Site survey',
      null,
    ],
  ] as const
).map(
  (
    [
      name,
      stage_name,
      is_closed,
      amount,
      probability,
      days,
      business_group,
      business_type,
      next_step,
      reason,
    ],
    i
  ) => {
    const close = new Date(Date.now() + days * DAY);
    return {
      opportunity_id: `mock-opportunity-${i + 1}`,
      name,
      stage_name,
      is_closed,
      amount,
      currency_iso_code: 'USD',
      probability,
      close_date: close.toISOString(),
      expected_order_date: new Date(close.getTime() + 14 * DAY)
        .toISOString()
        .slice(0, 10),
      actual_close_date: is_closed ? close.toISOString() : null,
      next_step,
      business_group,
      business_type,
      reason,
    };
  }
);

const MOCK_PRODUCTS: [string, string, string, string, number, number][] = [
  // name, product group, family, modality, quantity, unit price
  [
    'Azurion 7 C20',
    'Image Guided Therapy Systems',
    'Azurion',
    'IGT',
    1,
    1_250_000,
  ],
  ['IntelliVue MX750', 'Patient Monitoring', 'IntelliVue', 'PM', 24, 18_500],
  ['EPIQ Elite', 'Ultrasound', 'EPIQ', 'US', 3, 210_000],
  ['Service agreement (5 yr)', 'Services', 'RightFit', 'Service', 1, 340_000],
];

/** 0–4 line items per opportunity, so the empty state shows too. */
function mockLineItems(o: Opportunity, i: number): OpportunityLineItem[] {
  const now = new Date().toISOString();
  return MOCK_PRODUCTS.slice(0, i % 5).map(
    ([name, group, family, modality, quantity, unit], n) => ({
      line_item_id: `${o.opportunity_id}-li-${n + 1}`,
      opportunity_id: o.opportunity_id,
      commercial_product_name: name,
      commercial_product_group_name: group,
      business_group: o.business_group,
      business_unit: group,
      product2_id: `mock-product-${n + 1}`,
      product_name: name,
      quantity,
      unit_price: unit,
      total_price: quantity * unit,
      currency_iso_code: 'USD',
      status: o.is_closed ? 'Closed' : 'Open',
      product_family: family,
      modality,
      adls_loaded_date: now,
      last_updated_date: now,
    })
  );
}

export const mockOpportunitiesApi: OpportunitiesService = {
  async list() {
    await delay();
    return MOCK_OPPORTUNITIES;
  },
  async lineItems(_accountId, opportunityId) {
    await delay();
    const i = MOCK_OPPORTUNITIES.findIndex(
      (o) => o.opportunity_id === opportunityId
    );
    if (i < 0) throw new ApiError(404, 'Opportunity not found');
    return mockLineItems(MOCK_OPPORTUNITIES[i], i + 1);
  },
};
