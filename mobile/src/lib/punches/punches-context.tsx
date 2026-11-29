import * as Network from 'expo-network';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import { createPunchRepository } from './create-punch-repository';
import type { PunchRepository } from './punch-repository';
import type { PunchDraft, PunchView } from './types';

type PunchesState = {
  /** Today's punches, oldest first, including ones still waiting to sync. */
  today: PunchView[];
  /**
   * False until the list has been read from the phone. Until then nobody
   * knows whether the person is clocked in, so the clock buttons stay off.
   */
  isLoaded: boolean;
  pendingCount: number;
  isSyncing: boolean;
  /** Saves a punch on the phone, then tries to send it in the background. */
  recordPunch: (draft: PunchDraft) => Promise<void>;
  /** The "Sync now" button: tries every queued punch immediately. */
  syncNow: () => Promise<void>;
  /** Reloads today's list from the server. */
  refresh: () => Promise<void>;
};

const PunchesContext = createContext<PunchesState | null>(null);

type PunchesProviderProps = {
  userId: string;
  /** Tests pass a stand-in. The app leaves this out and gets the real one. */
  repository?: PunchRepository;
  children: ReactNode;
};

/**
 * Gives screens today's punches and runs the sync worker (Exercise 5).
 *
 * Sync runs at three moments: when the app starts or returns to the
 * foreground, when the network comes back, and when the user taps
 * "Sync now". Screens only ever talk to the PunchRepository behind this
 * provider, never to the server directly.
 */
export function PunchesProvider({ userId, repository: givenRepository, children }: PunchesProviderProps) {
  const repository = useMemo(() => givenRepository ?? createPunchRepository(userId), [givenRepository, userId]);
  const [today, setToday] = useState<PunchView[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);

  /** Shows what the phone itself knows. Instant, and needs no connection. */
  const showPhoneCopy = useCallback(async () => {
    setToday(await repository.listTodayFromPhone());
    setPendingCount(await repository.countPending());
    setIsLoaded(true);
  }, [repository]);

  const refresh = useCallback(async () => {
    setToday(await repository.listToday());
    setPendingCount(await repository.countPending());
    setIsLoaded(true);
  }, [repository]);

  const syncAndRefresh = useCallback(
    async (force: boolean) => {
      setIsSyncing(true);
      try {
        await repository.sync({ force });
        await refresh();
      } finally {
        // Always cleared, so a failure can never leave "Sync now" spinning.
        setIsSyncing(false);
      }
    },
    [repository, refresh],
  );

  const recordPunch = useCallback(
    async (draft: PunchDraft) => {
      // 1. Write to the phone first: from here the punch cannot be lost.
      await repository.record(draft);
      // 2. Show it at once as "Waiting to sync", from the phone's own copy,
      //    so the screen never waits for the network.
      await showPhoneCopy();
      // 3. Then try to deliver it in the background. If that fails the
      //    punch simply stays queued.
      syncAndRefresh(true).catch(() => {});
    },
    [repository, showPhoneCopy, syncAndRefresh],
  );

  const syncNow = useCallback(async () => {
    await syncAndRefresh(true).catch(() => {});
  }, [syncAndRefresh]);

  useEffect(() => {
    // Trigger 1: the app has just started. The phone's own copy is shown
    // first, so the right clock buttons appear at once even with no
    // connection; only then is the server asked.
    const startupTimer = setTimeout(() => {
      showPhoneCopy()
        .then(() => syncAndRefresh(false))
        .catch(() => {});
    }, 0);

    // Trigger 2: the app came back to the foreground.
    const appStateSubscription = AppState.addEventListener('change', (appState) => {
      if (appState === 'active') {
        syncAndRefresh(false).catch(() => {});
      }
    });

    // Trigger 3: the network came back.
    const networkSubscription = Network.addNetworkStateListener((networkState) => {
      if (networkState.isConnected) {
        syncAndRefresh(true).catch(() => {});
      }
    });

    return () => {
      clearTimeout(startupTimer);
      appStateSubscription.remove();
      networkSubscription.remove();
    };
  }, [showPhoneCopy, syncAndRefresh]);

  return (
    <PunchesContext.Provider
      value={{ today, isLoaded, pendingCount, isSyncing, recordPunch, syncNow, refresh }}>
      {children}
    </PunchesContext.Provider>
  );
}

export function usePunches(): PunchesState {
  const state = useContext(PunchesContext);
  if (!state) {
    throw new Error('usePunches must be used inside PunchesProvider.');
  }
  return state;
}
