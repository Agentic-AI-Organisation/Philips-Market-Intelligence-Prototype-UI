/**
 * Loading state of an Account page tab: a circular progress indicator with
 * a label, centered in the tab's content area until its data arrives.
 * `className` replaces the default height, e.g. for an overlay that fills
 * its parent instead.
 */
export function CenteredLoading({
  label,
  className = 'min-h-[45vh]',
}: {
  label: string;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center gap-3 ${className}`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 40 40"
        className="h-10 w-10 animate-spin motion-reduce:[animation-duration:2.5s]"
      >
        {/* Track */}
        <circle
          cx="20"
          cy="20"
          r="16"
          fill="none"
          strokeWidth="4"
          className="stroke-brand-100"
        />
        {/* Arc: a quarter of the circle (2πr ≈ 100.5). */}
        <circle
          cx="20"
          cy="20"
          r="16"
          fill="none"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray="25 100.5"
          className="stroke-brand-600"
        />
      </svg>
      <p className="text-sm text-gray-500">{label}</p>
    </div>
  );
}
