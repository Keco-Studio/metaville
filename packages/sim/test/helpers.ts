import { TICKS_PER_HOUR, hourOf, type Action, type Character, type Id, type Input, type Pos, type ResourceNode, type WorldEvent, type WorldState } from '@metaville/shared';
import { applyTick, createItem, defaultRules, type Holder, type RuleContext } from '../src/index';

export const C = (id: Id): Holder & { kind: 'character' } => ({ kind: 'character', id });

export function person(id: Id, x: number, y: number): Character {
  return {
    id, name: id, look: { hair: '#333333', shirt: '#aa3333' }, personality: '', goals: [], thought: '', job: '', homeId: null,
    pos: { x, y }, facing: 'down', needs: { fed: 100, energy: 100, health: 100 }, items: [], coins: 100,
    asking: {}, skills: {}, relationships: {}, status: 'awake', driver: 'human', plan: [], current: null, lastError: null, avoid: {}, lodged: false, joined: false,
  };
}

/** 12 x 12 grass with c1 at 2,2 and c2 at 3,2, each with 100 coins and nothing else. */
export function testWorld(): WorldState {
  return {
    schema: 1, tick: 0, rng: { s: 1 }, nextId: 100, width: 12, height: 12,
    terrain: Array.from({ length: 144 }, () => 'grass' as const),
    characters: { c1: person('c1', 2, 2), c2: person('c2', 3, 2) },
    buildings: {}, nodes: {}, creatures: {}, piles: {}, offers: {}, proposals: {}, laws: {}, sales: [],
    treasury: 0, ledger: { coins: 200, items: {} }, rules: defaultRules(), ruleVersion: 1, weather: { kind: 'clear', untilTick: 0 }, season: 'summer', disasters: {}, lastDisaster: null,
  };
}

export const give = (s: WorldState, id: Id, item: string, qty: number): void => createItem(s, C(id), item, qty);

export const ctx = (state: WorldState, actorId?: Id): RuleContext =>
  ({ state, events: [], actorId, args: {}, work: { left: 200 }, depth: 0 });

export const plan = (characterId: Id, ...actions: Action[]): Input => ({ kind: 'plan', characterId, actions });

export function run(s: WorldState, ticks: number): WorldEvent[] {
  const events: WorldEvent[] = [];
  for (let i = 0; i < ticks; i++) events.push(...applyTick(s, []));
  return events;
}

export const field = (id: Id, x: number, y: number, amount: number): ResourceNode =>
  ({ id, kind: 'field', pos: { x, y }, amount, ownerId: null });

export function wallAround(s: WorldState, p: Pos): void {
  for (let y = p.y - 1; y <= p.y + 1; y++) for (let x = p.x - 1; x <= p.x + 1; x++)
    if (x !== p.x || y !== p.y) s.terrain[y * s.width + x] = 'wall';
}

/** testWorld with a market and a third person, c3. */
export function marketWorld(): WorldState {
  const s = testWorld();
  s.buildings.b1 = { id: 'b1', kind: 'market', pos: { x: 6, y: 6 }, ownerId: null, condition: 100 };
  s.characters.c3 = person('c3', 4, 2); s.ledger.coins = 300;
  return s;
}

export function runToDawn(s: WorldState): WorldEvent[] {
  const events: WorldEvent[] = [];
  do events.push(...applyTick(s, [])); while (s.tick % TICKS_PER_HOUR !== 0 || hourOf(s.tick) !== 5);
  return events;
}

/** Puts somebody behind the market stall for good, so that what lies there can be bought. */
export function atStall(s: WorldState, id: Id): void {
  const b = Object.values(s.buildings).find(x => x.kind === 'market')!, c = s.characters[id]!; c.pos = { x: b.pos.x - 1, y: b.pos.y }; c.plan = [];
  c.current = { action: { type: 'wait', ticks: 3000, shopId: b.id }, path: [], phase: 'doing', ticksLeft: 1e9, repaths: 0 };
}
