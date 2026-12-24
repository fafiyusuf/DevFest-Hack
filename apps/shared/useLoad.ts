import { QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

/** One cache per app. Going back to a screen shows what was there, and refreshes it. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Screens show the error with a "try again" button, also when the phone says it is offline.
      retry: false,
      networkMode: "always",
    },
  },
});

/** Loads data through TanStack Query, keeps it while refreshing, and optionally polls while the page is visible. */
export function useLoad<T>(load: () => Promise<T>, key: string, pollMs?: number) {
  const client = useQueryClient();
  const { data, error, refetch, isFetchedAfterMount } = useQuery<T>({ queryKey: [key], queryFn: load, refetchInterval: pollMs ?? false });

  const reload = useCallback(async () => {
    await refetch();
  }, [refetch]);

  /** Shows a result the caller already has, and ignores any older request still running. */
  const setData = useCallback(
    (next: T) => {
      void client.cancelQueries({ queryKey: [key] });
      client.setQueryData<T>([key], () => next);
    },
    [client, key],
  );

  return {
    data,
    // A failed refresh keeps what is already on screen.
    error: data === undefined && error ? error.message || "Something went wrong" : undefined,
    loading: data === undefined && !error,
    /** False while only an earlier visit's data is shown. Forms wait for it, so they never start from old values. */
    fresh: isFetchedAfterMount,
    reload,
    setData,
  };
}

/** Everything one account loaded, so the next account on this device starts empty. */
export const forgetAllBut = (kept: string) => queryClient.resetQueries({ predicate: (query) => query.queryKey[0] !== kept });
