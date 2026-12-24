import { useCallback, useEffect, useRef, useState } from "react";

/** Loads data, keeps it while refreshing, and optionally polls while the page is visible. */
export function useLoad<T>(load: () => Promise<T>, key: string, pollMs?: number) {
  const [state, setState] = useState<{ key: string; data?: T; error?: string }>({ key });
  const loadRef = useRef(load);
  const latest = useRef(0);
  useEffect(() => {
    loadRef.current = load;
  });

  const reload = useCallback(async () => {
    const turn = ++latest.current;
    try {
      const data = await loadRef.current();
      if (turn === latest.current) setState({ key, data });
    } catch (cause) {
      // A failed refresh keeps what is already on screen.
      const error = cause instanceof Error ? cause.message : "Something went wrong";
      if (turn === latest.current) setState((current) => (current.key === key && current.data !== undefined ? current : { key, error }));
    }
  }, [key]);

  useEffect(() => {
    void reload();
    const timer = pollMs ? window.setInterval(() => !document.hidden && void reload(), pollMs) : undefined;
    return () => {
      // `latest` is a counter, not a DOM node: raising it makes any running request stale.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      latest.current++;
      window.clearInterval(timer);
    };
  }, [reload, pollMs]);

  /** Shows a result the caller already has, and ignores any older request still running. */
  const setData = useCallback(
    (data: T) => {
      latest.current++;
      setState({ key, data });
    },
    [key],
  );

  const current = state.key === key ? state : { key };
  return { data: current.data, error: current.error, loading: current.data === undefined && !current.error, reload, setData };
}
