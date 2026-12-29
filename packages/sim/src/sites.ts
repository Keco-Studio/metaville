import { dayOf, own, type Building, type Character, type Id, type WorldState } from '@metaville/shared';
import { clampNeed } from './effects';
import { num } from './expr';
import { countItem, createItem, destroyItem, moveCoins, newId } from './inventory';
import { holderOf } from './kinds';
import { distance, footprint } from './path';

// Whatever people build begins as marked ground and goes up a step at a time, from what is carried there.
// It takes a builder: one by trade, or somebody who learned it beside one.

/** Foundation, frame, walls, roof, and the last touches. */
export const SITE_STEPS = 5;
/** Steps worked beside a builder before someone can do it alone: one whole building. */
export const LESSONS = 5;
const BESIDE = 3;
export const isBuilder = (ch: Character): boolean => (ch.job === 'carpenter' && !ch.late) || (own(ch.skills, 'building') ?? 0) >= LESSONS;
const mayRaise = (ch: Character): boolean => isBuilder(ch);

const costOf = (s: WorldState, b: Building): [string, number][] => Object.entries(own(s.rules.buildings, b.kind)?.cost ?? {});
/** The builder who was asked, unless they are away for now: nobody can wait for them. */
export const builderOf = (s: WorldState, b: Building): Character | undefined => { const c = own(s.characters, b.site?.builder ?? null); return c?.lodged ? undefined : c; };
/** What still has to be brought. */
export const missing = (s: WorldState, b: Building): [string, number][] =>
  costOf(s, b).map(([i, n]): [string, number] => [i, n - (own(b.site?.has ?? {}, i) ?? 0)]).filter(([, n]) => n > 0);
/** Whether enough is there for the next step. */
export function ready(s: WorldState, b: Building, has: Record<string, number> = b.site!.has): boolean {
  const cost = costOf(s, b), all = cost.reduce((t, [, n]) => t + n, 0), there = cost.reduce((t, [i, n]) => t + Math.min(n, own(has, i) ?? 0), 0);
  return there >= Math.ceil((all * (b.site!.step + 1)) / SITE_STEPS);
}
/** In whole coins, as for all town work. */
export const fee = (s: WorldState): number => Math.floor(num(s.rules, 'work.public_wage'));
/** Who pays an invited builder: whoever is building, or the town for what everyone will use. */
const paysFor = (s: WorldState, b: Building, by: Character): Character | 'town' | null =>
  b.site!.builder !== by.id || b.ownerId === by.id ? null : forAll(b) ? 'town' : own(s.characters, b.ownerId) ?? null;
/** Built for everyone, whoever began it. */
export const forAll = (b: Building): boolean => isShared(b.kind) || b.forTown === true;
/** A place where something is made, as against somebody's home. */
const isWorkplace = (s: WorldState, b: Building): boolean => Object.values(s.rules.recipes).some(r => r.building === b.kind);
/** Whether it is anybody's to sell: a place to work in, and neither a home, by its kind or because somebody lives there, nor everyone's, nor half built. */
export const canBeSold = (s: WorldState, b: Building): boolean => !b.site && !forAll(b) && b.kind !== 'house' && b.kind !== 'hut' && isWorkplace(s, b) && !Object.values(s.characters).some(c => c.homeId === b.id);
export const isShared = (kind: string): boolean => kind === 'market' || kind === 'well';

const purseOf = (s: WorldState, payer: Character | 'town'): number => (payer === 'town' ? s.treasury : payer.coins);

/** Why they can do nothing there now, or null if they can. */
export function siteRefusal(s: WorldState, b: Building, by: Character): 'no_item' | 'not_allowed' | 'no_coins' | null {
  if (missing(s, b).some(([i]) => countItem(s, holderOf(by), i) > 0)) return null;
  if (!ready(s, b)) return 'no_item';
  if (!mayRaise(by)) return 'not_allowed';
  const payer = paysFor(s, b, by);
  return payer && purseOf(s, payer) < fee(s) ? 'no_coins' : null;
}
export const canWorkOn = (s: WorldState, b: Building, by: Character): boolean => siteRefusal(s, b, by) === null;

/** What would come of their work there now: what they put down, and whether they then do the next step. Changes nothing. */
export function workThere(s: WorldState, b: Building, by: Character): { brings: [item: Id, qty: number][]; steps: boolean } {
  const brings = missing(s, b).map(([i, n]): [Id, number] => [i, Math.min(n, countItem(s, holderOf(by), i))]).filter(([, n]) => n > 0), has = { ...b.site!.has }; for (const [i, n] of brings) has[i] = (own(has, i) ?? 0) + n;
  const payer = paysFor(s, b, by); return { brings, steps: ready(s, b, has) && mayRaise(by) && !(payer && purseOf(s, payer) < fee(s)) };
}
/** Puts down what they carry for it, and does the next step if there is enough and they know how. Says who learned to build by it. */
export function workOn(s: WorldState, b: Building, by: Character): { /** What they put down. */ goods: string[]; brought: number; stepped: boolean; learned: Id[] } {
  let brought = 0; const goods: string[] = [], { brings, steps } = workThere(s, b, by);
  for (const [i, qty] of brings) {
    destroyItem(s, holderOf(by), i, qty); b.site!.has[i] = (own(b.site!.has, i) ?? 0) + qty; brought += qty; goods.push(i);
  }
  if (brought > 0 && !b.site!.hands?.includes(by.id)) (b.site!.hands ??= []).push(by.id);
  const payer = paysFor(s, b, by), wage = fee(s), learned: Id[] = [];
  if (!steps) return { goods, brought, stepped: false, learned };
  if (payer) moveCoins(s, payer === 'town' ? { kind: 'treasury' } : holderOf(payer), holderOf(by), wage);
  b.site!.step++; by.built = (by.built ?? 0) + 1;
  // Whoever is building it or brought something for it, and stays to lend a hand, learns by that. Passing by teaches nothing.
  for (const p of Object.values(s.characters)) {
    if (p === by || (p.id !== b.ownerId && !b.site!.hands?.includes(p.id)) || (isBuilder(p) || p.status !== 'awake' || distance(p.pos, footprint(s.rules, b)) > BESIDE)) continue;
    p.skills.building = clampNeed((own(p.skills, 'building') ?? 0) + 1);
    if (isBuilder(p)) learned.push(p.id);
  }
  return { goods, brought, stepped: true, learned };
}

/** What is left of the hut when its owner has a house: some of the wood, for whoever wants it. */
export function pullDown(s: WorldState, hut: Building): void {
  delete s.buildings[hut.id];
  const id = newId(s, 'g');
  s.piles[id] = { id, pos: { x: hut.pos.x + 1, y: hut.pos.y + 1 }, items: [], day: dayOf(s.tick) };
  createItem(s, { kind: 'pile', id }, 'wood', 3);
}
