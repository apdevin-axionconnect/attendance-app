import { Stack } from 'expo-router';

import { screenOptions } from '@/theme/tokens';

/** Screens for signed-out users: sign-in and sign-up. */
export default function AuthLayout() {
  return <Stack screenOptions={screenOptions} />;
}
