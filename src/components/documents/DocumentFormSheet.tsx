import {
  Building2,
  Check,
  Columns3,
  Info,
  Loader2,
  Lock,
  MessageSquare,
  RefreshCw,
  Upload,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';

import {
  DEFAULT_UPLOAD_RULES,
  defaultDocumentName,
  documentsApi,
  formatBytes,
  validateDocumentFile,
  type Document,
  type DocumentFeature,
  type UpdateDocumentInput,
  type UploadDocumentInput,
} from '~/api/documents';
import { Sheet, type SheetHandle } from '~/components/admin/Sheet';
import { toast } from '~/components/admin/toast';

import { FileBadge } from './FileBadge';
import { FileSelectionList } from './FileSelectionList';
import {
  UNREADABLE_TEXT,
  clearSelection,
  filesToBatch,
  isZipName,
  mergeBatch,
  tickWithinLimits,
  willUpload,
  type BatchFile,
} from './batchFiles';
import {
  KIND_LABEL,
  SUPPORTED_TYPES_LABEL,
  acceptAttribute,
  fileKind,
} from './fileKinds';
import { useUploadRules } from './useUploadRules';

/** Where a new upload goes. */
export type UploadTarget = 'private' | 'public' | 'organization';

export type DocumentFormContext =
  /**
   * Account page: Private or Public, for everyone. Organization documents
   * are uploaded only in Settings → Documents (admins).
   */
  | { kind: 'account'; accountId: string; accountName: string }
  /** Settings → Documents: organization documents only. */
  | { kind: 'organization' };

export interface SavedOptions {
  /** false: the panel already told the user (partial failure). */
  announce: boolean;
  /**
   * Edit → Replace file: the old document's id. The backend can't swap a
   * document's file, so the new file is uploaded as a new document and the
   * old one deleted; the list drops this id.
   */
  replacedId?: string;
}

interface DocumentFormSheetProps {
  context: DocumentFormContext;
  /** Edit this document; null = upload new ones. */
  document: Document | null;
  onClose: () => void;
  /**
   * The updated document, or the documents uploaded. A multi-file upload
   * calls it once per Upload/Retry with every file that made it.
   */
  onSaved: (docs: Document[], options: SavedOptions) => void;
}

/** Files sent at the same time in a multi-file upload. */
const UPLOAD_CONCURRENCY = 3;

/**
 * Smart columns don't use documents yet, so "Use in → Smart columns" is shown
 * disabled ("Coming soon"). The `smart_columns` value stays in the types.
 */
const SMART_COLUMNS_AVAILABLE = false;

const SHARED_SETTINGS_NOTE =
  'The settings below apply to every selected file. You can change each document afterwards.';

/**
 * Right-hand panel to upload documents or edit one document's details.
 *
 * Upload: one ordinary file uses the single-file form. Several files, a zip,
 * or a mix switch to a list where each file can be ticked and renamed; the
 * browser opens zips, and each ticked file goes up through the normal upload
 * call (three at a time). Limits come from GET /documents/upload-rules.
 *
 * Mount it per open (key it) so the form starts fresh each time.
 */
export function DocumentFormSheet({
  context,
  document: existing,
  onClose,
  onSaved,
}: DocumentFormSheetProps) {
  const isEdit = existing !== null;
  const sheetRef = useRef<SheetHandle>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const loadedRules = useUploadRules();
  const rules = loadedRules ?? DEFAULT_UPLOAD_RULES;

  const targets: UploadTarget[] =
    context.kind === 'organization' ? ['organization'] : ['private', 'public'];

  // Single-file form, or the list (several files / a zip). Never both.
  const [single, setSingle] = useState<File | null>(null);
  // Edit → Replace file: the one file that takes the current one's place.
  const [replacement, setReplacement] = useState<File | null>(null);
  const [batch, setBatch] = useState<BatchFile[]>([]);
  const [reading, setReading] = useState(false);
  const [fileErrors, setFileErrors] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);

  const [name, setName] = useState(existing?.name ?? '');
  const [instructions, setInstructions] = useState(
    existing?.instructions ?? ''
  );
  const [target, setTarget] = useState<UploadTarget>(
    existing
      ? existing.scope === 'organization'
        ? 'organization'
        : existing.visibility
      : targets[0]
  );
  const [useIn, setUseIn] = useState<DocumentFeature[]>(
    existing?.use_in ?? ['chat']
  );
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const isOrg = target === 'organization';
  const account =
    context.kind === 'account' ? context.accountName : 'this account';
  const editingOrg = existing?.scope === 'organization';
  const listMode = batch.length > 0;
  const canPick = loadedRules !== null && !busy && !reading;

  async function pickFiles(list: FileList | File[] | null | undefined) {
    const picked = list ? Array.from(list) : [];
    if (picked.length === 0 || !canPick) return;
    setSubmitError(null);

    // One ordinary file, nothing listed yet: the single-file form.
    if (!listMode && picked.length === 1 && !isZipName(picked[0].name)) {
      const problem = validateDocumentFile(picked[0], rules);
      if (problem) {
        setFileErrors([problem]);
        return;
      }
      setFileErrors([]);
      setSingle(picked[0]);
      setName(defaultDocumentName(picked[0].name).slice(0, rules.name_max));
      return;
    }

    // Several files, a zip, or a mix: the list.
    setReading(true);
    const { rows, errors } = await filesToBatch(picked, rules);
    setBatch((prev) => {
      const merged = mergeBatch(prev, rows);
      const added = new Set(rows.map((r) => r.id));
      return tickWithinLimits(merged, rules, (f) => added.has(f.id));
    });
    setFileErrors(errors);
    setReading(false);
  }

  /** Edit → Replace file: exactly one ordinary file (no zip). */
  function pickReplacement(list: FileList | File[] | null | undefined) {
    const picked = list ? Array.from(list) : [];
    if (picked.length === 0 || !canPick) return;
    setSubmitError(null);
    const [file] = picked;
    const problem =
      picked.length > 1
        ? 'Choose one file to replace this document with.'
        : isZipName(file.name)
          ? 'A zip can’t replace a document. Choose one file.'
          : validateDocumentFile(file, rules);
    if (problem) {
      setFileErrors([problem]);
      return;
    }
    setFileErrors([]);
    setReplacement(file);
  }

  function patchFile(id: string, patch: Partial<BatchFile>) {
    setBatch((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  }

  function toggleFeature(feature: DocumentFeature) {
    setUseIn((prev) =>
      prev.includes(feature)
        ? prev.filter((f) => f !== feature)
        : [...prev, feature]
    );
  }

  const queued = batch.filter(willUpload);
  const anyUploaded = batch.some((f) => f.status === 'done');
  const isRetry =
    queued.length > 0 && queued.every((f) => f.status === 'failed');

  const canSubmit = isEdit
    ? Boolean(name.trim()) && !busy && (!replacement || canPick)
    : listMode
      ? queued.length > 0 && queued.every((f) => f.name.trim()) && canPick
      : Boolean(single) && Boolean(name.trim()) && canPick;

  /** The normal upload call for one file, with the shared settings. */
  function uploadOne(
    file: File,
    docName: string,
    onProgress?: (p: number) => void
  ): Promise<Document> {
    const input: UploadDocumentInput = {
      file,
      name: docName.trim(),
      instructions: instructions.trim(),
      useIn,
      onProgress,
    };
    return target === 'organization' || context.kind === 'organization'
      ? documentsApi.uploadOrganization(input)
      : documentsApi.uploadToAccount(context.accountId, {
          ...input,
          visibility: target,
        });
  }

  /** Sends the ticked files, three at a time. */
  async function submitBatch() {
    const queue = queued;
    const totalBytes = queue.reduce((sum, f) => sum + f.size, 0) || 1;
    const sent = new Map<string, number>();
    const showProgress = () =>
      setProgress(
        Math.round(
          ([...sent.values()].reduce((a, b) => a + b, 0) / totalBytes) * 100
        )
      );
    const uploaded: Document[] = [];
    let failed = 0;
    let next = 0;
    setProgress(0);

    async function worker() {
      while (next < queue.length) {
        const row = queue[next++];
        patchFile(row.id, { status: 'uploading', error: null });
        let file: File;
        try {
          file = await row.load();
        } catch {
          failed++;
          patchFile(row.id, {
            status: 'unreadable',
            selected: false,
            error: UNREADABLE_TEXT,
          });
          continue;
        }
        try {
          const doc = await uploadOne(file, row.name, (p) => {
            sent.set(row.id, (row.size * p) / 100);
            showProgress();
          });
          uploaded.push(doc);
          patchFile(row.id, { status: 'done' });
        } catch (error) {
          failed++;
          patchFile(row.id, {
            status: 'failed',
            error:
              error instanceof Error
                ? error.message
                : 'Something went wrong. Try again.',
          });
        }
        sent.set(row.id, row.size);
        showProgress();
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(UPLOAD_CONCURRENCY, queue.length) }, worker)
    );
    setProgress(null);

    if (failed === 0) {
      onSaved(uploaded, { announce: true });
      sheetRef.current?.requestClose();
      return;
    }
    if (uploaded.length > 0) onSaved(uploaded, { announce: false });
    toast.error(`${failed} of ${queue.length} files couldn’t be uploaded`, {
      description: 'The other files were uploaded. Check the list for details.',
    });
    setBusy(false);
  }

  /**
   * Edit → Replace file. There's no endpoint to swap a document's file, so
   * the new file is uploaded as a new document with the form's details, then
   * the old document is deleted. If the delete fails, the new one is kept
   * and the user is told the old one is still there.
   */
  async function submitReplacement(old: Document, file: File) {
    let uploaded: Document;
    try {
      setProgress(0);
      uploaded = await uploadOne(file, name, setProgress);
    } catch (error) {
      setProgress(null);
      setSubmitError(
        error instanceof Error
          ? error.message
          : 'Something went wrong. Try again.'
      );
      setBusy(false);
      return;
    }
    try {
      await documentsApi.remove(old.id);
      onSaved([uploaded], { announce: true, replacedId: old.id });
    } catch (error) {
      onSaved([uploaded], { announce: false });
      toast.error('The new file was uploaded, but the old one is still there', {
        description: `Delete “${old.name}” to finish replacing it. ${
          error instanceof Error ? error.message : ''
        }`.trim(),
      });
    }
    sheetRef.current?.requestClose();
  }

  async function submit() {
    if (!canSubmit) return;
    setBusy(true);
    setSubmitError(null);
    if (!existing && listMode) {
      await submitBatch();
      return;
    }
    if (existing && replacement) {
      await submitReplacement(existing, replacement);
      return;
    }
    try {
      let saved: Document;
      if (existing) {
        const changes = editChanges(existing, {
          name: name.trim(),
          instructions: instructions.trim(),
          visibility: target === 'public' ? 'public' : 'private',
          use_in: useIn,
        });
        saved =
          Object.keys(changes).length > 0
            ? await documentsApi.update(existing.id, changes)
            : existing;
      } else if (single) {
        setProgress(0);
        saved = await uploadOne(single, name, setProgress);
      } else {
        return;
      }
      onSaved([saved], { announce: true });
      sheetRef.current?.requestClose();
    } catch (error) {
      setProgress(null);
      setSubmitError(
        error instanceof Error
          ? error.message
          : 'Something went wrong. Try again.'
      );
      setBusy(false);
    }
  }

  const madePrivate =
    existing?.scope === 'account' &&
    existing.visibility === 'public' &&
    target === 'private';
  const showWho = existing ? !editingOrg : targets.length > 1;

  const plural = (n: number) => `${n} ${n === 1 ? 'file' : 'files'}`;
  const submitLabel = isEdit
    ? busy
      ? replacement
        ? 'Replacing…'
        : 'Saving…'
      : 'Save changes'
    : busy
      ? 'Uploading…'
      : !listMode || queued.length === 0
        ? 'Upload'
        : isRetry
          ? `Retry ${plural(queued.length)}`
          : `Upload ${plural(queued.length)}`;

  return (
    <Sheet
      ref={sheetRef}
      open
      onClose={onClose}
      wide={listMode}
      title={isEdit ? 'Edit document' : 'Upload documents'}
      description={
        context.kind === 'organization' || editingOrg
          ? 'Organization document — available on every account'
          : `For ${account}`
      }
      footer={
        <>
          <button
            type="button"
            onClick={() => sheetRef.current?.requestClose()}
            className="rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            {anyUploaded ? 'Close' : 'Cancel'}
          </button>
          <button
            type="submit"
            form="document-form"
            disabled={!canSubmit}
            className="flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy && (
              <Loader2 size={15} className="animate-spin" aria-hidden="true" />
            )}
            {submitLabel}
          </button>
        </>
      }
    >
      <form
        id="document-form"
        className="space-y-6"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Field label={isEdit || single ? 'File' : 'Files'} required={!isEdit}>
          {existing ? (
            <>
              {replacement ? (
                <FileCard
                  fileName={replacement.name}
                  size={replacement.size}
                  highlighted
                >
                  <button
                    type="button"
                    onClick={() => setReplacement(null)}
                    disabled={busy}
                    aria-label="Keep the current file"
                    title="Keep the current file"
                    className="rounded-lg p-1.5 text-gray-500 hover:bg-white hover:text-gray-700 disabled:opacity-50"
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </FileCard>
              ) : (
                <FileCard
                  fileName={existing.file_name}
                  size={existing.size_bytes}
                >
                  <button
                    type="button"
                    onClick={() => replaceInputRef.current?.click()}
                    disabled={!canPick}
                    className="flex shrink-0 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <RefreshCw size={13} aria-hidden="true" />
                    Replace file
                  </button>
                </FileCard>
              )}
              <input
                ref={replaceInputRef}
                type="file"
                accept={rules.allowed_extensions.join(',')}
                aria-label="Choose a replacement file"
                className="hidden"
                onChange={(e) => {
                  const picked = e.target.files
                    ? Array.from(e.target.files)
                    : [];
                  e.target.value = '';
                  pickReplacement(picked);
                }}
              />
              {replacement && (
                <Note icon={Info} tone="amber" className="mt-2">
                  Saving replaces “{existing.file_name}” with this file. The
                  document is uploaded again, so its status starts over.
                </Note>
              )}
            </>
          ) : single ? (
            <FileCard fileName={single.name} size={single.size} highlighted>
              <button
                type="button"
                onClick={() => setSingle(null)}
                disabled={busy}
                aria-label="Remove file"
                className="rounded-lg p-1.5 text-gray-500 hover:bg-white hover:text-gray-700 disabled:opacity-50"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </FileCard>
          ) : listMode ? (
            <FileSelectionList
              files={batch}
              rules={rules}
              busy={busy || reading}
              onChange={patchFile}
              onSelectAll={() =>
                setBatch((prev) => tickWithinLimits(prev, rules))
              }
              onClearSelection={() => setBatch(clearSelection)}
              onAddFiles={() => fileInputRef.current?.click()}
              onDropFiles={(files) => void pickFiles(files)}
            />
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={!canPick}
              onDragOver={(e) => {
                e.preventDefault();
                if (canPick) setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                void pickFiles(e.dataTransfer.files);
              }}
              className={`flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors disabled:cursor-wait ${
                dragging
                  ? 'border-brand-500 bg-brand-50'
                  : fileErrors.length > 0
                    ? 'border-red-300 bg-red-50/30'
                    : 'border-gray-200 bg-gray-50/50 hover:border-brand-300 hover:bg-brand-50/40'
              }`}
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-brand-600 shadow-xs ring-1 ring-gray-200">
                {reading || !loadedRules ? (
                  <Loader2
                    size={18}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Upload size={18} aria-hidden="true" />
                )}
              </span>
              <span className="text-sm font-medium text-gray-900">
                {reading ? (
                  'Reading files…'
                ) : (
                  <>
                    Drag and drop files or a .zip, or{' '}
                    <span className="text-brand-600">browse</span>
                  </>
                )}
              </span>
              <span className="text-xs text-gray-500">
                {SUPPORTED_TYPES_LABEL} · up to{' '}
                {formatBytes(rules.max_file_bytes)} each
              </span>
            </button>
          )}
          {listMode && reading && (
            <p
              className="mt-2 flex items-center gap-1.5 text-xs text-gray-500"
              aria-live="polite"
            >
              <Loader2 size={12} className="animate-spin" aria-hidden="true" />
              Reading files…
            </p>
          )}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={acceptAttribute(rules)}
            aria-label="Choose files"
            className="hidden"
            onChange={(e) => {
              const picked = e.target.files ? Array.from(e.target.files) : [];
              e.target.value = '';
              void pickFiles(picked);
            }}
          />
          {fileErrors.length > 0 && (
            <div role="alert" className="mt-2 space-y-1">
              {fileErrors.map((message) => (
                <p key={message} className="text-xs text-red-600">
                  {message}
                </p>
              ))}
            </div>
          )}
        </Field>

        {listMode ? (
          <Note icon={Info} tone="brand">
            {SHARED_SETTINGS_NOTE}
          </Note>
        ) : (
          <Field label="Name" required htmlFor="document-name">
            <input
              id="document-name"
              value={name}
              maxLength={rules.name_max}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. FY27 account plan"
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900 focus:border-brand-500 focus:outline-hidden focus:ring-2 focus:ring-brand-500/15"
            />
          </Field>
        )}

        <Field
          label="When to use"
          optional
          htmlFor="document-instructions"
          hint="Tell the AI when this document is relevant."
        >
          <textarea
            id="document-instructions"
            value={instructions}
            maxLength={rules.instructions_max}
            onChange={(e) => setInstructions(e.target.value)}
            rows={3}
            placeholder="e.g. Use for questions about contract terms, pricing tiers and renewal dates."
            className="w-full resize-none rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900 focus:border-brand-500 focus:outline-hidden focus:ring-2 focus:ring-brand-500/15"
          />
          <p className="mt-1 text-right text-[11px] text-gray-500">
            {instructions.length}/{rules.instructions_max}
          </p>
        </Field>

        {showWho ? (
          <Field label="Who can see it">
            <div
              className="grid gap-2 sm:grid-cols-2"
              role="radiogroup"
              aria-label="Who can see it"
            >
              {(isEdit
                ? (['private', 'public'] as UploadTarget[])
                : targets
              ).map((t) => (
                <OptionCard
                  key={t}
                  kind="radio"
                  selected={target === t}
                  onSelect={() => setTarget(t)}
                  icon={TARGET_ICON[t]}
                  title={TARGET_TITLE[t]}
                  description={targetDescription(t, account)}
                  wide={t === 'organization'}
                />
              ))}
            </div>
            {madePrivate && (
              <Note icon={Info} tone="amber" className="mt-2">
                Others lose access to it, and their settings for it are cleared.
              </Note>
            )}
          </Field>
        ) : (
          isOrg && (
            <Field label="Who can use it">
              <Note icon={Users}>
                Everyone in the organization, on every account.
              </Note>
            </Field>
          )
        )}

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
                  : target === 'private'
                    ? `The assistant can answer from it in your chats about ${account}.`
                    : `The assistant can answer from it in everyone's chats about ${account}.`
              }
            />
            <OptionCard
              kind="checkbox"
              selected={useIn.includes('smart_columns')}
              onSelect={() => toggleFeature('smart_columns')}
              // Smart columns don't use documents yet (not in this release).
              // Set SMART_COLUMNS_AVAILABLE to bring the option back.
              disabled={!SMART_COLUMNS_AVAILABLE}
              badge={SMART_COLUMNS_AVAILABLE ? undefined : 'Coming soon'}
              icon={Columns3}
              title={isOrg ? 'Standard smart columns' : 'Custom smart columns'}
              description={
                !SMART_COLUMNS_AVAILABLE
                  ? 'Smart columns can’t use documents yet.'
                  : isOrg
                    ? 'Standard smart columns use it on every account from their next refresh. Custom columns don’t use organization documents.'
                    : target === 'private'
                      ? `All your custom smart columns for ${account} use it from their next refresh.`
                      : `Everyone's custom smart columns for ${account} use it from their next refresh.`
              }
            />
          </div>
          {useIn.length === 0 && (
            <Note icon={Info} tone="amber" className="mt-2">
              The document is stored but the AI won’t use it.
            </Note>
          )}
        </Field>

        {progress !== null && (
          <div className="space-y-1.5" aria-live="polite">
            <div
              role="progressbar"
              aria-label="Upload progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
              className="h-1.5 overflow-hidden rounded-full bg-gray-100"
            >
              <div
                className="h-full rounded-full bg-brand-600 transition-[width]"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="text-xs text-gray-500">
              {progress < 100 ? `Uploading… ${progress}%` : 'Finishing upload…'}
            </p>
          </div>
        )}

        {submitError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {submitError}
          </div>
        )}
      </form>
    </Sheet>
  );
}

const TARGET_ICON: Record<UploadTarget, LucideIcon> = {
  private: Lock,
  public: Users,
  organization: Building2,
};

const TARGET_TITLE: Record<UploadTarget, string> = {
  private: 'Private',
  public: 'Public',
  organization: 'Organization',
};

function targetDescription(target: UploadTarget, account: string): string {
  switch (target) {
    case 'private':
      return 'Only you.';
    case 'public':
      return `Everyone who can open ${account}.`;
    case 'organization':
      return 'Everyone, on every account. Only administrators can change it.';
  }
}

/** PATCH body with only the fields that changed. */
function editChanges(
  doc: Document,
  next: {
    name: string;
    instructions: string;
    visibility: Document['visibility'];
    use_in: DocumentFeature[];
  }
): UpdateDocumentInput {
  const changes: UpdateDocumentInput = {};
  if (next.name !== doc.name) changes.name = next.name;
  if (next.instructions !== (doc.instructions ?? '')) {
    changes.instructions = next.instructions || null;
  }
  if (doc.scope === 'account' && next.visibility !== doc.visibility) {
    changes.visibility = next.visibility;
  }
  const sameUse =
    next.use_in.length === doc.use_in.length &&
    next.use_in.every((f) => doc.use_in.includes(f));
  if (!sameUse) changes.use_in = next.use_in;
  return changes;
}

// ---- Form bits -----------------------------------------------------------

function FileCard({
  fileName,
  size,
  highlighted,
  children,
}: {
  fileName: string;
  size: number;
  highlighted?: boolean;
  children?: ReactNode;
}) {
  return (
    <div
      className={`flex items-center gap-3 rounded-xl border p-3 ${
        highlighted
          ? 'border-brand-200 bg-brand-50/40'
          : 'border-gray-200 bg-gray-50/60'
      }`}
    >
      <FileBadge fileName={fileName} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-gray-900">{fileName}</p>
        <p className="text-xs text-gray-500">
          {KIND_LABEL[fileKind(fileName)]} · {formatBytes(size)}
        </p>
      </div>
      {children}
    </div>
  );
}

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
          {required && (
            <span className="ml-0.5 text-red-500" aria-hidden="true">
              *
            </span>
          )}
          {optional && (
            <span className="ml-1.5 text-xs font-normal text-gray-500">
              Optional
            </span>
          )}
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
  wide,
  disabled,
  badge,
}: {
  kind: 'radio' | 'checkbox';
  selected: boolean;
  onSelect: () => void;
  icon: LucideIcon;
  title: string;
  description: string;
  /** Span both columns of a two-column grid. */
  wide?: boolean;
  /** Shown but can't be chosen or changed. */
  disabled?: boolean;
  /** Small label next to the title, e.g. "Coming soon". */
  badge?: string;
}) {
  return (
    <button
      type="button"
      role={kind}
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
      className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-60 ${
        wide ? 'sm:col-span-2' : ''
      } ${
        selected
          ? 'border-brand-500 bg-brand-50/60 ring-1 ring-brand-500'
          : disabled
            ? 'border-gray-200 bg-gray-50'
            : 'border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50'
      }`}
    >
      <span
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
          selected ? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-500'
        }`}
      >
        <Icon size={16} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-gray-900">
          {title}
          {badge && (
            <span className="rounded-md bg-gray-200 px-1.5 py-0.5 text-[11px] font-medium text-gray-600">
              {badge}
            </span>
          )}
        </span>
        <span className="mt-0.5 block text-xs leading-relaxed text-gray-500">
          {description}
        </span>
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
    <div
      className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed ${tones[tone]} ${className}`}
    >
      <Icon size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}
