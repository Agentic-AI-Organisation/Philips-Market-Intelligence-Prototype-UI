import { CenteredLoading } from '~/components/CenteredLoading';

/**
 * A light veil over a whole page while its data loads, with the spinner in
 * the middle of the screen. It also blocks clicks, so nothing on the page
 * is changed mid-load.
 *
 * Put it first inside the page's root element, which must be `relative`
 * (and `flex-1`, so the page fills the screen). It reaches past Layout's
 * <main> padding (16px sides, 12px top) to cover the page's gutters too.
 * The sidebar's collapse button sits above it (z-40).
 */
export function PageLoadingVeil({ label }: { label: string }) {
  return (
    <div className="absolute -inset-x-4 -top-3 bottom-0 z-30 animate-fade-in bg-white/70">
      {/* Sticky, so the spinner stays in view on a long, scrolled page. */}
      <div className="sticky top-0 flex h-full max-h-[calc(100vh-4rem)] items-center justify-center">
        <CenteredLoading label={label} className="" />
      </div>
    </div>
  );
}
