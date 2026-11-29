import { useCallback, useEffect, useState } from 'react';

import { readCachedAnswer, writeCachedAnswer } from './local-cache';

type AsyncData<T> = {
  /** undefined until there is something to show. */
  data: T | undefined;
  /** A message to show the user, or null when the last load worked. */
  error: string | null;
  /** True while there is nothing to show yet and nothing has failed. */
  isLoading: boolean;
  /** True when `data` is the phone's saved copy because the server could not be reached. */
  isFromCache: boolean;
  /** Loads again, keeping the current data on screen meanwhile. Resolves to false if it failed. */
  reload: () => Promise<boolean>;
};

type Options = {
  /**
   * When set, each successful answer is saved on the phone under this key,
   * and used again if a later load fails. Include the user's id in the key.
   */
  cacheKey?: string;
};

type LoadState<T> = {
  /** The loader this state belongs to. See the note in the hook. */
  source: (() => Promise<T>) | null;
  data: T | undefined;
  error: string | null;
  isFromCache: boolean;
};

const NOTHING_LOADED = { source: null, data: undefined, error: null, isFromCache: false };

function messageOf(failure: unknown): string {
  return failure instanceof Error ? failure.message : 'Something went wrong.';
}

/**
 * Loads data from the server when a screen opens, and tracks the three
 * states every screen must handle: loading, error and ready.
 *
 * `load` must be a stable function (for example one exported from
 * lib/api.ts, or wrapped in useCallback), otherwise the data would be
 * fetched again on every render.
 */
export function useAsyncData<T>(load: () => Promise<T>, options: Options = {}): AsyncData<T> {
  const { cacheKey } = options;
  const [state, setState] = useState<LoadState<T>>(NOTHING_LOADED);
  const [isReloading, setIsReloading] = useState(false);

  /** Asks the server; on failure falls back to the phone's saved copy, if any. */
  const fetchOrFallBack = useCallback(async (): Promise<LoadState<T>> => {
    try {
      const data = await load();
      if (cacheKey) {
        // Saving is a convenience. If it fails, the fresh data is still shown.
        writeCachedAnswer(cacheKey, data).catch(() => {});
      }
      return { source: load, data, error: null, isFromCache: false };
    } catch (failure) {
      const saved = cacheKey ? await readCachedAnswer<T>(cacheKey).catch(() => undefined) : undefined;
      return { source: load, data: saved, error: messageOf(failure), isFromCache: saved !== undefined };
    }
  }, [load, cacheKey]);

  useEffect(() => {
    // Ignore an answer that arrives after the screen has closed or `load` changed.
    let isCurrent = true;
    fetchOrFallBack().then((loaded) => {
      if (isCurrent) setState(loaded);
    });
    return () => {
      isCurrent = false;
    };
  }, [fetchOrFallBack]);

  // When `load` changes (for example the report moves to another month),
  // the old answer belongs to the old question. Treating it as "nothing
  // loaded" stops last month's rows showing under this month's title.
  const current = state.source === load ? state : (NOTHING_LOADED as LoadState<T>);

  const reload = useCallback(async () => {
    setIsReloading(true);
    const loaded = await fetchOrFallBack();
    setIsReloading(false);
    setState((previous) => {
      // A reload that failed, with nothing saved on the phone either, keeps
      // what was already on screen. (A successful answer always replaces it,
      // even when that answer is "null", such as "no organisation any more".)
      const hasNothingToShow = loaded.error !== null && loaded.data === undefined;
      const canKeepPrevious = hasNothingToShow && previous.source === loaded.source;
      return canKeepPrevious ? { ...loaded, data: previous.data, isFromCache: previous.isFromCache } : loaded;
    });
    return loaded.error === null;
  }, [fetchOrFallBack]);

  return {
    data: current.data,
    error: current.error,
    // Also true while retrying after a failure, so "Try again" visibly does something.
    isLoading: current.data === undefined && (current.error === null || isReloading),
    isFromCache: current.isFromCache,
    reload,
  };
}
