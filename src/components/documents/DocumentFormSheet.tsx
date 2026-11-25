import {
  Check,
  Columns3,
  Info,
  Loader2,
  Lock,
  MessageSquare,
  Upload,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';

import type {
  AccountDocument,
  DocumentFeature,
  DocumentScope,
  DocumentUpdateInput,
  DocumentUploadInput,
  DocumentVisibility,
} from '~/api/documents';
import { Sheet, type SheetHandle } from '~/components/admin/Sheet';

import { FileBadge } from './FileBadge';
import {
  ACCEPT_ATTRIBUTE,
  KIND_LABEL,
  MAX_FILE_LABEL,
  SUPPORTED_TYPES_LABEL,
  fileKind,
  fileProblem,
  formatBytes,
  stripExtension,
} from './fileKinds';

const NAME_MAX = 120;
const INSTRUCTIONS_MAX = 500;

interface DocumentFormSheetProps {
  open: boolean;
  scope: DocumentScope;
  /** Account name shown in the copy (account scope). */
  accountName?: string;
  /** Edit this document; omit to upload a new one. */
  document?: AccountDocument | null;
  onClose: () => void;
  onUpload: (input: DocumentUploadInput) => Promise<void>;
  onSave: (id: string, patch: DocumentUpdateInput) => Promise<void>;
}

/**
 * Right-hand panel to upload a document or edit its details. Callers key it
 * per open so the form starts fresh each time.
 */
export function DocumentFormSheet({
  open,
  scope,
  accountName,
  document: existing,
  onClose,
  onUpload,
  onSave,
}: DocumentFormSheetProps) {
  const isEdit = Boolean(existing);
  const isOrg = scope === 'organization';
  const sheetRef = useRef<SheetHandle>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [name, setName] = useState(existing?.name ?? '');
  const [nameTouched, setNameTouched] = useState(isEdit);
  const [instructions, setInstructions] = useState(existing?.instructions ?? '');
  const [visibility, setVisibility] = useState<DocumentVisibility>(
    existing?.visibility ?? 'private'
  );
  const [useIn, setUseIn] = useState<DocumentFeature[]>(existing?.use_in ?? ['chat']);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const account = accountName ?? 'this account';

  function pickFile(picked: File | undefined) {
    if (!picked) return;
    const problem = fileProblem(picked);
    if (problem) {
      setFileError(problem);
      return;
    }
    setFileError(null);
    setFile(picked);
    if (!nameTouched || !name.trim()) setName(stripExtension(picked.name).slice(0, NAME_MAX));
  }

  function toggleFeature(feature: DocumentFeature) {
    setUseIn((prev) =>
      prev.includes(feature) ? prev.filter((f) => f !== feature) : [...prev, feature]
    );
  }

  const canSubmit = Boolean(name.trim()) && (isEdit || Boolean(file)) && !busy;

  async function submit() {
    if (!canSubmit) return;
    setBusy(true);
    setSubmitError(null);
    try {
      if (existing) {
        await onSave(existing.id, {
          name: name.trim(),
          instructions: instructions.trim() || null,
          visibility: isOrg ? undefined : visibility,
          use_in: useIn,
        });
      } else if (file) {
        await onUpload({
          file,
          name: name.trim(),
          instructions: instructions.trim(),
          visibility: isOrg ? 'public' : visibility,
          use_in: useIn,
        });
      }
      sheetRef.current?.requestClose();
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Something went wrong. Try again.');
      setBusy(false);
    }
  }

  const smartChanged =
    isEdit && existing && existing.use_in.includes('smart_columns') !== useIn.includes('smart_columns');
  const madePrivate = isEdit && existing?.visibility === 'public' && visibility === 'private';

  return (
    <Sheet
      ref={sheetRef}
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit document' : 'Upload document'}
      description={
        isOrg ? 'Organization document — available on every account' : `For ${account}`
      }
      footer={
        <>
          <button
            type="button"
            onClick={() => sheetRef.current?.requestClose()}
            className="rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={!canSubmit}
            className="flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy && <Loader2 size={15} className="animate-spin" />}
            {isEdit ? (busy ? 'Saving…' : 'Save changes') : busy ? 'Uploading…' : 'Upload'}
          </button>
        </>
      }
    >
      <form
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {/* File */}
        <Field label="File" required={!isEdit}>
          {existing ? (
            <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-gray-50/60 p-3">
              <FileBadge fileName={existing.file_name} />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-gray-900">{existing.file_name}</p>
                <p className="text-xs text-gray-500">
                  {KIND_LABEL[fileKind(existing.file_name)]} · {formatBytes(existing.size_bytes)}
                </p>
              </div>
            </div>
          ) : file ? (
            <div className="flex items-center gap-3 rounded-xl border border-brand-200 bg-brand-50/40 p-3">
              <FileBadge fileName={file.name} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-gray-900">{file.name}</p>
                <p className="text-xs text-gray-500">
                  {KIND_LABEL[fileKind(file.name)]} · {formatBytes(file.size)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-brand-700 hover:bg-brand-100"
              >
                Replace
              </button>
              <button
                type="button"
                onClick={() => setFile(null)}
                aria-label="Remove file"
                className="rounded-lg p-1.5 text-gray-400 hover:bg-white hover:text-gray-600"
              >
                <X size={16} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                pickFile(e.dataTransfer.files[0]);
              }}
              className={`flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors ${
                dragging
                  ? 'border-brand-500 bg-brand-50'
                  : 'border-gray-200 bg-gray-50/50 hover:border-brand-300 hover:bg-brand-50/40'
              }`}
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-brand-600 shadow-xs ring-1 ring-gray-200">
                <Upload size={18} />
              </span>
              <span className="text-sm font-medium text-gray-900">
                Drag and drop a file, or <span className="text-brand-600">browse</span>
              </span>
              <span className="text-xs text-gray-500">
                {SUPPORTED_TYPES_LABEL} · up to {MAX_FILE_LABEL}
              </span>
            </button>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPT_ATTRIBUTE}
            className="hidden"
            onChange={(e) => {
              pickFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          {fileError && <p className="mt-2 text-xs text-red-600">{fileError}</p>}
        </Field>

        {/* Name */}
        <Field label="Name" required htmlFor="document-name">
          <input
            id="document-name"
            value={name}
            maxLength={NAME_MAX}
            onChange={(e) => {
              setName(e.target.value);
              setNameTouched(true);
            }}
            placeholder="e.g. FY27 account plan"
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900 focus:border-brand-500 focus:outline-hidden focus:ring-2 focus:ring-brand-500/15"
          />
        </Field>

        {/* Instructions */}
        <Field
          label="When to use"
          optional
          htmlFor="document-instructions"
          hint="Tell the AI when this document is relevant."
        >
          <textarea
            id="document-instructions"
            value={instructions}
            maxLength={INSTRUCTIONS_MAX}
            onChange={(e) => setInstructions(e.target.value)}
            rows={3}
            placeholder="e.g. Use for questions about contract terms, pricing tiers and renewal dates."
            className="w-full resize-none rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900 focus:border-brand-500 focus:outline-hidden focus:ring-2 focus:ring-brand-500/15"
          />
          <p className="mt-1 text-right text-[11px] text-gray-400">
            {instructions.length}/{INSTRUCTIONS_MAX}
          </p>
        </Field>

        {/* Visibility */}
        {isOrg ? (
          <Field label="Who can use it">
            <Note icon={Users}>
              Everyone in the organization, on every account. People can turn it off for
              their own chats.
            </Note>
          </Field>
        ) : (
          <Field label="Who can see it">
            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Who can see it">
              <OptionCard
                kind="radio"
                selected={visibility === 'private'}
                onSelect={() => setVisibility('private')}
                icon={Lock}
                title="Private"
                description="Only you."
              />
              <OptionCard
                kind="radio"
                selected={visibility === 'public'}
                onSelect={() => setVisibility('public')}
                icon={Users}
                title="Public"
                description={`Everyone who can open ${account}.`}
              />
            </div>
            {madePrivate && (
              <Note icon={Info} tone="amber" className="mt-2">
                Others lose access. Their smart columns stop using it after the next refresh.
              </Note>
            )}
          </Field>
        )}

        {/* Features */}
        <Field label="Use in" hint="Choose where the AI can use this document.">
          <div className="space-y-2">
            <OptionCard
              kind="checkbox"
              selected={useIn.includes('chat')}
              onSelect={() => toggleFeature('chat')}
              icon={MessageSquare}
              title="Chat"
              description={
                isOrg
                  ? 'The assistant can answer from it in any chat, on any account.'
                  : visibility === 'private'
                    ? `The assistant can answer from it in your chats about ${account}.`
                    : `The assistant can answer from it in everyone's chats about ${account}.`
              }
            />
            <OptionCard
              kind="checkbox"
              selected={useIn.includes('smart_columns')}
              onSelect={() => toggleFeature('smart_columns')}
              icon={Columns3}
              title={isOrg ? 'Standard smart columns' : 'Custom smart columns'}
              description={
                isOrg
                  ? 'Standard smart columns use it on every account from their next refresh. Custom columns don’t use organization documents.'
                  : visibility === 'private'
                    ? `All your custom smart columns for ${account} use it from their next refresh.`
                    : `Everyone's custom smart columns for ${account} use it from their next refresh.`
              }
            />
          </div>
          {useIn.length === 0 && (
            <Note icon={Info} tone="amber" className="mt-2">
              The document is stored but the AI won't use it.
            </Note>
          )}
          {smartChanged && (
            <Note icon={Info} className="mt-2">
              Smart columns pick up this change at their next refresh. Chat uses it right away.
            </Note>
          )}
        </Field>

        {submitError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {submitError}
          </div>
        )}
      </form>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Form bits
// ---------------------------------------------------------------------------

function Field({
  label,
  required,
  optional,
  hint,
  htmlFor,
  children,
}: {
  label: string;
  required?: boolean;
  optional?: boolean;
  hint?: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <div className="mb-1.5">
        <label htmlFor={htmlFor} className="text-sm font-medium text-gray-900">
          {label}
          {required && <span className="ml-0.5 text-red-500">*</span>}
          {optional && <span className="ml-1.5 text-xs font-normal text-gray-400">Optional</span>}
        </label>
        {hint && <p className="text-xs text-gray-500">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function OptionCard({
  kind,
  selected,
  onSelect,
  icon: Icon,
  title,
  description,
}: {
  kind: 'radio' | 'checkbox';
  selected: boolean;
  onSelect: () => void;
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <button
      type="button"
      role={kind}
      aria-checked={selected}
      onClick={onSelect}
      className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors ${
        selected
          ? 'border-brand-500 bg-brand-50/60 ring-1 ring-brand-500'
          : 'border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50'
      }`}
    >
      <span
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
          selected ? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-500'
        }`}
      >
        <Icon size={16} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-gray-900">{title}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-gray-500">{description}</span>
      </span>
      <span
        aria-hidden="true"
        className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center border ${
          kind === 'radio' ? 'rounded-full' : 'rounded'
        } ${selected ? 'border-brand-600 bg-brand-600 text-white' : 'border-gray-300 bg-white'}`}
      >
        {selected &&
          (kind === 'radio' ? (
            <span className="h-1.5 w-1.5 rounded-full bg-white" />
          ) : (
            <Check size={12} strokeWidth={3} />
          ))}
      </span>
    </button>
  );
}

export function Note({
  icon: Icon,
  tone = 'gray',
  className = '',
  children,
}: {
  icon: LucideIcon;
  tone?: 'gray' | 'amber' | 'brand';
  className?: string;
  children: ReactNode;
}) {
  const tones = {
    gray: 'border-gray-200 bg-gray-50 text-gray-600',
    amber: 'border-amber-200 bg-amber-50 text-amber-800',
    brand: 'border-brand-100 bg-brand-50/60 text-brand-800',
  };
  return (
    <div className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed ${tones[tone]} ${className}`}>
      <Icon size={14} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </div>
  );
}
