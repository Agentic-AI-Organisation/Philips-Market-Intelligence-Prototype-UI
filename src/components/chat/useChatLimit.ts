import { useCallback, useEffect, useState } from 'react';

import { getUserId } from '~/utils/chatIdentity';
import {
  getChatUsage,
  recordChatMessage,
  subscribeChatUsage,
  type ChatUsage,
} from '~/utils/chatLimit';

/**
 * Which popup to show: usage details, the warning, the limit notice (with
 * a way to start a new chat), or just the new-chat prompt.
 */
export type ChatLimitDialogKind = 'usage' | 'warning' | 'reached' | 'choose';

export interface ChatLimitState extends ChatUsage {
  /** The popup to render: a notice just triggered, or one asked for. */
  dialog: ChatLimitDialogKind | null;
  /** Opens the usage details (the header indicator, "View usage"). */
  showUsage: () => void;
  /** Opens the prompt to start a new, blank chat. */
  showNewChatOptions: () => void;
  closeDialog: () => void;
  /**
   * Counts a message about to be sent in `chatId` (`seen` = the user's
   * messages already in it). False = the chat is at its limit, don't send.
   * Pops up the warning / limit notice when this message reaches it.
   */
  trySend: (chatId: string, seen: number) => boolean;
}

/**
 * Message usage of the chat on screen (src/utils/chatLimit.ts), kept up to
 * date across Chat Assistant, the AI Assistant and other tabs.
 *
 * @param chatId the open chat, or null for a new one not sent yet
 * @param seen the user's messages in it that are on screen
 */
export function useChatLimit(
  chatId: string | null,
  seen: number
): ChatLimitState {
  const userId = getUserId();
  const [, setTick] = useState(0);
  const [notice, setNotice] = useState<'warning' | 'reached' | null>(null);
  const [view, setView] = useState<'usage' | 'choose' | null>(null);

  useEffect(() => subscribeChatUsage(() => setTick((t) => t + 1)), []);

  // Re-read on every render (a small localStorage read); the subscription
  // re-renders when a count changes.
  const usage = getChatUsage(userId, chatId, seen);

  // A choice the user asked for wins over the notice that offered it.
  const dialog: ChatLimitState['dialog'] =
    view === 'choose' ? 'choose' : (notice ?? view);

  const showUsage = useCallback(() => setView('usage'), []);

  const showNewChatOptions = useCallback(() => {
    setNotice(null);
    setView('choose');
  }, []);

  const closeDialog = useCallback(() => {
    setView(null);
    setNotice(null);
  }, []);

  const trySend = useCallback(
    (sendChatId: string, sendSeen: number) => {
      const { allowed, usage: after } = recordChatMessage(
        userId,
        sendChatId,
        sendSeen
      );
      if (!allowed) return false;
      // Each notice pops up once: when the message that reaches it is sent.
      if (after.used === after.limit) setNotice('reached');
      else if (after.used === after.warnAt) setNotice('warning');
      return true;
    },
    [userId]
  );

  return {
    ...usage,
    dialog,
    showUsage,
    showNewChatOptions,
    closeDialog,
    trySend,
  };
}
