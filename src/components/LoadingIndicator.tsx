import { Loader2 } from 'lucide-react';

interface LoadingIndicatorProps {
  /** What is loading, e.g. "Loading run history…". Also read by screen readers. */
  label: string;
  className?: string;
}

/**
 * Spinning loader icon with a short label. Shown above skeleton
 * placeholders while a section's data loads.
 */
export function LoadingIndicator({
  label,
  className = '',
}: LoadingIndicatorProps) {
  return (
    <div
      role="status"
      className={`flex items-center gap-2 text-sm text-gray-500 ${className}`}
    >
      <Loader2
        size={16}
        className="shrink-0 animate-spin text-brand-600"
        aria-hidden="true"
      />
      <span>{label}</span>
    </div>
  );
}
