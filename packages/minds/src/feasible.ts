import { own, type Action, type Building, type Character, type WorldState } from '@metaville/shared';
import { CATCH, REPAIR, countItem, holderOf, distance, mayUse, mendsWith, tile, usable } from '@metaville/sim';
import { nowhereToHave } from './observe';

/** What someone will have in hand as a plan goes on. Only their own part is foreseen, and that things go well. */
class Hands {
  private readonly change = new Map<string, number>();
  constructor(private readonly s: WorldState, private readonly me: Character) {}
  has(item: string): number { return countItem(this.s, holderOf(this.me), item) + (this.change.get(item) ?? 0); }
  add(item: string | null, n: number): void { if (item !== null) this.change.set(item, (this.change.get(item) ?? 0) + n); }
}
/** Whether the other has offered just that already, so that it is a deal at once. */
const met = (s: WorldState, me: Character, a: Extract<Action, { want: unknown }>): boolean => Object.values(s.proposals).some(p => p.kind === 'trade' && p.from === a.targetId && p.to === me.id && p.expiresTick > s.tick && p.give.item === a.want.item && p.give.qty === a.want.qty && p.want.item === a.give.item && p.want.qty === a.give.qty && a.give.coins >= p.want.coins && a.want.coins <= p.give.coins);
/** What an action hands over or uses up, and what it brings. */
function flow(s: WorldState, me: Character, a: Action): { out: [string, number][]; in: [string, number][] } {
  const of = (b: { item: string | null; qty: number }): [string, number][] => (b.item === null ? [] : [[b.item, b.qty]]);
  switch (a.type) {
    case 'eat': return { out: [[a.item, 1]], in: [] };
    case 'give': return { out: [[a.item, a.qty]], in: [] };
    case 'post_offer': return { out: a.side === 'sell' ? [[a.item, a.qty]] : [], in: [] };
    case 'gather': { const n = own(s.nodes, a.targetId), pile = own(s.piles, a.targetId); return { out: [], in: n?.tilled ? [] : n ? [[s.rules.nodes[n.kind]!.item, Math.min(n.amount, (own(me.skills, s.rules.nodes[n.kind]!.skill) ?? 0) >= 10 ? 2 : 1)]] : pile?.items.map((i): [string, number] => [i.item, i.qty]) ?? [] }; }
    case 'hunt': { const k = own(s.rules.species, own(s.creatures, a.targetId)?.species ?? null); return { out: [], in: k ? [[k.drops, CATCH]] : [] }; }
    case 'craft': { const r = own(s.rules.recipes, a.recipe); return r ? { out: Object.entries(r.in), in: [[r.out, r.qty]] } : { out: [], in: [] }; }
    case 'take_offer': { const o = own(s.offers, a.offerId), all: [string, number][] = o ? [[o.item, Math.min(a.qty, o.qty)]] : []; return o?.side === 'sell' ? { out: [], in: all } : { out: all, in: [] }; }
    case 'trade': {
      if (!('accept' in a)) return { out: of(a.give), in: met(s, me, a) ? of(a.want) : [] };
      const p = own(s.proposals, a.accept); return p && p.to === me.id ? { out: of(p.want), in: of(p.give) } : { out: [], in: [] };
    }
    default: return { out: [], in: [] };
  }
}

/** The part of a plan that can be done, and the first thing in it that cannot: made where there is no workshop, or asked for where nobody has it. A workshop mended on the way counts. */
export function feasible(s: WorldState, me: Character, asked: Action[], /** What is made where they may not go. */ barred: (a: Action) => boolean): { actions: Action[]; never: Action | undefined } {
  const plan = [...asked]; let hands = new Hands(s, me); const mended = new Map<string, number>(), vain = new Set<Action>(), never = new Set<string>();
  const willStand = (b: Building): boolean => usable(s, { condition: mended.get(b.id) ?? b.condition, site: b.site });
  for (const [i, step] of plan.entries()) {
    let a = step;
    if (a.type === 'build' && 'repairId' in a) {
      const b = own(s.buildings, a.repairId), by = b && !b.site ? mendsWith(s, b).find(i => hands.has(i) > 0) : undefined;
      if (b && by !== undefined) { hands.add(by, -1); mended.set(b.id, Math.min(100, (mended.get(b.id) ?? b.condition) + REPAIR)); }
    } else if (a.type === 'craft') {
      const r = own(s.rules.recipes, a.recipe), to = own(s.buildings, a.targetId), shut = barred(a);
      // Where none is named, or one that is no use, the nearest they may work in will do, if it stands by then.
      if (r?.building && !shut && !(to?.kind === r.building && willStand(to))) {
        const at = tile(me.pos), other = Object.values(s.buildings).filter(b => b.kind === r.building && willStand(b) && mayUse(s, me.id, b.id)).sort((x, y) => distance(x.pos, at) - distance(y.pos, at))[0];
        if (other) plan[i] = a = { ...a, targetId: other.id };
        else { vain.add(a); never.add(r.out); continue; }
      } else if (shut) { vain.add(a); if (r) never.add(r.out); continue; }
    }
    // What is asked for has to be agreed to first. Until then nothing can be done with it.
    if (a.type === 'trade' && 'want' in a && a.want.item !== null) {
      if (nowhereToHave(s, a.want.item, me)) { vain.add(a); never.add(a.want.item); continue; }
      if (!met(s, me, a)) never.add(a.want.item);
    }
    if (a.type === 'post_offer' && a.side === 'buy') never.add(a.item);
    const f = flow(s, me, a); for (const [i, n] of f.out) hands.add(i, -n); for (const [i, n] of f.in) hands.add(i, n);
  }
  if (never.size === 0) return { actions: plan, never: undefined };
  // What was to be done with it falls away too, and what was to be made of that, but for what they have from elsewhere.
  const gone = new Set(vain);
  for (let before = -1; before !== gone.size;) {
    before = gone.size; hands = new Hands(s, me);
    for (const a of plan) {
      if (gone.has(a)) continue;
      const f = flow(s, me, a), listed = (i: string): number => (a.type === 'post_offer' ? Object.values(s.offers).reduce((n, o) => n + (o.by === me.id && o.side === 'sell' && o.item === i ? o.qty : 0), 0) : 0);
      if (f.out.some(([i, n]) => never.has(i) && hands.has(i) + listed(i) < n)) { gone.add(a); for (const [i] of f.in) never.add(i); continue; }
      for (const [i, n] of f.out) hands.add(i, -n); for (const [i, n] of f.in) hands.add(i, n);
    }
  }
  return { actions: plan.filter(a => !gone.has(a)), never: [...vain][0] };
}
