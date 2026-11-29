import { useEffect, useRef, useState } from 'react';

import { fetchMyMembership, getSessionCookie } from './api';
import { API_URL } from './env';

/** Wait this long before the first reconnect, then twice as long each time, up to the maximum. */
const FIRST_RECONNECT_DELAY_MS = 3_000;
const MAX_RECONNECT_DELAY_MS = 30_000;

/** "http://host" -> "ws://host" and "https://host" -> "wss://host". */
const LIVE_URL = `${API_URL.replace('http', 'ws')}/api/live`;

/**
 * React Native's WebSocket accepts request headers as a third argument.
 * TypeScript only knows the web browser version, which does not, so the
 * extra argument is described here.
 */
const WebSocketWithHeaders = WebSocket as unknown as new (
  url: string,
  protocols: undefined,
  options: { headers: Record<string, string> },
) => WebSocket;

/** How long to wait before reconnect number `failedAttempts`: 3 s, 6 s, 12 s ... 30 s. */
export function reconnectDelayMs(failedAttempts: number): number {
  const delay = FIRST_RECONNECT_DELAY_MS * 2 ** Math.max(0, failedAttempts - 1);
  return Math.min(delay, MAX_RECONNECT_DELAY_MS);
}

/**
 * Keeps a WebSocket open to the server while a screen is on display, and
 * calls onChange whenever a punch in the admin's organisation changes
 * (Exercise 6: push instead of polling).
 *
 * onChange is also called every time the connection opens. That covers the
 * events missed while the phone was offline: after reconnecting, the screen
 * refetches and is up to date again.
 *
 * Returns true while the live connection is up.
 */
export function useLiveUpdates(onChange: () => void): boolean {
  const [isLive, setIsLive] = useState(false);

  // Always call the newest onChange without reopening the connection for it.
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    let isScreenOpen = true;
    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let failedAttempts = 0;

    async function connect() {
      const sessionCookie = await getSessionCookie();
      if (!isScreenOpen) return;

      // React Native lets a WebSocket carry headers, so the server can check
      // the same session cookie as on every other request.
      socket = new WebSocketWithHeaders(LIVE_URL, undefined, { headers: { Cookie: sessionCookie } });

      socket.onopen = () => {
        failedAttempts = 0;
        setIsLive(true);
        onChangeRef.current();
      };
      socket.onmessage = () => {
        onChangeRef.current();
      };
      socket.onclose = () => {
        setIsLive(false);
        if (!isScreenOpen) return;

        failedAttempts += 1;
        // The server may be refusing the connection because the session has
        // expired or the user is no longer a manager. A WebSocket cannot say
        // why it closed, so an ordinary request is made: its answer signs
        // the user out (401) or reloads their role (403) through the usual paths.
        fetchMyMembership().catch(() => {});
        reconnectTimer = setTimeout(connect, reconnectDelayMs(failedAttempts));
      };
    }

    connect();

    // Unsubscribe when leaving the screen.
    return () => {
      isScreenOpen = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, []);

  return isLive;
}
