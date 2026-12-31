import { useEffect, useRef, useState } from 'react';
import type { WsClientMessage, WsServerMessage } from '../../shared/types';

export type WsStatus = 'connected' | 'reconnecting' | 'offline';

interface UseRealtimeOptions {
  rooms: string[];
  staffToken: string | null;
  onMessage: (msg: WsServerMessage) => void;
}

export function useRealtime({ rooms, staffToken, onMessage }: UseRealtimeOptions): WsStatus {
  const [status, setStatus] = useState<WsStatus>('reconnecting');
  const wsRef = useRef<WebSocket | null>(null);
  const onMessageRef = useRef(onMessage);
  const roomsRef = useRef(rooms);
  const tokenRef = useRef(staffToken);

  onMessageRef.current = onMessage;
  roomsRef.current = rooms;
  tokenRef.current = staffToken;

  useEffect(() => {
    let closedByUnmount = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    function send(msg: WsClientMessage): void {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify(msg));
      }
    }

    function connect(): void {
      if (closedByUnmount) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        attempt = 0;
        setStatus('connected');
        if (tokenRef.current) {
          send({ type: 'auth', token: tokenRef.current });
        }
        for (const room of roomsRef.current) {
          send({ type: 'subscribe', room });
        }
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(String(event.data)) as WsServerMessage;
          onMessageRef.current(parsed);
        } catch {
          // Ignore malformed server message
        }
      };

      ws.onclose = () => {
        if (closedByUnmount) return;
        setStatus('reconnecting');
        const delay = Math.min(1000 * 2 ** attempt, 10_000);
        attempt += 1;
        retryTimer = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    connect();

    return () => {
      closedByUnmount = true;
      if (retryTimer) clearTimeout(retryTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, []);

  // Re-sync room subscriptions when route changes
  useEffect(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    for (const room of rooms) {
      ws.send(JSON.stringify({ type: 'subscribe', room }));
    }
    return () => {
      if (ws.readyState === WebSocket.OPEN) {
        for (const room of rooms) {
          ws.send(JSON.stringify({ type: 'unsubscribe', room }));
        }
      }
    };
  }, [rooms.join('|')]);

  // Authenticate WebSocket connection when staff signs in/out
  useEffect(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (staffToken) {
      ws.send(JSON.stringify({ type: 'auth', token: staffToken }));
    } else {
      ws.send(JSON.stringify({ type: 'unsubscribe', room: 'staff' }));
    }
  }, [staffToken]);

  return status;
}
