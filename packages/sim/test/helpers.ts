import type { Character, Id, WorldState } from '@metaville/shared';
import { createItem, defaultRules, type Holder, type RuleContext } from '../src/index';

export const C = (id: Id): Holder & { kind: 'character' } => ({ kind: 'character', id });

export function person(id: Id, x: number, y: number): Character {
  return {
    id, name: id, look: { hair: '#333333', shirt: '#aa3333' }, personality: '', goals: [], job: '', homeId: null,
    pos: { x, y }, facing: 'down', needs: { fed: 100, energy: 100, health: 100 }, items: [], coins: 100,
    skills: {}, relationships: {}, status: 'awake', driver: 'human', plan: [], current: null, lastError: null,
  };
}

/** 12 x 12 grass with c1 at 2,2 and c2 at 3,2, each with 100 coins and nothing else. */
export function testWorld(): WorldState {
  return {
    schema: 1, tick: 0, rng: { s: 1 }, nextId: 100, width: 12, height: 12,
    terrain: Array.from({ length: 144 }, () => 'grass' as const),
    characters: { c1: person('c1', 2, 2), c2: person('c2', 3, 2) },
    buildings: {}, nodes: {}, creatures: {}, piles: {}, offers: {}, proposals: {}, sales: [],
    treasury: 0, ledger: { coins: 200, items: {} }, rules: defaultRules(), ruleVersion: 1,
  };
}

export const give = (s: WorldState, id: Id, item: string, qty: number): void => createItem(s, C(id), item, qty);

export const ctx = (state: WorldState, actorId?: Id): RuleContext =>
  ({ state, events: [], actorId, args: {}, work: { left: 200 }, depth: 0 });
