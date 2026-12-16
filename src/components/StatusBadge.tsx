const STYLES: Record<string, string> = {
  success: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  error: "bg-red-50 text-red-700 ring-red-600/20",
  running: "bg-amber-50 text-amber-700 ring-amber-600/20",
  // Home page meetings ("cancelled" uses default).
  scheduled: "bg-brand-50 text-brand-700 ring-brand-600/20",
  completed: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  default: "bg-gray-100 text-gray-600 ring-gray-500/20",
};

export function StatusBadge({ status }: { status: string | null | undefined }) {
  const key = status ?? "never run";
  const style = STYLES[status ?? ""] ?? STYLES.default;
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${style}`}>
      {key}
    </span>
  );
}
