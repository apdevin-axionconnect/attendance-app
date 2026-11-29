import { Stack } from 'expo-router';

/** Screens for signed-out users: sign-in and sign-up. */
export default function AuthLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
