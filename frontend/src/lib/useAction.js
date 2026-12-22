import { useCallback, useState } from 'react';

/**
 * The three states one page's work passes through — waiting, then done or refused — kept in one
 * place, so every page hands the same three to the same two sheets instead of writing a note of
 * its own. A page calls run(operation, work); ActionOverlays draws whatever came back.
 */
export default function useAction() {
  const [action, setAction] = useState({ busy: false, op: null, done: false, failure: null });

  const run = useCallback(async (op, work) => {
    setAction({ busy: true, op, done: false, failure: null });
    try {
      const value = await work();
      setAction({ busy: false, op, done: true, failure: null });
      return { ok: true, value };
    } catch (failure) {
      setAction({ busy: false, op, done: false, failure });
      return { ok: false, failure };
    }
  }, []);

  const close = useCallback(() => setAction({ busy: false, op: null, done: false, failure: null }), []);

  return { ...action, run, close };
}
