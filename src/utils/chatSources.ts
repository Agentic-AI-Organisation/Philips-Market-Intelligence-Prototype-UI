import type { ChatSource } from '~/api/client';

/**
 * Link for a source: the explicit url (e.g. Seismic documents) or, for web
 * sources, the first citation's url.
 */
export function sourceUrl(source: ChatSource): string | null {
  return source.url || source.citations?.[0]?.url || null;
}

/**
 * Secondary line under a source title: the citation's publisher/description
 * (e.g. "External - Clínica Colsanitas (official site) – Sobre nosotros").
 * Only when a source carries no citation text do we fall back to its
 * research metadata, so the line is never empty when the API has data.
 */
export function sourceDetail(source: ChatSource): string {
  const cited = source.citations?.[0]?.source?.trim();
  if (cited) return cited;
  return [source.research_group, source.sub_requirement, source.recency]
    .filter(Boolean)
    .join(' · ');
}
