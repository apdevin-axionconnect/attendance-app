import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { request } from './api';

/**
 * Push notification set-up for this phone (Exercise 8).
 *
 * Push does not work in Expo Go, only in a development or release build.
 * Every function here checks for that and quietly does nothing in Expo Go,
 * so the rest of the app keeps working there. The notifications library is
 * loaded only when it can be used, for the same reason.
 */

const SAVED_TOKEN_KEY = 'attendance.pushToken';
const ANDROID_CHANNEL_ID = 'default';

/** The app screens a notification is allowed to open. Anything else is ignored. */
const NOTIFICATION_SCREENS = ['/', '/leave', '/leave-approvals'] as const;
export type NotificationScreen = (typeof NOTIFICATION_SCREENS)[number];

/** True in a real build on a real phone, the only place push can work. */
export function isPushSupported(): boolean {
  const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
  return !isExpoGo && Device.isDevice && Platform.OS !== 'web';
}

/**
 * Asks for permission, gets this phone's push token and saves it on the
 * server. Called after sign-in. Returns without doing anything if the user
 * says no; the app works without notifications.
 */
export async function registerForPushNotifications(): Promise<void> {
  if (!isPushSupported()) {
    return;
  }
  const Notifications = await import('expo-notifications');

  // Show notifications even while the app is open on screen.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
      name: 'Attendance',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }

  const permission = await Notifications.requestPermissionsAsync();
  if (!permission.granted) {
    return;
  }

  // The project id is written into app.json by "eas init". Without it Expo
  // cannot issue a token, so say so plainly instead of failing silently.
  const projectId = Constants.expoConfig?.extra?.eas?.projectId;
  if (!projectId) {
    console.warn('Push notifications are off: run "eas init" so app.json has an EAS project id.');
    return;
  }
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });

  await request('PUT', '/api/push-token', { token, platform: Platform.OS });
  // Remembered so it can be deleted from the server at sign-out.
  await SecureStore.setItemAsync(SAVED_TOKEN_KEY, token);
}

/**
 * Removes this phone's token from the server. Called just before sign-out,
 * while the session is still valid, so the phone stops receiving
 * notifications meant for the account that is leaving.
 */
export async function unregisterFromPushNotifications(): Promise<void> {
  const token = await SecureStore.getItemAsync(SAVED_TOKEN_KEY);
  if (!token) {
    return;
  }
  try {
    await request('DELETE', '/api/push-token', { token });
  } catch {
    // Offline or already signed out. The server also drops tokens that Expo
    // reports as dead, so a leftover token does not last.
  }
  await SecureStore.deleteItemAsync(SAVED_TOKEN_KEY);
}

/**
 * Calls onOpen with the screen to show whenever the user taps a
 * notification, including the tap that launched the app from closed.
 * Returns a function that stops listening.
 */
export async function listenForNotificationTaps(onOpen: (screen: NotificationScreen) => void): Promise<() => void> {
  if (!isPushSupported()) {
    return () => {};
  }
  const Notifications = await import('expo-notifications');

  function openScreenFrom(response: { notification: { request: { content: { data?: Record<string, unknown> } } } }) {
    const screen = response.notification.request.content.data?.screen;
    const allowedScreen = NOTIFICATION_SCREENS.find((allowed) => allowed === screen);
    if (allowedScreen) {
      onOpen(allowedScreen);
    }
  }

  // The app was closed and this tap opened it.
  const launchResponse = await Notifications.getLastNotificationResponseAsync();
  if (launchResponse) {
    openScreenFrom(launchResponse);
    // Forget it once handled, so signing in as someone else on this phone
    // does not open the previous person's notification again.
    await Notifications.clearLastNotificationResponseAsync();
  }

  // The app was already running.
  const subscription = Notifications.addNotificationResponseReceivedListener(openScreenFrom);
  return () => subscription.remove();
}
