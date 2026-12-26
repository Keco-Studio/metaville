import type { ServerMessage } from '@metaville/shared';
import { $, el } from './panel';

type Seen = { world: string; tick: number };
/** Half an hour. Shorter absences are not worth a box. */
const LONG = 9000, KEEP_MS = 30_000, KEY = 'metaville-seen';

// Some browsers keep nothing for us, or throw at the attempt. Then there is just never anything to catch up on.
function read(): Seen | null { try { const x = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Seen | null; return x && typeof x.world === 'string' && Number.isInteger(x.tick) ? x : null; } catch { return null; } }
function keep(x: Seen): void { try { localStorage.setItem(KEY, JSON.stringify(x)); } catch { /* see above */ } }

/** Remembers how far this viewer has watched, and tells them what they missed. */
export function away(tickNow: () => number): { arrive(m: Extract<ServerMessage, { t: 'world' }>): void; close(): boolean } {
  const box = $('away');
  let world = '', focus: HTMLElement | null = null;
  const close = (): boolean => { if (box.hidden) return false; box.hidden = true; focus?.focus(); return true; };
  const save = (): void => { if (world && !document.hidden) keep({ world, tick: tickNow() }); };
  box.onclick = close;
  setInterval(save, KEEP_MS);
  // A page nobody looks at goes on receiving the town, but its viewer has seen none of it.
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (world) keep({ world, tick: tickNow() }); } else if (world) look(tickNow()); });

  function look(tick: number): void {
    const seen = read();
    keep({ world, tick });
    if (!seen || seen.world !== world || tick - seen.tick < LONG) return;
    fetch(`/api/since?world=${encodeURIComponent(world)}&tick=${seen.tick}`).then(async r => {
      const { days, lines } = await r.json() as { days: number; lines: string[] };
      if (!r.ok || lines.length === 0) return;
      $('away-time').textContent = days < 1 ? 'Less than a day went by in town.' : `${days} ${days === 1 ? 'day' : 'days'} went by in town.`;
      box.querySelector('ul')!.replaceChildren(...lines.map(l => el('li', l)));
      focus = document.activeElement as HTMLElement | null;
      box.hidden = false; box.querySelector('button')!.focus();
    }).catch(() => { /* Missing the news is no reason to stop the town. */ });
  }
  return { close, arrive(m) { world = m.world; if (!document.hidden) look(m.tick); } };
}
