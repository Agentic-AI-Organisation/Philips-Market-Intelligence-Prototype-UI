import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from '~/prototype/router';

import { deepDiveState, type DeepDiveHandoff } from '~/utils/deepDive';

/**
 * "Deep dive": run `prepare` (fetch the source tags, build the question),
 * then open the Chat Assistant, which starts a new chat with that question
 * (see ChatAssistant's handoff). `onStarted` runs just before navigating,
 * e.g. to close the dialog. A failure stays on screen as `error`.
 */
export function useDeepDive(onStarted?: () => void) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const busyRef = useRef(false);
  const onStartedRef = useRef(onStarted);
  onStartedRef.current = onStarted;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const start = useCallback(
    async (prepare: () => Promise<DeepDiveHandoff>) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setError(null);
      try {
        const handoff = await prepare();
        if (!mountedRef.current) return; // closed while loading
        // Close first, navigate last. Closing can itself navigate (the
        // Account page's Insights tab keeps the open insight in ?insight=,
        // so its close is a setSearchParams). Run after the deep-dive
        // navigation, that close replaced it with "?tab=insights" and no
        // router state, so Chat Assistant opened without the question.
        onStartedRef.current?.();
        navigate('/chat-assistant', { state: deepDiveState(handoff) });
      } catch (err) {
        if (!mountedRef.current) return;
        setError(
          `Couldn't start a deep dive. ${
            err instanceof Error ? err.message : ''
          }`.trim()
        );
      } finally {
        busyRef.current = false;
        if (mountedRef.current) setBusy(false);
      }
    },
    [navigate]
  );

  return { start, busy, error };
}
