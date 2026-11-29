import { createContext, type ReactNode, useCallback, useContext, useEffect } from 'react';
import { AppState } from 'react-native';

import { fetchMyMembership, type Membership } from './api';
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
  /** Shown while the membership is loading for the first time. */
  loadingView: ReactNode;
  /** Builds the view shown when the membership could not be loaded. */
  renderError: (message: string, retry: () => void) => ReactNode;
  children: ReactNode;
};

/**
 * Loads the signed-in user's membership once and shares it with every
 * screen below. This is the "role in app state" from Exercise 2: screens
 * read it with useMembership() instead of each asking the server.
 */
export function MembershipProvider({ loadingView, renderError, children }: MembershipProviderProps) {
  const { data, error, isLoading, reload } = useAsyncData(fetchMyMembership);

  // An admin can change this user's role or remove them at any time, so the
  // membership is checked again whenever the app comes back to the foreground.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (appState) => {
      if (appState === 'active') {
        reload();
      }
    });
    return () => subscription.remove();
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
