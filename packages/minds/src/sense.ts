import { own, type Action, type ActionError, type Building, type Character, type Id, type WorldState } from '@metaville/shared';
import { byHand, countItem, distance, explainTo, gainFrom, holderOf, mayUse, tile, usable, yields } from '@metaville/sim';
import { aKind, barred, enough, nowhereToHave, placeName, plenty } from './observe';
import { Rehearsal } from './rehearse';

/** What may be otherwise by the time they get there. */
const PASSING = new Set<ActionError>(['asleep', 'busy']);
/** Coins this would hand over to somebody. */
const pays = (a: Action): number => (a.type === 'trade' && 'give' in a ? a.give.coins : 0);
/** The part of a plan that can be done and makes sense, gone through step by step as it would go; and why the first of the others cannot be. */
export function tried(s: WorldState, id: Id, plan: readonly Action[]): { real: Action[]; /** Coins they meant to hand over and would not have by then. */ broke: { a: Action; coins: number } | null; why: string; /** When it would all be done, and how they would be then. */ end: number; me: Character; /** It takes longer than can be looked ahead. */ over: boolean } {
  const r = new Rehearsal(s, id), real: Action[] = []; let why = '', lost = false, broke: { a: Action; coins: number } | null = null;
  for (const asked of plan) {
    // Words planned for right after a deed are about it.
    if (lost && asked.type === 'talk') continue;
    lost = false;
    const a = placed(r.s, r.me, asked), senseless = pointless(r.s, r.me, a);
    if (senseless) { why ||= senseless; lost = a.type !== 'talk'; continue; }
    const error = r.do(a);
    // It cannot be followed any further. What they would say and pay after that waits until they think again.
    if (r.lost && r.me.status === 'awake') { if (pays(a)) while (real.at(-1)?.type === 'talk') real.pop(); else real.push(a); why ||= 'That is too much for one plan. Do the first part of it now.'; break; }
    if (!error || PASSING.has(error)) { real.push(a); continue; }
    r.undo();
    // So late anything else may have changed, but not that they cannot pay.
    if (r.over && error !== 'no_coins') { real.push(a); continue; }
    if (error === 'no_coins' && pays(asked)) broke ??= { a: asked, coins: r.me.coins };
    why ||= `${a.type === 'post_offer' && error === 'bad_target' ? 'There is no market here yet.' : explainTo(r.s, r.me, error, a)} (${a.type}) Do something that you can do now.`; lost = a.type !== 'talk';
  }
  return { real, broke, why, over: r.over, end: r.s.tick, me: r.me };
}
/** Where no workshop is named, or one that is no use, the nearest they may work in will do. And whoever sells a place sells it on the terms of now. */
function placed(s: WorldState, me: Character, a: Action): Action {
  // They say yes to what they were told it leaves them with, and to no less.
  if (a.type === 'trade' && 'accept' in a) { const p = own(s.proposals, a.accept), gain = p?.place ? gainFrom(s, p) : null; return gain === null ? a : { ...a, atLeast: gain }; }
  if (a.type !== 'craft' || !own(s.rules.recipes, a.recipe)?.building) return byHand(s, a);
  const to = own(s.buildings, a.targetId), kind = s.rules.recipes[a.recipe]!.building;
  if (to && (barred(s, me, to) || (to.kind === kind && usable(s, to)))) return a;
  const other = workshop(s, me.id, a.recipe); return other ? { ...a, targetId: other } : a;
}
/** Why there is no sense in it, though the rules might let them. */
export function pointless(s: WorldState, me: Character, a: Action): string | null {
  if (a.type === 'craft') {
    const r = own(s.rules.recipes, a.recipe), out = r?.out ?? '', n = plenty(s, me, out), at = own(s.buildings, a.targetId), kind = r?.building;
    if (n > 0) return `You have ${n} ${out} unsold. Do something else than make more of it.`;
    if (at && barred(s, me, at)) return keptOut(s, me, at);
    if (kind && !(at?.kind === kind && usable(s, at))) {
      const all = Object.values(s.buildings).filter(b => b.kind === kind), theirs = all.find(b => usable(s, b)); if (theirs) return keptOut(s, me, theirs);
      return `${out[0]!.toUpperCase()}${out.slice(1)} takes ${aKind(kind)}, and ${all.some(b => !b.site) ? 'the one here has to be repaired first' : 'none stands here. Nobody can make it now'}. Do something else.`;
    }
  }
  if (a.type === 'trade' && 'want' in a && a.want.item !== null && nowhereToHave(s, a.want.item, me)) return `Nobody in town can sell you ${a.want.item}, and nobody can make it now. Do something else than ask for it.`;
  const paid = paidFor(s, me, a), item = paid || gathered(s, a), n = item ? enough(s, me, item, paid ? onTheWay(s, me, item, a) : 0) : 0;
  if (n === 0) return null;
  const mine = countItem(s, holderOf(me), item) === 0 && Object.values(s.offers).find(o => o.by === me.id && o.side === 'sell' && o.item === item);
  return mine ? `You have ${n} ${item} up for sale already. If you need it, take some back: ${JSON.stringify({ type: 'take_offer', offerId: mine.id, qty: 1 })}.` : `You have ${n} ${item} already${paid && countItem(s, holderOf(me), item) < n ? ', or on the way' : ''}. Do something else than ${paid ? 'buy' : 'get'} more.`;
}
const keptOut = (s: WorldState, me: Character, b: Building): string => `Only ${own(s.characters, b.ownerId)?.name ?? 'its owner'} may use ${placeName(s, b.id, me.id)}. Buy what is made there, or do something else.`;
/** What they have ordered or asked for against coins and may still get. Asking the same person again takes the place of asking before. */
const onTheWay = (s: WorldState, me: Character, item: string, a: Action): number =>
  Object.values(s.offers).reduce((n, o) => n + (o.by === me.id && o.side !== 'sell' && o.item === item ? o.qty : 0), 0)
  + Object.values(s.proposals).reduce((n, p) => n + (p.kind === 'trade' && p.from === me.id && p.want.item === item && p.give.coins > 0 && !(a.type === 'trade' && 'want' in a && a.targetId === p.to) ? p.want.qty : 0), 0);
/** What they would get by gathering. Digging and sowing bring nothing yet. */
function gathered(s: WorldState, a: Action): string { const n = a.type === 'gather' ? own(s.nodes, a.targetId) : undefined; return a.type === 'gather' && n && !n.tilled ? yields(s, a) ?? '' : ''; }
/** What they would pay coins for by this, or nothing. */
function paidFor(s: WorldState, me: Character, a: Action): string {
  if (a.type === 'post_offer') return a.side === 'buy' ? a.item : '';
  if (a.type === 'take_offer') { const o = own(s.offers, a.offerId); return o && o.side === 'sell' && o.by !== me.id ? o.item : ''; }
  if (a.type !== 'trade') return '';
  if ('want' in a) return a.give.coins > 0 ? a.want.item ?? '' : '';
  if ('buildingId' in a) return '';
  const p = own(s.proposals, a.accept);
  return p?.kind === 'trade' && p.want.coins > 0 ? p.give.item ?? '' : '';
}
/** The nearest building where this recipe can be made. */
export function workshop(s: WorldState, id: Id, recipe: string): Id | null {
  const kind = own(s.rules.recipes, recipe)?.building, me = tile(s.characters[id]!.pos);
  return Object.values(s.buildings).filter(b => b.kind === kind && usable(s, b) && mayUse(s, id, b.id)).sort((a, b) => distance(a.pos, me) - distance(b.pos, me))[0]?.id ?? null;
}
