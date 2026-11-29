import * as Network from 'expo-network';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import { createPunchRepository } from './punch-repository';
import type { PunchDraft, PunchView } from './types';

type PunchesState = {
  /** Today's punches, oldest first, including ones still waiting to sync. */
  today: PunchView[];
  /** False until the list has been loaded once. */
  isLoaded: boolean;
  pendingCount: number;
  isSyncing: boolean;
  /** Saves a punch on the phone, then tries to send it straight away. */
  recordPunch: (draft: PunchDraft) => Promise<void>;
  /** The "Sync now" button: tries every queued punch immediately. */
  syncNow: () => Promise<void>;
  /** Reloads today's list from the server. */
  refresh: () => Promise<void>;
};

const PunchesContext = createContext<PunchesState | null>(null);

type PunchesProviderProps = {
  userId: string;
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
export function PunchesProvider({ userId, children }: PunchesProviderProps) {
  const repository = useMemo(() => createPunchRepository(userId), [userId]);
  const [today, setToday] = useState<PunchView[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);

  const refresh = useCallback(async () => {
    setToday(await repository.listToday());
    setPendingCount(await repository.countPending());
    setIsLoaded(true);
  }, [repository]);

  const syncAndRefresh = useCallback(
    async (force: boolean) => {
      setIsSyncing(true);
      await repository.sync({ force });
      await refresh();
      setIsSyncing(false);
    },
    [repository, refresh],
  );

  const recordPunch = useCallback(
    async (draft: PunchDraft) => {
      // 1. Write to the phone first: from here the punch cannot be lost.
      await repository.record(draft);
      // 2. Show it at once as "Waiting to sync"...
      await refresh();
      // 3. ...then try to deliver it in the background. The screen does not
      //    wait for the network; if delivery fails the punch stays queued.
      void syncAndRefresh(true);
    },
    [repository, refresh, syncAndRefresh],
  );

  const syncNow = useCallback(() => syncAndRefresh(true), [syncAndRefresh]);

  useEffect(() => {
    // Trigger 1: the app has just started. Scheduled rather than called
    // directly, so the first screen is drawn before any syncing begins.
    const startupTimer = setTimeout(() => syncAndRefresh(false), 0);

    // Trigger 2: the app came back to the foreground.
    const appStateSubscription = AppState.addEventListener('change', (appState) => {
      if (appState === 'active') {
        syncAndRefresh(false);
      }
    });

    // Trigger 3: the network came back.
    const networkSubscription = Network.addNetworkStateListener((networkState) => {
      if (networkState.isConnected) {
        syncAndRefresh(true);
      }
    });

    return () => {
      clearTimeout(startupTimer);
      appStateSubscription.remove();
      networkSubscription.remove();
    };
  }, [syncAndRefresh]);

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
