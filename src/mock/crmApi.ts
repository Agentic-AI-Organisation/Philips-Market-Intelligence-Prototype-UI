/**
 * research-api CRM data for the account page's Contacts and Opportunities
 * tabs: GET /accounts/{id}/contacts, GET /accounts/{id}/opportunities and
 * GET /accounts/{id}/opportunities/{opportunity_id}/line-items.
 *
 * Built from the real UI's own sample data (src/mocks/accountTabsMock.ts —
 * every name, email and figure is fictitious), varied per account: a
 * different slice for each, and a few accounts with none, so the empty
 * states show too.
 */

import type { Opportunity, OpportunityLineItem } from '~/api/opportunities';
import { MOCK_CONTACTS, MOCK_OPPORTUNITIES } from '~/mocks/accountTabsMock';

import { findAccount } from './data/accounts';
import { notFound, route } from './server';
import { accountNotFound, hash } from './util';

/** A stable, account-specific slice of `list` (rotated), or [] for ~1 in 7. */
function sliceFor<T>(list: readonly T[], accountId: string, salt: string, min: number): T[] {
  const h = hash(`${accountId}:${salt}`);
  if (h % 7 === 0) return [];
  const count = Math.min(list.length, min + (h % (list.length - min + 1)));
  const start = (h >> 3) % list.length;
  return Array.from({ length: count }, (_, i) => list[(start + i) % list.length]);
}

function contactsFor(accountId: string) {
  return sliceFor(MOCK_CONTACTS, accountId, 'contacts', 5);
}

function opportunitiesFor(accountId: string): Opportunity[] {
  return sliceFor(MOCK_OPPORTUNITIES, accountId, 'opportunities', 4).map((o, i) => ({
    ...o,
    opportunity_id: `${accountId}-opp-${i + 1}`,
  }));
}

const PRODUCTS: [string, string, string, string, number, number][] = [
  // name, product group, family, modality, quantity, unit price
  ['Azurion 7 C20', 'Image Guided Therapy Systems', 'Azurion', 'IGT', 1, 1_250_000],
  ['IntelliVue MX750', 'Patient Monitoring', 'IntelliVue', 'PM', 24, 18_500],
  ['EPIQ Elite', 'Ultrasound', 'EPIQ', 'US', 3, 210_000],
  ['Service agreement (5 yr)', 'Services', 'RightFit', 'Service', 1, 340_000],
];

/** 0–4 line items per opportunity, so the dialog's empty state shows too. */
function lineItemsFor(o: Opportunity, i: number): OpportunityLineItem[] {
  const now = new Date().toISOString();
  return PRODUCTS.slice(0, i % 5).map(([name, group, family, modality, quantity, unit], n) => ({
    line_item_id: `${o.opportunity_id}-li-${n + 1}`,
    opportunity_id: o.opportunity_id,
    commercial_product_name: name,
    commercial_product_group_name: group,
    business_group: o.business_group,
    business_unit: group,
    product2_id: `product-${n + 1}`,
    product_name: name,
    quantity,
    unit_price: unit,
    total_price: quantity * unit,
    currency_iso_code: o.currency_iso_code,
    status: o.is_closed ? 'Closed' : 'Open',
    product_family: family,
    modality,
    adls_loaded_date: now,
    last_updated_date: now,
  }));
}

route('research', 'GET', '/accounts/:accountId/contacts', (req) => {
  const { accountId } = req.params;
  if (!findAccount(accountId)) return accountNotFound(accountId);
  return { contacts: contactsFor(accountId) };
});

route('research', 'GET', '/accounts/:accountId/opportunities', (req) => {
  const { accountId } = req.params;
  if (!findAccount(accountId)) return accountNotFound(accountId);
  return { opportunities: opportunitiesFor(accountId) };
});

route(
  'research',
  'GET',
  '/accounts/:accountId/opportunities/:opportunityId/line-items',
  (req) => {
    const { accountId, opportunityId } = req.params;
    if (!findAccount(accountId)) return accountNotFound(accountId);
    const list = opportunitiesFor(accountId);
    const i = list.findIndex((o) => o.opportunity_id === opportunityId);
    if (i < 0) return notFound('Opportunity not found');
    return { line_items: lineItemsFor(list[i], i + 1) };
  }
);
