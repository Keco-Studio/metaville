import type { ClientMessage, ServerMessage } from '@metaville/shared';

const RETRY_SECONDS = [1, 2, 4, 5];
/** The server speaks at least once a second, so this long without a word means the line is dead. */
const QUIET_MS = 5000;

const unpack = (bytes: ArrayBuffer): Promise<string> => new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();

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
    const mine = ws = new WebSocket(url); heard = performance.now();
    ws.binaryType = 'arraybuffer';
    // The whole world comes compressed. What follows it waits until it is unpacked, so that all is told in order.
    let before: Promise<void> | null = null;
    ws.onmessage = e => {
      heard = performance.now();
      const data = e.data as string | ArrayBuffer;
      if (typeof data === 'string' && !before) return tell(data);
      const next = (before ?? Promise.resolve()).then(async () => { const text = typeof data === 'string' ? data : await unpack(data); if (ws === mine && mine.onmessage) tell(text); }).catch(() => { if (ws === mine && mine.onmessage) lost(); }).then(() => { if (before === next) before = null; });
      before = next;
    };
    const tell = (text: string): void => {
      const m = JSON.parse(text) as ServerMessage;
      onMessage(m);
      // Live means the world has been drawn, not just that a socket opened.
      if (m.t === 'world') { tries = 0; onStatus('live'); }
    };
    ws.onclose = lost;
  };
  open();
  let looked = performance.now();
  setInterval(() => {
    const now = performance.now();
    // If the page itself stood still, what was said meanwhile has not been read yet. Listen afresh before giving up.
    if (now - looked > 2500) heard = Math.max(heard, now);
    looked = now;
    if (now - heard > QUIET_MS) lost();
  }, 1000);
  return { send: m => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m)); } };
}
