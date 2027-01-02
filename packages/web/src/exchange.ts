import type { Id, WorldEvent } from '@metaville/shared';

/** One thing on its way between two people. Whoever is not a person, such as the town, is left out. */
export type Passing = { what: string; from?: Id; to?: Id };
/** Base duration for the handover animation, in milliseconds. */
export const PASS_MS = 1900;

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
