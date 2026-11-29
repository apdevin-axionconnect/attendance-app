import { reloadAppAsync } from 'expo';
import { useEffect } from 'react';
import { Appearance, AppState } from 'react-native';

import { isDarkLook } from './tokens';

/**
 * Keeps the app's look in step with the phone's light or dark setting.
 *
 * The colours are chosen once at start-up (see tokens.ts). When the person
 * comes back to the app and the phone has switched since, the app restarts
 * itself, which takes a moment and picks the other palette.
 *
 * shortcut: the switch happens on returning to the app, not while it is
 * open on screen, so nothing restarts in the middle of taking a selfie.
 * Upgrade to a theme hook if the look must change instantly.
 */
export function useFollowPhoneLook() {
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      const phoneIsDark = Appearance.getColorScheme() === 'dark';
      if (state === 'active' && phoneIsDark !== isDarkLook) {
        reloadAppAsync('The phone switched between light and dark');
      }
    });
    return () => subscription.remove();
  }, []);
}
