import { useState } from 'react';

import { NoteApiError, notesApi, type NoteSummary } from '~/api/notes';
import { ConfirmDialog } from '~/components/admin/ConfirmDialog';
import { toast } from '~/components/admin/toast';

import { errorText } from './noteFormat';

/**
 * "Delete note?" confirmation and the DELETE call. `onDeleted` runs after
 * the note is gone (also when it was already gone: 404).
 */
export function useDeleteNote(onDeleted: (id: string) => void) {
  const [target, setTarget] = useState<Pick<
    NoteSummary,
    'id' | 'display_title'
  > | null>(null);
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    if (!target) return;
    setBusy(true);
    try {
      await notesApi.remove(target.id);
      toast.success('Note deleted', {
        description: `“${target.display_title}” was deleted.`,
        tone: 'danger',
      });
      setTarget(null);
      onDeleted(target.id);
    } catch (error) {
      if (error instanceof NoteApiError && error.isNotFound) {
        setTarget(null);
        onDeleted(target.id);
        return;
      }
      toast.error('Couldn’t delete the note', {
        description: errorText(error),
      });
    } finally {
      setBusy(false);
    }
  };

  const dialog = (
    <ConfirmDialog
      open={target !== null}
      title="Delete note?"
      confirmLabel="Delete"
      busyLabel="Deleting…"
      busy={busy}
      onCancel={() => setTarget(null)}
      onConfirm={() => void confirm()}
    >
      <p>
        Are you sure you want to delete “{target?.display_title}”? This action
        cannot be undone, and the note will no longer be available to the AI
        assistant.
      </p>
    </ConfirmDialog>
  );

  return { ask: setTarget, dialog };
}
