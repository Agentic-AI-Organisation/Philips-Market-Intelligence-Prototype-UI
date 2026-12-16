import { useMemo } from 'react';

import {
  insightTitle,
  type InsightItem,
  type InsightsService,
} from '~/api/insights';
import { CitedText } from '~/components/CitedText';
import { DeepDiveButton } from '~/components/deepDive/DeepDiveButton';
import { useDeepDive } from '~/components/deepDive/useDeepDive';
import {
  extractCitations,
  type CitationSource,
  labelSources,
} from '~/utils/citations';
import { formatRelativeDay } from '~/utils/relativeDay';

import { DialogError, HomeDialog } from './HomeDialog';
import { useDetail } from './useDetail';

interface InsightDetailDialogProps {
  /** The row clicked in the feed — rendered immediately, no spinner. */
  insight: InsightItem;
  service: InsightsService;
  onClose: () => void;
  /** false on the Account page, which already shows the account. */
  showAccount?: boolean;
}

/** Full view of one insight, refreshed from GET /insights/{id}. */
export function InsightDetailDialog({
  insight: initial,
  service,
  onClose,
  showAccount = true,
}: InsightDetailDialogProps) {
  const { item: insight, error } = useDetail(initial, service.get, {
    notFoundText: 'This insight is no longer available.',
    noun: 'insight',
  });
  const deepDive = useDeepDive(onClose);

  const { body, implication } = useMemo(() => {
    const labels = insight.citation_sources;
    // The badge's hover tooltip shows each source's category.
    const withLabels = (list: CitationSource[]) => labelSources(list, labels);
    const bodyParts = extractCitations(insight.message);
    const implicationText = insight.implication?.trim();
    // Seeded with the message's sources so a URL cited in both sections
    // keeps one number.
    const implicationParts = implicationText
      ? extractCitations(
          implicationText,
          bodyParts.sources.map((s) => s.url)
        )
      : null;
    return {
      body: { ...bodyParts, sources: withLabels(bodyParts.sources) },
      implication: implicationParts && {
        ...implicationParts,
        sources: withLabels(implicationParts.sources),
      },
    };
  }, [insight.message, insight.implication, insight.citation_sources]);

  const startDeepDive = () =>
    deepDive.start(async () => {
      // The backend builds the question from the insight it has stored.
      const query = await service.deepDiveQuery(insight.id);
      return { accountId: insight.account_id, query };
    });

  return (
    <HomeDialog
      account={showAccount ? insight : null}
      subtitle={insight.signal_title}
      title={insightTitle(insight)}
      titleId={`insight-${insight.id}-title`}
      closeLabel="Close insight"
      onClose={onClose}
      headerActions={
        <DeepDiveButton
          busy={deepDive.busy}
          onClick={() => void startDeepDive()}
        />
      }
      footer={
        <>
          Sent{' '}
          <time
            dateTime={insight.sent_at}
            title={new Date(insight.sent_at).toLocaleString()}
          >
            {formatRelativeDay(insight.sent_at, undefined, { lowercase: true })}
          </time>
        </>
      }
    >
      {/* Citations as lavender superscript badges — same as the Accounts
          table's smart-column cells. */}
      <p className="whitespace-pre-line break-words text-sm leading-relaxed text-gray-700 [overflow-wrap:anywhere]">
        <CitedText text={body.bodyText} sources={body.sources} />
      </p>
      {implication && (
        <section
          aria-label="Philips implication"
          className="rounded-lg border border-brand-100 bg-brand-50 px-3 py-2.5"
        >
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-brand-700">
            Philips implication
          </h3>
          <p className="whitespace-pre-line break-words text-sm leading-relaxed text-gray-700 [overflow-wrap:anywhere]">
            <CitedText
              text={implication.bodyText}
              sources={implication.sources}
            />
          </p>
        </section>
      )}
      {error && <DialogError message={error} />}
      {deepDive.error && <DialogError message={deepDive.error} />}
    </HomeDialog>
  );
}
