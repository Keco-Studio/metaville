import type { Id, WorldEvent } from '@metaville/shared';

/** One thing on its way between two people. Whoever is not a person, such as the town, is left out. */
export type Passing = { what: string; from?: Id; to?: Id };
/** How long it takes, and how far apart two may be and still hand it over. */
export const PASS_MS = 1900;
const REACH = 420, ARC = 66, RISE = 24, ASIDE = 56;

const both = (what: string, from: Id | undefined, to: Id | undefined): Passing => ({ what, ...(from ? { from } : {}), ...(to ? { to } : {}) });
/** "3 herbs and 5 coins", as a swap is told. */
const bundle = (text: unknown): string[] => String(text).split(' and ').flatMap(x => { const what = /^\d+ (.+)$/.exec(x)?.[1]; return what ? [what === 'coins' ? 'coin' : what] : []; });

/** What changed hands, and which way. */
export function passings(e: WorldEvent): Passing[] {
  const a = e.actorId, b = e.targetId, /** Whoever stands behind the counter. */ seller = e.data.keeper === undefined ? a : String(e.data.keeper), item = String(e.data.item);
  switch (e.type) {
    // Left at the counter for whoever ordered it, and fetched from there later.
    case 'item_sold': if (e.data.kept) return [both(item, a, undefined), both('coin', undefined, a)]; return [both(item, seller, b), both('coin', b, seller)];
    // The town gives some of it on at once, which is told apart.
    case 'town_bought': return [...(e.data.kept ? [] : [both(item, seller, b)]), both('coin', undefined, seller)];
    case 'offer_withdrawn': return e.data.kept ? [both(item, undefined, a)] : [];
    case 'gave': return [both(item, a, b)];
    case 'public_work': return [both('coin', undefined, a)];
    case 'worked': return [both('coin', b, a)];
    case 'traded': return [...bundle(e.data.got).map(x => both(x, b, a)), ...bundle(e.data.gave).map(x => both(x, a, b))];
    default: return [];
  }
}

type Point = { x: number; y: number };
/** Where it is when part `k` of the time has gone, and how clearly it is seen; null when it is over or nobody is there. */
export function along(k: number, from: Point | undefined, to: Point | undefined): Point & { alpha: number } | null {
  if (k > 1 || (!from && !to)) return null;
  const fade = (part: number): number => Math.min(1, (1 - part) * 5), alpha = fade(k);
  if (from && to && Math.hypot(to.x - from.x, to.y - from.y) <= REACH) {
    const s = k * k * (3 - 2 * k);
    return { x: from.x + (to.x - from.x) * s, y: from.y + (to.y - from.y) * s - Math.sin(Math.PI * k) * ARC, alpha };
  }
  // Bought on the market, with the seller elsewhere: it goes off to the side of the one, then comes up above the other.
  const leaves = from && (!to || k < 0.5), part = from && to ? (k * 2) % 1 : k;
  if (leaves) return { x: from.x + ASIDE * part, y: from.y - Math.sin(Math.PI * part) * ARC / 2, alpha: fade(part) };
  return { x: to!.x, y: to!.y - ARC - RISE * part, alpha: fade(part) };
}
