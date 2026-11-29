import { useEffect, useRef, useState } from 'react';

import { getSessionCookie } from './api';
import { API_URL } from './env';

const RECONNECT_AFTER_MS = 3000;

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

    async function connect() {
      const sessionCookie = await getSessionCookie();
      if (!isScreenOpen) return;

      // React Native lets a WebSocket carry headers, so the server can check
      // the same session cookie as on every other request.
      socket = new WebSocketWithHeaders(LIVE_URL, undefined, { headers: { Cookie: sessionCookie } });

      socket.onopen = () => {
        setIsLive(true);
        onChangeRef.current();
      };
      socket.onmessage = () => {
        onChangeRef.current();
      };
      socket.onclose = () => {
        setIsLive(false);
        if (isScreenOpen) {
          reconnectTimer = setTimeout(connect, RECONNECT_AFTER_MS);
        }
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
