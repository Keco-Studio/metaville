import { own, piecesOf, type Action, type Building, type Character, type WorldState } from '@metaville/shared';

/** Planks for each plain piece, and the pieces in the order they come into a home. */
export const FURNISH_PLANKS = 8;
export const PIECES = ['a chair', 'a chest of drawers', 'a shelf of books', 'a painting', 'a tall clock', 'a tree in a pot'] as const;
/** What the finer ones are made of: colours from berries, works of ore, a pot of stone for a young tree. */
const MADE_OF: Record<number, [item: string, n: number][]> = { 3: [['plank', 2], ['berries', 4]], 4: [['plank', 4], ['ore', 3]], 5: [['stone', 4], ['wood', 1]] };
export const materials = (s: WorldState, piece: number): [item: string, n: number][] => (s.ownParts && MADE_OF[piece]) || [['plank', FURNISH_PLANKS]];
/** So many are for anybody, and do them good. The finer ones after those are for looking at, and only where people began with nothing. */
export const USEFUL_PIECES = 3;
/** Coins from which people want finer things. */
const FINE = 200, /** What they have for it already counts for as much apiece. What can be eaten does not: they carry that anyway. */ A_PART = 10;
/** For so many days a new piece holds, and after that one in so many breaks each day: they last about ten days. */
export const HOLDS = 3, ONE_IN = 7;
/** Coins from which a nicer home is worth thinking about. */
export const PLENTY = 150;

/** How much of the usual sleep is needed, and how much of the usual risk of a cold is left, in a home with so many useful pieces. */
export const sleepShare = (comfort = 0): number => 1 - Math.min(USEFUL_PIECES, comfort) * 0.1;
export const homeCold = (comfort = 0): number => 0.25 * (1 - Math.min(USEFUL_PIECES, comfort) * 0.2);

/** How many of the pieces that do them good stand there. */
export const usefulIn = (b: Building | undefined): number => (b ? piecesOf(b).filter(i => i < USEFUL_PIECES).length : 0);
/** The first one that is missing. */
export const nextPiece = (b: Building): number => { const there = piecesOf(b); let i = 0; while (there.includes(i)) i++; return i; };
/** What the next piece takes, in words. */
export const madeOf = (s: WorldState, b: Building): string => materials(s, nextPiece(b)).map(([item, n]) => `${n} ${item}${n > 1 && (item === 'plank' || item === 'stone') ? 's' : ''}`).join(' and ');
/** What they still lack for the next piece. `holds` is how much they have of something and can use. */
export const lacking = (s: WorldState, b: Building, holds: (item: string) => number): [item: string, n: number][] => materials(s, nextPiece(b)).map(([item, n]): [string, number] => [item, n - holds(item)]).filter(([, n]) => n > 0);
const isNameless = (a: Action): a is Extract<Action, { furnishId: string }> => a.type === 'build' && 'furnishId' in a && a.piece === undefined;
/** Names the piece wherever a plan does not say which: the next one that is missing, and after it the next. So each is made for the price it had when it was chosen. */
export function namePieces(s: WorldState, plan: Action[], /** What they are at already. */ doing?: Action): Action[] {
  if (!s.ownParts) return plan;
  const taken: Record<string, number[]> = {};
  const name = (a: Action): Action => {
    const b = a.type === 'build' && 'furnishId' in a ? own(s.buildings, a.furnishId) : undefined; if (!b) return a;
    const there = taken[b.id] ??= [...piecesOf(b)]; if ('piece' in a && a.piece !== undefined) { there.push(a.piece); return a; }
    let piece = 0; while (there.includes(piece)) piece++; there.push(piece);
    return piece < PIECES.length ? { ...a, piece } as Action : a;
  };
  if (doing) name(doing);
  return plan.map(name);
}
/**
 * From here on fine furniture is made of its own things. For a town saved before that, once its past has been replayed as it was.
 * What nobody has named yet was agreed to for planks alone. The plain pieces still cost that. A finer one is let go, and so is one more than there is room for: nothing is taken.
 */
export function useOwnParts(s: WorldState): void {
  if (s.ownParts || !own(s.rules.buildings, 'hut')) return;
  s.ownParts = true;
  for (const c of Object.values(s.characters)) {
    const all = c.current ? [c.current.action, ...c.plan] : c.plan; if (!all.some(isNameless)) continue;
    const named = namePieces(s, all), kept = named.map((a, i) => (!isNameless(all[i]!) || ('piece' in a && a.piece! < USEFUL_PIECES) ? a : null));
    if (c.current) { const now = kept.shift()!; if (now) c.current.action = now; else c.current = null; }
    c.plan = kept.filter(a => a !== null);
  }
}
/** Gives a date to those that have none, and changes one. */
export function setPiece(b: Building, i: number, tick: number | null): void {
  b.pieces ??= Object.fromEntries(piecesOf(b).map(k => [k, -1]));
  if (tick === null) delete b.pieces[i]; else b.pieces[i] = tick;
  b.comfort = Object.keys(b.pieces).length;
}

/** The home someone could still add a piece to. */
export function plainHome(s: WorldState, ch: Character): Building | undefined {
  const b = own(s.buildings, ch.homeId);
  return b && b.kind === 'house' && b.ownerId === ch.id && nextPiece(b) < (own(s.rules.buildings, 'hut') ? PIECES.length : USEFUL_PIECES) ? b : undefined;
}
/** The same, if they feel the want of it. */
export function wantsPiece(s: WorldState, ch: Character): Building | undefined {
  const b = plainHome(s, ch); if (!b || nextPiece(b) < USEFUL_PIECES) return b;
  const has = (item: string): number => ch.items.reduce((n, k) => n + (k.item === item ? k.qty : 0), 0);
  // With all of it in hand it only has to be put up.
  if (s.ownParts && ch.coins >= PLENTY - 50 && lacking(s, b, has).length === 0) return b;
  return ch.coins + materials(s, nextPiece(b)).reduce((sum, [item, n]) => sum + (own(s.rules.items, item)?.feeds ? 0 : Math.min(n, has(item)) * A_PART), 0) >= FINE ? b : undefined;
}
