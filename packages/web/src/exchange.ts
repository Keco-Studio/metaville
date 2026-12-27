import type { Id, WorldEvent } from '@metaville/shared';

/** One thing on its way between two people. Whoever is not a person, such as the town, is left out. */
export type Passing = { what: string; from?: Id; to?: Id };
/** How long it takes, and how far apart two may be and still hand it over. */
export const PASS_MS = 1900;
const REACH = 420, ARC = 66, RISE = 24;

const both = (what: string, from: Id | undefined, to: Id | undefined): Passing => ({ what, ...(from ? { from } : {}), ...(to ? { to } : {}) });
/** "3 herbs and 5 coins", as a swap is told. */
const bundle = (text: unknown): string[] => String(text).split(' and ').flatMap(x => { const what = /^\d+ (.+)$/.exec(x)?.[1]; return what ? [what === 'coins' ? 'coin' : what] : []; });

/** What changed hands, and which way. */
export function passings(e: WorldEvent): Passing[] {
  const a = e.actorId, b = e.targetId, item = String(e.data.item);
  switch (e.type) {
    case 'item_sold': return [both(item, a, b), both('coin', b, a)];
    // The town gives some of it on at once, which is told apart.
    case 'town_bought': return [both(item, a, b), both('coin', undefined, a)];
    case 'gave': return [both(item, a, b)];
    case 'worked': return [both('coin', b, a)];
    case 'traded': return [...bundle(e.data.got).map(x => both(x, b, a)), ...bundle(e.data.gave).map(x => both(x, a, b))];
    default: return [];
  }
}

type Point = { x: number; y: number };
/** Where it is when part `k` of the time has gone, and how clearly it is seen; null when it is over or nobody is there. */
export function along(k: number, from: Point | undefined, to: Point | undefined): Point & { alpha: number } | null {
  if (k > 1 || (!from && !to)) return null;
  const alpha = Math.min(1, (1 - k) * 5);
  if (from && to && Math.hypot(to.x - from.x, to.y - from.y) <= REACH) {
    const s = k * k * (3 - 2 * k);
    return { x: from.x + (to.x - from.x) * s, y: from.y + (to.y - from.y) * s - Math.sin(Math.PI * k) * ARC, alpha };
  }
  // Bought on the market, with the seller elsewhere: it comes up above whoever gets it.
  const at = to ?? from!;
  return { x: at.x, y: at.y - ARC - RISE * k, alpha };
}
