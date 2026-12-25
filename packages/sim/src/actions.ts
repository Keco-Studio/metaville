import { own, type Action, type ActionError, type ActionName, type Character, type Cond, type Expr, type Pos, type WorldEvent, type WorldState } from '@metaville/shared';
import { clampNeed, emit, note, relate, runEffects } from './effects';
import { RULE_WORK, WorkLimit, evalCond, evalExpr, num, type RuleContext } from './expr';
import { countItem, createItem, destroyItem, moveCoins, moveItem, newId, wearTool, type Holder } from './inventory';
import { distance, footprint, isWalkable, pathTo, tile, type Rect } from './path';

// Every action goes: check it, walk into reach, do it for a while, check again, finish.
// Nothing changes hands until the finish, so an interrupted action costs nothing.

type Of<T extends ActionName> = Extract<Action, { type: T }>;
export type Reach = { rect: Rect; range: number };
export type ActionKind<T extends ActionName = ActionName> = {
  /** Where the character has to stand. Omitted when anywhere will do. */
  reach?(s: WorldState, ch: Character, a: Of<T>): Reach | null;
  /** The built-in reasons it cannot be done. */
  check(s: WorldState, ch: Character, a: Of<T>): ActionError | null;
  /** The time it takes, for rules that leave it to the node, recipe or building. */
  baseTicks?(s: WorldState, ch: Character, a: Of<T>): number;
  finish(c: RuleContext, ch: Character, a: Of<T>): void;
};

const UNREACHABLE_REST = 25;
const MAX_REPATHS = 10;
const REPAIR = 25;

export const holderOf = (ch: Character): Holder & { kind: 'character' } => ({ kind: 'character', id: ch.id });
export const isWhole = (n: number, min = 1): boolean => Number.isSafeInteger(n) && n >= min;
export const buildingReach = (s: WorldState, id: string | null): Reach | null => {
  const b = own(s.buildings, id);
  return b ? { rect: footprint(s.rules, b), range: 1 } : null;
};
export const personReach = (s: WorldState, id: string, range: number): Reach | null => {
  const t = own(s.characters, id);
  return t ? { rect: tile(t.pos), range } : null;
};
const learn = (ch: Character, skill: string): void => {
  ch.skills[skill] = clampNeed(Math.round(((own(ch.skills, skill) ?? 0) + 0.1) * 10) / 10);
};
export const usable = (s: WorldState, b: { condition: number }): boolean =>
  b.condition > 0 && b.condition >= num(s.rules, 'property.min_condition');

function siteFree(s: WorldState, r: Rect): boolean {
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++)
    if (!isWalkable(s, { x, y }) || s.terrain[y * s.width + x] === 'path') return false;
  const taken = [...Object.values(s.characters), ...Object.values(s.nodes), ...Object.values(s.piles)];
  return !taken.some(t => distance(t.pos, r) === 0);
}

const notYet: ActionKind<any> = { check: () => 'not_enabled', finish: () => {} };

const KINDS: { [T in ActionName]: ActionKind<T> } = {
  move: {
    reach: (_s, _ch, a) => ({ rect: tile(a.to), range: 0 }),
    check: (s, _ch, a) => (isWalkable(s, a.to) ? null : 'unreachable'),
    finish: () => {},
  },
  gather: {
    reach: (s, _ch, a) => {
      const t = own(s.nodes, a.targetId) ?? own(s.piles, a.targetId);
      return t ? { rect: tile(t.pos), range: 1 } : null;
    },
    check: (s, ch, a) => {
      if (own(s.piles, a.targetId)) return null;
      const n = own(s.nodes, a.targetId), rule = n && own(s.rules.nodes, n.kind);
      if (!n || !rule) return 'bad_target';
      if (rule.tool && countItem(s, holderOf(ch), rule.tool) === 0) return 'no_tool';
      return n.amount < 1 ? 'empty' : null;
    },
    baseTicks: (s, _ch, a) => own(s.rules.nodes, own(s.nodes, a.targetId)?.kind)?.ticks ?? 20,
    finish: (c, ch, a) => {
      const s = c.state, me = holderOf(ch), pile = own(s.piles, a.targetId);
      if (pile) {
        for (const item of new Set(pile.items.map(k => k.item)))
          moveItem(s, { kind: 'pile', id: pile.id }, me, item, countItem(s, { kind: 'pile', id: pile.id }, item));
        delete s.piles[pile.id];
        return note(c, 'picked_up');
      }
      const n = s.nodes[a.targetId]!, rule = s.rules.nodes[n.kind]!;
      const qty = Math.min(n.amount, (own(ch.skills, rule.skill) ?? 0) >= 10 ? 2 : 1);
      n.amount -= qty;
      createItem(s, me, rule.item, qty);
      if (rule.tool) wearTool(s, me, rule.tool, own(s.rules.items, rule.tool)?.wearLimit ?? null);
      learn(ch, rule.skill);
      c.args = { item: rule.item, qty };
    },
  },
  craft: {
    reach: (s, _ch, a) => buildingReach(s, a.targetId),
    check: (s, ch, a) => {
      const r = own(s.rules.recipes, a.recipe);
      if (!r) return 'invalid';
      if (r.building) {
        const b = own(s.buildings, a.targetId);
        if (!b || b.kind !== r.building) return 'bad_target';
        if (!usable(s, b)) return 'not_allowed';
      }
      return Object.entries(r.in).every(([i, n]) => countItem(s, holderOf(ch), i) >= n) ? null : 'no_item';
    },
    baseTicks: (s, _ch, a) => own(s.rules.recipes, a.recipe)?.ticks ?? 1,
    finish: (c, ch, a) => {
      const r = c.state.rules.recipes[a.recipe]!;
      for (const [i, n] of Object.entries(r.in)) destroyItem(c.state, holderOf(ch), i, n);
      createItem(c.state, holderOf(ch), r.out, r.qty);
      learn(ch, r.skill);
      c.args = { item: r.out, qty: r.qty };
    },
  },
  build: {
    reach: (s, _ch, a) => ('repairId' in a ? buildingReach(s, a.repairId) : { rect: footprint(s.rules, { kind: a.kind, pos: a.at }), range: 1 }),
    check: (s, ch, a) => {
      if ('repairId' in a) {
        const b = own(s.buildings, a.repairId);
        if (!b) return 'bad_target';
        if (b.condition >= 100) return 'invalid';
        return countItem(s, holderOf(ch), 'plank') > 0 ? null : 'no_item';
      }
      const r = own(s.rules.buildings, a.kind);
      if (!r) return 'invalid';
      if (!Object.entries(r.cost).every(([i, n]) => countItem(s, holderOf(ch), i) >= n)) return 'no_item';
      const site = footprint(s.rules, { kind: a.kind, pos: a.at });
      // The builder may be standing on the site; they step off it before starting.
      const others = { ...s, characters: Object.fromEntries(Object.entries(s.characters).filter(([id]) => id !== ch.id)) };
      return siteFree(others, site) ? null : 'bad_target';
    },
    baseTicks: (_s, _ch, a) => ('repairId' in a ? 300 : 1500),
    finish: (c, ch, a) => {
      const s = c.state;
      if ('repairId' in a) {
        destroyItem(s, holderOf(ch), 'plank', 1);
        const b = s.buildings[a.repairId]!;
        b.condition = Math.min(100, b.condition + REPAIR);
        return note(c, 'repaired', { kind: b.kind });
      }
      for (const [i, n] of Object.entries(s.rules.buildings[a.kind]!.cost)) destroyItem(s, holderOf(ch), i, n);
      const id = newId(s, 'b');
      s.buildings[id] = { id, kind: a.kind, pos: { ...a.at }, ownerId: ch.id, condition: 100 };
      if (a.kind === 'house' && !own(s.buildings, ch.homeId)) ch.homeId = id;
      c.targetId = id; c.args = { kind: a.kind };
    },
  },
  eat: {
    check: (s, ch, a) => {
      const i = own(s.rules.items, a.item);
      if (!i || (i.feeds === 0 && i.heals === 0)) return 'invalid';
      return countItem(s, holderOf(ch), a.item) > 0 ? null : 'no_item';
    },
    finish: (c, ch, a) => {
      const i = c.state.rules.items[a.item]!;
      destroyItem(c.state, holderOf(ch), a.item, 1);
      ch.needs.fed = clampNeed(ch.needs.fed + i.feeds);
      ch.needs.health = clampNeed(ch.needs.health + i.heals);
      c.args = { item: a.item, qty: 1 };
    },
  },
  sleep: { check: () => null, finish: () => {} },
  give: {
    reach: (s, _ch, a) => personReach(s, a.targetId, 1),
    check: (s, ch, a) => {
      if (!own(s.characters, a.targetId) || a.targetId === ch.id) return 'bad_target';
      if (!isWhole(a.qty)) return 'invalid';
      return countItem(s, holderOf(ch), a.item) >= a.qty ? null : 'no_item';
    },
    finish: (c, ch, a) => {
      moveItem(c.state, holderOf(ch), { kind: 'character', id: a.targetId }, a.item, a.qty);
      relate(c.state.characters[a.targetId]!.relationships, ch.id, 3);
      note(c, 'gave', { item: a.item, qty: a.qty });
    },
  },
  talk: {
    reach: (s, _ch, a) => personReach(s, a.targetId, 3),
    check: (s, ch, a) => (own(s.characters, a.targetId) && a.targetId !== ch.id ? null : 'bad_target'),
    finish: (c, ch, a) => {
      const other = c.state.characters[a.targetId]!;
      relate(other.relationships, ch.id, 1); relate(ch.relationships, other.id, 1);
      c.args = { text: a.text };
    },
  },
  wait: { check: (_s, _ch, a) => (isWhole(a.ticks) ? null : 'invalid'), finish: () => {} },
  trade: notYet, post_offer: notYet, take_offer: notYet, work_for: notYet, befriend: notYet, petition: notYet,
};

/** What finishing each action tells the rest of the world. */
const EVENTS: Partial<Record<ActionName, string>> = {
  gather: 'item_gathered', craft: 'item_crafted', eat: 'item_eaten', talk: 'talked', build: 'building_built',
};

const kindOf = (a: Action): ActionKind<any> => KINDS[a.type];

function context(s: WorldState, events: WorldEvent[], ch: Character, a: Action): RuleContext {
  const args: Record<string, string | number> = { base_ticks: kindOf(a).baseTicks?.(s, ch, a) ?? 1 };
  for (const [k, v] of Object.entries(a)) if (typeof v === 'string' || typeof v === 'number') args[k] = v;
  const targetId = 'targetId' in a ? a.targetId ?? undefined : 'repairId' in a ? a.repairId : undefined;
  return { state: s, events, actorId: ch.id, targetId, args, work: { left: RULE_WORK }, depth: 0 };
}
/** A requirement or price that runs out of work counts as refused or zero. */
function guarded<T>(fallback: T, fn: () => T): T {
  try { return fn(); } catch (e) { if (e instanceof WorkLimit) return fallback; throw e; }
}
const number = (c: RuleContext, e: Expr): number => guarded(0, () => evalExpr({ ...c, work: { left: RULE_WORK } }, e));
const allowed = (c: RuleContext, x: Cond): boolean => guarded(false, () => evalCond({ ...c, work: { left: RULE_WORK } }, x));
const price = (c: RuleContext, a: Action): number => Math.max(0, Math.floor(number(c, c.state.rules.actions[a.type].coins)));

function refusal(c: RuleContext, ch: Character, a: Action): ActionError | null {
  const rule = c.state.rules.actions[a.type];
  if (!rule.enabled) return 'not_enabled';
  if (!allowed(c, rule.requires)) return 'not_allowed';
  if (ch.coins < price(c, a)) return 'no_coins';
  return kindOf(a).check(c.state, ch, a);
}

export function fail(s: WorldState, events: WorldEvent[], ch: Character, error: ActionError): void {
  ch.lastError = error;
  ch.plan = [];
  // A rest after a failed search, so nobody hunts for a way through a wall on every tick.
  ch.current = error === 'unreachable'
    ? { action: { type: 'wait', ticks: UNREACHABLE_REST }, path: [], phase: 'doing', ticksLeft: UNREACHABLE_REST, repaths: 0 }
    : null;
  if (ch.status === 'asleep') ch.status = 'awake';
  events.push({ tick: s.tick, type: 'action_failed', actorId: ch.id, data: { error } });
}

/** Drops whatever can be dropped, so a new plan can begin. */
export function interrupt(ch: Character): void {
  const cur = ch.current;
  if (!cur || (cur.phase === 'doing' && cur.action.type !== 'wait' && cur.action.type !== 'sleep')) return;
  ch.current = null;
  if (ch.status === 'asleep') ch.status = 'awake';
}

export function advance(s: WorldState, events: WorldEvent[], ch: Character): void {
  if (ch.status === 'collapsed') return;
  if (!ch.current) {
    const action = ch.plan.shift();
    if (!action) return;
    const error = refusal(context(s, events, ch, action), ch, action);
    if (error) return fail(s, events, ch, error);
    ch.current = { action, path: [], phase: 'walking', ticksLeft: 0, repaths: 0 };
    return approach(s, events, ch);
  }
  const cur = ch.current;
  if (!s.rules.actions[cur.action.type].enabled) return fail(s, events, ch, 'not_enabled');
  if (--cur.ticksLeft > 0) return;
  if (cur.phase === 'doing') return complete(s, events, ch, cur.action);
  const next = cur.path[0];
  if (!next || !isWalkable(s, next)) return approach(s, events, ch);
  ch.facing = next.x > ch.pos.x ? 'right' : next.x < ch.pos.x ? 'left' : next.y > ch.pos.y ? 'down' : 'up';
  ch.pos = next; cur.path.shift();
  if (cur.path.length === 0) approach(s, events, ch);
  else cur.ticksLeft = stepTicks(s);
}

const stepTicks = (s: WorldState): number => Math.max(1, Math.round(num(s.rules, 'move.ticks_per_tile')));
const needsRoom = (a: Action): a is Extract<Action, { at: Pos }> => a.type === 'build' && 'at' in a;

/** Starts doing the action if close enough, or finds a way there. */
function approach(s: WorldState, events: WorldEvent[], ch: Character): void {
  const cur = ch.current!, a = cur.action, kind = kindOf(a);
  const reach = kind.reach?.(s, ch, a) ?? null;
  const d = reach ? distance(ch.pos, reach.rect) : 0;
  if (!reach || (d <= reach.range && !(needsRoom(a) && d === 0))) return begin(s, events, ch, a);
  if (cur.repaths++ >= MAX_REPATHS) return fail(s, events, ch, 'unreachable');
  const path = needsRoom(a) && d === 0 ? stepOff(s, ch.pos, reach.rect) : pathTo(s, ch.pos, reach.rect, reach.range);
  if (!path) return fail(s, events, ch, 'unreachable');
  cur.path = path; cur.phase = 'walking'; cur.ticksLeft = stepTicks(s);
}

/** The way out of a building site the builder is standing on. */
function stepOff(s: WorldState, from: Pos, r: Rect): Pos[] | null {
  for (let x = r.x - 1; x <= r.x + r.w; x++) for (const y of [r.y - 1, r.y + r.h]) {
    if (distance({ x, y }, r) !== 1 || !isWalkable(s, { x, y })) continue;
    const p = pathTo(s, from, tile({ x, y }), 0);
    if (p) return p;
  }
  return null;
}

function begin(s: WorldState, events: WorldEvent[], ch: Character, a: Action): void {
  if (a.type === 'move') return complete(s, events, ch, a);
  const c = context(s, events, ch, a), error = refusal(c, ch, a);
  if (error) return fail(s, events, ch, error);
  if (a.type === 'sleep') ch.status = 'asleep';
  ch.current = { ...ch.current!, action: a, path: [], phase: 'doing', ticksLeft: sleepScale(s, ch, a) * Math.max(1, Math.ceil(number(c, s.rules.actions[a.type].ticks))) };
}

/** Sleeping away from home takes twice as long. */
function sleepScale(s: WorldState, ch: Character, a: Action): number {
  if (a.type !== 'sleep') return 1;
  const home = own(s.buildings, ch.homeId);
  return home && distance(ch.pos, footprint(s.rules, home)) <= 1 ? 1 : 2;
}

function complete(s: WorldState, events: WorldEvent[], ch: Character, a: Action): void {
  if (a.type === 'sleep') {
    ch.needs.energy = clampNeed(ch.needs.energy + 1);
    if (ch.needs.energy < 100) return begin(s, events, ch, a);
    ch.status = 'awake';
  }
  const c = context(s, events, ch, a), kind = kindOf(a), error = refusal(c, ch, a);
  if (error) return fail(s, events, ch, error);
  const reach = kind.reach?.(s, ch, a);
  if (reach && distance(ch.pos, reach.rect) > reach.range) return approach(s, events, ch);
  ch.current = null;
  if (a.type !== 'wait') ch.lastError = null;
  const cost = price(c, a);
  if (cost > 0) moveCoins(s, holderOf(ch), { kind: 'treasury' }, cost);
  c.args = {};
  const before = events.length;
  kind.finish(c, ch, a);
  try { runEffects(c, s.rules.actions[a.type].effects); } catch (e) {
    if (!(e instanceof WorkLimit)) throw e;
    note(c, 'rule_limit', { rule: a.type });
  }
  const type = EVENTS[a.type];
  // Picking up a pile and repairing report themselves.
  if (type && events.length === before) emit(c, type, c.args);
}
