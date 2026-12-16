import { ArrowLeft, FileX2, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

/** White card every Notes page sits in. */
export function NotesCard({
  children,
  labelledBy,
}: {
  children: ReactNode;
  labelledBy?: string;
}) {
  return (
    <section
      aria-labelledby={labelledBy}
      className="rounded-xl border border-gray-200 bg-white"
    >
      {children}
    </section>
  );
}

export function AllNotesButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1.5 rounded-md text-sm font-medium text-gray-600 outline-hidden hover:text-gray-900 focus-visible:ring-2 focus-visible:ring-brand-500"
    >
      <ArrowLeft size={16} aria-hidden="true" />
      All notes
    </button>
  );
}

export function SecondaryButton({
  icon: Icon,
  children,
  onClick,
  disabled,
  danger,
}: {
  icon?: LucideIcon;
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium outline-hidden hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-50 ${
        danger
          ? 'text-red-600 hover:border-red-200 hover:bg-red-50'
          : 'text-gray-700'
      }`}
    >
      {Icon && <Icon size={15} aria-hidden="true" />}
      {children}
    </button>
  );
}

/** "This note may have been deleted, or you don't have access to it." */
export function NoteGone({ onBack }: { onBack: () => void }) {
  return (
    <NotesCard>
      <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 text-gray-500">
          <FileX2 size={20} aria-hidden="true" />
        </span>
        <p className="text-sm font-medium text-gray-900">Note not available</p>
        <p className="max-w-sm text-sm text-gray-500">
          This note may have been deleted, or you don’t have access to it.
        </p>
        <SecondaryButton onClick={onBack}>All notes</SecondaryButton>
      </div>
    </NotesCard>
  );
}

export function LoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <p role="alert" className="text-sm text-red-700">
        {message}
      </p>
      <SecondaryButton onClick={onRetry}>Try again</SecondaryButton>
    </div>
  );
}
