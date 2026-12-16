import { request } from './client';

// "Deep dive" (research-api): the backend builds the whole question to send
// to chat. It reads the content, generating prompt and source categories
// itself, so the UI only names what to deep-dive. Both return { query }.
//
// POST /insights/{insight_id}/deep-dive-query: a Home insight. No body;
//   the backend scopes it to the signed-in user. 404 when the insight isn't
//   theirs or no longer exists.
// POST /signals/deep-dive-query { signal_id, account_id }: an Accounts-table
//   smart-column result. signal_id is AccountSignal.id (negative = standard
//   signal). 404 when it doesn't resolve for that account.

interface DeepDiveQueryResponse {
  query: string;
}

/** The question, or an error: an empty question is never sent to chat. */
function toQuery(raw: unknown): string {
  const query = (raw as Partial<DeepDiveQueryResponse> | null)?.query;
  if (typeof query !== 'string' || !query.trim()) {
    throw new Error('The deep dive question came back empty.');
  }
  return query;
}

export async function fetchInsightDeepDiveQuery(
  insightId: number
): Promise<string> {
  return toQuery(
    await request<unknown>(
      'post',
      `/insights/${encodeURIComponent(insightId)}/deep-dive-query`
    )
  );
}

export async function fetchSignalDeepDiveQuery(args: {
  signal_id: number;
  account_id: string;
}): Promise<string> {
  return toQuery(
    await request<unknown>('post', '/signals/deep-dive-query', undefined, args)
  );
}
