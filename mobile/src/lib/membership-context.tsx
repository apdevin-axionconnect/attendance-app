import * as Network from 'expo-network';
import { createContext, type ReactNode, useCallback, useContext, useEffect } from 'react';
import { AppState } from 'react-native';

import { fetchMyMembership, type Membership, onForbidden } from './api';
import { useAsyncData } from './use-async-data';

type MembershipState = {
  /** The user's organisation and role, or null if they have none yet. */
  membership: Membership | null;
  /**
   * Call after creating or joining an organisation, so the app picks up the
   * new role. Throws if the server could not be reached.
   */
  reloadMembership: () => Promise<void>;
};

const MembershipContext = createContext<MembershipState | null>(null);

type MembershipProviderProps = {
  /** The signed-in user. Their membership is saved on the phone under this id. */
  userId: string;
  /** Shown while the membership is loading for the first time. */
  loadingView: ReactNode;
  /** Builds the view shown when the membership could not be loaded and none is saved. */
  renderError: (message: string, retry: () => void) => ReactNode;
  children: ReactNode;
};

/**
 * Loads the signed-in user's membership and shares it with every screen
 * below. This is the "role in app state" from Exercise 2: screens read it
 * with useMembership() instead of each asking the server.
 *
 * The last answer is saved on the phone. If the app is opened with no
 * connection, that saved copy is used, so the person can still reach Home
 * and clock in offline. The error screen appears only when there is no
 * connection AND nothing saved (a first launch with no network).
 *
 * The membership is checked again whenever something suggests it may have
 * changed: the app returns to the foreground, the network comes back, or
 * the server refuses a request (403), which is what happens when an admin
 * changes this user's role or removes them.
 */
export function MembershipProvider({ userId, loadingView, renderError, children }: MembershipProviderProps) {
  const { data, error, isLoading, reload } = useAsyncData(fetchMyMembership, {
    cacheKey: `membership:${userId}`,
  });

  useEffect(() => {
    const appStateSubscription = AppState.addEventListener('change', (appState) => {
      if (appState === 'active') {
        reload();
      }
    });
    const networkSubscription = Network.addNetworkStateListener((networkState) => {
      if (networkState.isConnected) {
        reload();
      }
    });
    const stopListeningForForbidden = onForbidden(() => {
      reload();
    });

    return () => {
      appStateSubscription.remove();
      networkSubscription.remove();
      stopListeningForForbidden();
    };
  }, [reload]);

  const reloadMembership = useCallback(async () => {
    const succeeded = await reload();
    if (!succeeded) {
      throw new Error("Couldn't refresh your organisation. Check your connection and try again.");
    }
  }, [reload]);

  if (isLoading) {
    return loadingView;
  }
  if (data === undefined) {
    return renderError(error ?? 'Could not load your organisation.', reload);
  }

  return (
    <MembershipContext.Provider value={{ membership: data, reloadMembership }}>
      {children}
    </MembershipContext.Provider>
  );
}

export function useMembership(): MembershipState {
  const state = useContext(MembershipContext);
  if (!state) {
    throw new Error('useMembership must be used inside MembershipProvider.');
  }
  return state;
}

/** For screens that only exist once the user belongs to an organisation. */
export function useCurrentMembership(): Membership {
  const { membership } = useMembership();
  if (!membership) {
    throw new Error('This screen needs a membership. Check the guard in app/(app)/_layout.tsx.');
  }
  return membership;
}
