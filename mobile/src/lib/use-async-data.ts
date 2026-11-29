import { useCallback, useEffect, useState } from 'react';

type AsyncData<T> = {
  /** undefined until the first load finishes. */
  data: T | undefined;
  /** A message to show the user, or null when the last load worked. */
  error: string | null;
  /** True only during the first load, before there is anything to show. */
  isLoading: boolean;
  /** Loads again, keeping the current data on screen meanwhile. Resolves to false if it failed. */
  reload: () => Promise<boolean>;
};

/**
 * Loads data from the server when a screen opens, and tracks the three
 * states every screen must handle: loading, error and ready.
 *
 * `load` must be a stable function (for example one exported from
 * lib/api.ts), otherwise the data would be fetched again on every render.
 */
export function useAsyncData<T>(load: () => Promise<T>): AsyncData<T> {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Ignore an answer that arrives after the screen has closed.
    let isCurrent = true;

    load()
      .then((loaded) => {
        if (isCurrent) setData(loaded);
      })
      .catch((failure: Error) => {
        if (isCurrent) setError(failure.message);
      });

    return () => {
      isCurrent = false;
    };
  }, [load]);

  const reload = useCallback(async () => {
    try {
      setData(await load());
      setError(null);
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Something went wrong.');
      return false;
    }
  }, [load]);

  return { data, error, isLoading: data === undefined && error === null, reload };
}
