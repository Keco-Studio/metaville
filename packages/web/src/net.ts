import type { ClientMessage, ServerMessage } from '@metaville/shared';

const RETRY_SECONDS = [1, 2, 4, 5];

/** Stays connected, trying again whenever the server goes away. */
export function connect(
  url: string, onMessage: (m: ServerMessage) => void, onStatus: (s: 'live' | 'reconnecting') => void,
): { send(m: ClientMessage): void } {
  let ws: WebSocket, tries = 0;
  const open = (): void => {
    ws = new WebSocket(url);
    ws.onmessage = e => {
      const m = JSON.parse(String(e.data)) as ServerMessage;
      onMessage(m);
      // Live means the world has been drawn, not just that a socket opened.
      if (m.t === 'world') { tries = 0; onStatus('live'); }
    };
    ws.onclose = () => {
      onStatus('reconnecting');
      setTimeout(open, RETRY_SECONDS[Math.min(tries++, RETRY_SECONDS.length - 1)]! * 1000);
    };
  };
  open();
  return { send: m => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m)); } };
}
