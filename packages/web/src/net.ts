import type { ClientMessage, ServerMessage } from '@metaville/shared';

const RETRY_SECONDS = [1, 2, 4, 5];
/** The server speaks at least once a second, so this long without a word means the line is dead. */
const QUIET_MS = 5000;

/** Stays connected, trying again whenever the server goes away. */
export function connect(
  url: string, onMessage: (m: ServerMessage) => void, onStatus: (s: 'live' | 'reconnecting') => void,
): { send(m: ClientMessage): void } {
  let ws: WebSocket, tries = 0, heard = 0;
  const lost = (): void => {
    // Let go of the old socket completely: a dead one may take minutes to admit it has closed.
    ws.onmessage = ws.onclose = null; ws.close();
    heard = Infinity;
    onStatus('reconnecting');
    setTimeout(open, RETRY_SECONDS[Math.min(tries++, RETRY_SECONDS.length - 1)]! * 1000);
  };
  const open = (): void => {
    ws = new WebSocket(url); heard = performance.now();
    ws.onmessage = e => {
      heard = performance.now();
      const m = JSON.parse(String(e.data)) as ServerMessage;
      onMessage(m);
      // Live means the world has been drawn, not just that a socket opened.
      if (m.t === 'world') { tries = 0; onStatus('live'); }
    };
    ws.onclose = lost;
  };
  open();
  setInterval(() => { if (performance.now() - heard > QUIET_MS) lost(); }, 1000);
  return { send: m => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m)); } };
}
