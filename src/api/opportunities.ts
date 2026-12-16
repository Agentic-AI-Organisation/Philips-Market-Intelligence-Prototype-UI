import { request } from './client';

// Account page → Opportunities: GET /accounts/{account_id}/opportunities
// (research-api). Returns the account's whole list, no paging:
//   { "opportunities": [ { opportunity_id, name, stage_name, is_closed,
//       amount, currency_iso_code, probability, close_date,
//       expected_order_date, actual_close_date, next_step, business_group,
//       business_type, reason } ] }

export interface Opportunity {
  opportunity_id: string;
  name: string | null;
  /** Free text from the CRM, e.g. "Negotiation". */
  stage_name: string | null;
  is_closed: boolean;
  amount: number | null;
  /** ISO 4217 code, e.g. "USD". */
  currency_iso_code: string | null;
  /** 0–100. */
  probability: number | null;
  /** ISO datetime. */
  close_date: string | null;
  /** ISO date (YYYY-MM-DD). */
  expected_order_date: string | null;
  /** ISO datetime; set once closed. */
  actual_close_date: string | null;
  next_step: string | null;
  business_group: string | null;
  business_type: string | null;
  /** Why it was closed (won/lost reason). */
  reason: string | null;
}

export interface OpportunitiesResponse {
  opportunities: Opportunity[];
}

// GET /accounts/{account_id}/opportunities/{opportunity_id}/line-items:
//   { "line_items": [ OpportunityLineItem ] }. 404 when the opportunity
// isn't under that account; an empty list is a normal answer.
export interface OpportunityLineItem {
  line_item_id: string;
  opportunity_id: string;
  commercial_product_name: string | null;
  commercial_product_group_name: string | null;
  business_group: string | null;
  business_unit: string | null;
  product2_id: string | null;
  product_name: string | null;
  quantity: number | null;
  unit_price: number | null;
  total_price: number | null;
  /** ISO 4217 code, e.g. "USD". */
  currency_iso_code: string | null;
  status: string | null;
  product_family: string | null;
  modality: string | null;
  /** ISO datetime. */
  adls_loaded_date: string | null;
  /** ISO datetime. */
  last_updated_date: string | null;
}

export interface OpportunityLineItemsResponse {
  line_items: OpportunityLineItem[];
}

export interface OpportunitiesService {
  /** Every opportunity of one account. */
  list(accountId: string): Promise<Opportunity[]>;
  /** One opportunity's line items (opened from the Opportunities tab). */
  lineItems(
    accountId: string,
    opportunityId: string
  ): Promise<OpportunityLineItem[]>;
}

/** Never crash the list on an unexpected payload: always an array. */
export function toOpportunities(raw: unknown): Opportunity[] {
  const list = (raw as Partial<OpportunitiesResponse> | null)?.opportunities;
  return Array.isArray(list) ? list : [];
}

/** Never crash the dialog on an unexpected payload: always an array. */
export function toLineItems(raw: unknown): OpportunityLineItem[] {
  const list = (raw as Partial<OpportunityLineItemsResponse> | null)
    ?.line_items;
  return Array.isArray(list) ? list : [];
}

export const opportunitiesApi: OpportunitiesService = {
  list: async (accountId) =>
    toOpportunities(
      await request<unknown>(
        'get',
        `/accounts/${encodeURIComponent(accountId)}/opportunities`
      )
    ),
  lineItems: async (accountId, opportunityId) =>
    toLineItems(
      await request<unknown>(
        'get',
        `/accounts/${encodeURIComponent(accountId)}/opportunities/${encodeURIComponent(opportunityId)}/line-items`
      )
    ),
};
