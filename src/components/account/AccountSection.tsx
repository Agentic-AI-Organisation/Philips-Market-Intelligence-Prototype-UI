import type { ReactNode } from 'react';

/**
 * Frame of an Account page tab: the lavender tab surface, one white card
 * with a title + description header, a right-aligned toolbar (search,
 * filters, sort) and the list. Same layout as the Documents tab.
 */
export function AccountSection({
  headingId,
  title,
  description,
  badge,
  hideHeader = false,
  intro,
  toolbar,
  children,
}: {
  headingId: string;
  title: string;
  /** Optional line under the title. */
  description?: string;
  /** Shown next to the title, e.g. a "Sample data" marker. */
  badge?: ReactNode;
  /**
   * Skip the visible header when the tab label already says it all. The
   * title still names the section for screen readers.
   */
  hideHeader?: boolean;
  /** Shown above the toolbar, e.g. a summary of the whole list. */
  intro?: ReactNode;
  toolbar?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-5 rounded-2xl border border-brand-100 bg-brand-50/30 p-4 sm:p-5">
      <section
        aria-labelledby={hideHeader ? undefined : headingId}
        aria-label={hideHeader ? title : undefined}
        className="rounded-xl border border-gray-200 bg-white"
      >
        {!hideHeader && (
          <header className="border-b border-gray-100 px-5 py-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id={headingId}
                className="text-base font-semibold text-gray-900"
              >
                {title}
              </h2>
              {badge}
            </div>
            {description && (
              <p className="mt-0.5 text-sm text-gray-500">{description}</p>
            )}
          </header>
        )}

        {intro && <div className="rise-in px-5 pt-5 empty:hidden">{intro}</div>}

        {(toolbar || (hideHeader && badge)) && (
          <div className="flex flex-wrap items-center gap-3 px-5 pt-4">
            {/* No header to sit in: the badge leads the toolbar instead. */}
            {hideHeader && badge}
            <div className="ml-auto flex w-full flex-wrap items-center gap-2 sm:w-auto">
              {toolbar}
            </div>
          </div>
        )}

        <div className="p-5 pt-3">{children}</div>
      </section>
    </div>
  );
}

/** Marks a list that is showing local sample data, not the backend's. */
export function SampleDataBadge() {
  return (
    <span
      title="The backend for this list isn't available yet. This is sample data for local development."
      className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 ring-1 ring-inset ring-amber-600/20"
    >
      Sample data
    </span>
  );
}
