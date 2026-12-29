import { leaveBare } from './bare';
import { ENGINE_VALUES, MAX_VALUE, own, type Effect, type Expr, type Id, type ItemRef, type Pos, type RuleSet, type Who, type WorldEvent, type WorldState } from '@metaville/shared';
import { RULE_WORK, WorkLimit, evalCond, evalExpr, ownable, spend, whoCharacter, whoHolder, type RuleContext } from './expr';
import { burnCoins, countItem, createItem, destroyItem, mintCoins, moveCoins, moveItem, type Purse } from './inventory';

const MAX_TRIGGER_DEPTH = 3;

export const clampNeed = (n: number): number => Math.min(100, Math.max(0, n));

function purseOf(c: RuleContext, w: Who): Purse | undefined {
  if (w === 'treasury') return { kind: 'treasury' };
  const p = whoCharacter(c, w);
  return p && { kind: 'character', id: p.id };
}
const coinsOf = (s: WorldState, p: Purse): number => (p.kind === 'treasury' ? s.treasury : own(s.characters, p.id)?.coins ?? 0);
const qtyOf = (c: RuleContext, e: Expr): number => Math.floor(evalExpr(c, e));

function itemOf(c: RuleContext, ref: ItemRef): string | undefined {
  const id = typeof ref === 'string' ? ref : own(c.args, ref.arg);
  return typeof id === 'string' && own(c.state.rules.items, id) ? id : undefined;
}

function posOf(s: WorldState, id: Id | undefined): Pos | undefined {
  return (own(s.characters, id) ?? own(s.buildings, id) ?? own(s.nodes, id) ?? own(s.creatures, id) ?? own(s.piles, id))?.pos;
}

/** May throw WorkLimit; what ran before that stays done. */
export function runEffects(c: RuleContext, effects: Effect[]): void {
  // What a law makes, it makes out of what it used up: no more is given than was really taken from somebody.
  const swaps = effects.some(f => f.do === 'destroy_item');
  let spare = 0;
  for (const f of effects) { spend(c); if (f.do === 'destroy_item') spare += runEffect(c, f); else if (f.do === 'create_item' && swaps) spare -= runEffect(c, f, spare); else runEffect(c, f); }
}

/** Says how many things it made or used up. */
function runEffect(c: RuleContext, f: Effect, most = Infinity): number {
  const s = c.state;
  switch (f.do) {
    case 'transfer_item': {
      const from = whoHolder(c, f.from), to = whoHolder(c, f.to), item = itemOf(c, f.item), qty = qtyOf(c, f.qty);
      if (from && to && item) moveItem(s, from, to, item, Math.min(qty, countItem(s, from, item)));
      return 0;
    }
    case 'transfer_coins': {
      const from = purseOf(c, f.from), to = purseOf(c, f.to), n = qtyOf(c, f.amount);
      if (from && to) moveCoins(s, from, to, Math.min(n, coinsOf(s, from)));
      return 0;
    }
    case 'create_item': {
      const to = whoHolder(c, f.to), item = itemOf(c, f.item), qty = Math.min(most, qtyOf(c, f.qty));
      if (!to || !item || !(qty > 0)) return 0;
      createItem(s, to, item, qty);
      return qty;
    }
    case 'destroy_item': {
      const from = whoHolder(c, f.from), item = itemOf(c, f.item), qty = qtyOf(c, f.qty);
      const n = from && item ? Math.min(qty, countItem(s, from, item)) : 0;
      return from && item && n > 0 && destroyItem(s, from, item, n) ? n : 0;
    }
    case 'mint_coins': {
      const to = purseOf(c, f.to), n = qtyOf(c, f.amount);
      if (to && n > 0) { mintCoins(s, to, n); ruleNote(c, 'coins_minted', { amount: n }); }
      return 0;
    }
    case 'burn_coins': {
      const from = purseOf(c, f.from), n = qtyOf(c, f.amount);
      const have = from ? Math.min(n, coinsOf(s, from)) : 0;
      if (from && burnCoins(s, from, have)) ruleNote(c, 'coins_burned', { amount: have });
      return 0;
    }
    case 'change_need': {
      const p = whoCharacter(c, f.who), by = evalExpr(c, f.by);
      if (p) p.needs[f.need] = clampNeed(p.needs[f.need] + by);
      return 0;
    }
    case 'change_skill': {
      const p = whoCharacter(c, f.who), by = evalExpr(c, f.by);
      if (p && !(by > 0 && onlyTaught(s, f.skill))) p.skills[f.skill] = clampNeed((own(p.skills, f.skill) ?? 0) + by);
      return 0;
    }
    case 'change_relationship': {
      const a = whoCharacter(c, f.a), b = whoCharacter(c, f.b), by = evalExpr(c, f.by);
      if (a && b && a !== b) relate(a.relationships, b.id, by);
      return 0;
    }
    case 'change_owner': {
      const t = ownable(s, c.targetId);
      if (!t) return 0;
      if (f.to === 'nobody' || f.to === 'treasury') { t.ownerId = null; return 0; }
      const p = whoCharacter(c, f.to);
      if (p) t.ownerId = p.id;
      return 0;
    }
    case 'change_node': {
      const n = own(s.nodes, c.targetId), by = qtyOf(c, f.by);
      if (n) { n.amount = Math.min(own(s.rules.nodes, n.kind)?.max ?? n.amount, Math.max(0, n.amount + by)); leaveBare(s, n); }
      return 0;
    }
    case 'set_terrain': {
      const p = posOf(s, c.targetId);
      if (p) s.terrain[p.y * s.width + p.x] = f.to;
      return 0;
    }
    case 'set_value': {
      const n = evalExpr(c, f.to), range = own(ENGINE_VALUES, f.key);
      if (typeof own(s.rules.values, f.key) === 'boolean') s.rules.values[f.key] = n !== 0;
      else s.rules.values[f.key] = Array.isArray(range) ? Math.min(range[1], Math.max(range[0], n)) : Math.min(MAX_VALUE, Math.max(-MAX_VALUE, n));
      return 0;
    }
    case 'announce': ruleNote(c, 'announcement', { text: f.text }); return 0;
  }
}

/** Feelings run from -100 to 100. */
export function relate(rel: Record<Id, number>, id: Id, by: number): void {
  rel[id] = Math.min(100, Math.max(-100, (own(rel, id) ?? 0) + by));
}

/** Records an event that no trigger can see. */
export function note(c: RuleContext, type: string, data: WorldEvent['data'] = {}): void {
  const e: WorldEvent = { tick: c.state.tick, type, data };
  if (c.actorId) e.actorId = c.actorId;
  if (c.targetId) e.targetId = c.targetId;
  c.events.push(e);
}

/** What all the triggers of one tick may do together. Each tick has its own list of events, so that is the key. */
const TICK_WORK = 50_000;
const TICK_NOTES = 50;
type Budget = { work: number; notes: number; warned: Set<string> };
const budgets = new WeakMap<WorldEvent[], Budget>();
function budgetOf(events: WorldEvent[]): Budget {
  let b = budgets.get(events);
  if (!b) budgets.set(events, b = { work: TICK_WORK, notes: TICK_NOTES, warned: new Set() });
  return b;
}
/** An event made by a rule. Past the tick's limit they are dropped, so no rule can flood the log. */
export function ruleNote(c: RuleContext, type: string, data: WorldEvent['data'] = {}): void {
  if (budgetOf(c.events).notes-- > 0) note(c, type, data);
}

/** Says that a rule was cut short, once per rule per tick, however noisy the tick has been. */
export function limitNote(c: RuleContext, rule: string): void {
  const { warned } = budgetOf(c.events);
  if (warned.has(rule)) return;
  warned.add(rule);
  note(c, 'rule_limit', { rule });
}

/** Records an event, then runs the triggers waiting for it. */
export function emit(c: RuleContext, type: string, data: WorldEvent['data'] = {}): void {
  note(c, type, data);
  if (c.depth >= MAX_TRIGGER_DEPTH) return;
  const budget = budgetOf(c.events);
  for (const t of c.state.rules.triggers) {
    if (t.on !== type || budget.work <= 0) continue;
    const inner: RuleContext = { ...c, args: data, work: { left: RULE_WORK }, depth: c.depth + 1 };
    try {
      if (evalCond(inner, t.when)) runEffects(inner, t.effects);
    } catch (e) {
      if (!(e instanceof WorkLimit)) throw e;
      limitNote(inner, t.id);
    }
    budget.work -= RULE_WORK - inner.work.left;
  }
}

/** What the world contains that the new rules no longer describe. */
export function checkRulesAgainstWorld(s: WorldState, r: RuleSet): string[] {
  const missing = new Set<string>();
  const need = (kind: string, table: Record<string, unknown>, id: string | null): void => {
    if (id !== null && own(table, id) === undefined) missing.add(`${kind} "${id}" is in the world but not in the new rules`);
  };
  for (const h of [s.characters, s.piles, s.offers, s.proposals].flatMap(x => Object.values(x)))
    for (const k of h.items) need('item', r.items, k.item);
  for (const o of Object.values(s.offers)) need('item', r.items, o.item);
  for (const p of Object.values(s.proposals)) { need('item', r.items, p.give.item); need('item', r.items, p.want.item); }
  for (const n of Object.values(s.nodes)) need('node', r.nodes, n.kind);
  for (const b of Object.values(s.buildings)) need('building', r.buildings, b.kind);
  for (const a of Object.values(s.creatures)) need('species', r.species, a.species);
  return [...missing];
}

/** Learned beside somebody who knows it, and in no other way, whatever a law says: building, and farming where people began with nothing. */
export const onlyTaught = (s: WorldState, skill: string): boolean => skill === 'building' || (skill === 'farming' && own(s.rules.buildings, 'hut') !== undefined);

/** Whether any of these takes coins away, from whoever `from` says. */
export const takesCoins = (list: Effect[], from: (who: string) => boolean = () => true): boolean => list.some(f => (f.do === 'transfer_coins' || f.do === 'burn_coins') && from(f.from));
