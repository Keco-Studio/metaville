import type { Action, Character, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, countItem, createItem, createWorld, isWalkable, keepOn, pathTo } from '../src/index';

const town = (land: 'wild' | 'settled' = 'settled'): { s: WorldState; of(job: string): Character; give(c: Character, item: string, n: number): void } => {
  const s = createWorld(7, 11, land), all = Object.values(s.characters); s.creatures = {}; for (const c of all) { c.driver = 'human'; c.items = []; c.needs = { fed: 90, energy: 90, health: 100 }; } for (const id in s.offers) delete s.offers[id];
  return { s, of: job => all.find(c => c.job === job)!, give: (c, item, n) => { createItem(s, { kind: 'character', id: c.id }, item, n); } };
};
const bushOf = (s: WorldState, item: string) => Object.values(s.nodes).find(n => s.rules.nodes[n.kind]!.item === item && n.amount > 2 && !n.ownerId && !n.tilled)!;
/** Beside it. */
const go = (s: WorldState, c: Character, at: { x: number; y: number }): void => { for (let d = 1; d < 9; d++) for (let y = at.y - d; y <= at.y + d; y++) for (let x = at.x - d; x <= at.x + d; x++) if (isWalkable(s, { x, y })) { c.pos = { x, y }; return; } };
const chat: Action = { type: 'talk', targetId: 'c1', text: 'Hello' };

test('whoever has done their plan keeps at the last work in it', () => {
  const t = town(), me = t.of('forager') ?? t.of('fisher'), bush = bushOf(t.s, 'berries'), pick: Action = { type: 'gather', targetId: bush.id }; go(t.s, me, bush.pos);
  expect(keepOn(t.s, me.id, [pick, chat])).toEqual(pick); expect(keepOn(t.s, me.id, [chat])).toBeNull(); expect(keepOn(t.s, me.id, [])).toBeNull();
  // The bush is bare: on to another of the same kind.
  bush.amount = 0; const next = keepOn(t.s, me.id, [pick]) as { targetId: string }; expect(next.targetId).not.toBe(bush.id); expect(t.s.nodes[next.targetId]!.kind).toBe(bush.kind);
});
test('they go back a step in their plan when what the last one takes is used up', () => {
  const t = town(), m = t.of('miller'), mill = Object.values(t.s.buildings).find(b => b.kind === 'mill')!, bush = bushOf(t.s, 'berries'), plan: Action[] = [{ type: 'gather', targetId: bush.id }, { type: 'craft', recipe: 'flour', targetId: mill.id }]; go(t.s, m, bush.pos); mill.pos = { x: bush.pos.x + 6, y: bush.pos.y };
  expect(keepOn(t.s, m.id, plan)).toEqual(plan[0]); t.give(m, 'grain', 4); expect(keepOn(t.s, m.id, plan)).toEqual(plan[1]);
});
test('they stop when they have enough, are hungry or tired, and at night; and stay close by while somebody waits for an answer', () => {
  const t = town(), me = t.of('fisher'), o = t.of('miller'), bush = bushOf(t.s, 'berries'), pick: Action[] = [{ type: 'gather', targetId: bush.id }], spot = (least: number, most: number) => { for (let y = 0; y < t.s.height; y++) for (let x = 0; x < t.s.width; x++) { const d = Math.abs(x - bush.pos.x) + Math.abs(y - bush.pos.y); if (d >= least && d <= most && isWalkable(t.s, { x, y }) && pathTo(t.s, { x, y }, { ...bush.pos, w: 1, h: 1 }, 1)) return { x, y }; } throw new Error('no such spot'); }, near = spot(2, 5), far = spot(15, 24), on = (): boolean => keepOn(t.s, me.id, pick) !== null; for (const n of Object.values(t.s.nodes)) if (n !== bush && n.kind === bush.kind) n.amount = 0; me.pos = { ...near }; expect(on()).toBe(true);
  me.needs.fed = 49; expect(on()).toBe(false); me.needs.fed = 90; me.needs.energy = 19; expect(on()).toBe(false); me.needs.energy = 90; const tick = t.s.tick; t.s.tick = 72000 + 21 * 3000; expect(on()).toBe(false); t.s.tick = tick;
  for (const [from, to] of [[me.id, o.id], [o.id, me.id]] as const) { t.s.proposals.p900 = { id: 'p900', kind: 'trade', from, to, give: { item: null, qty: 0, coins: 1 }, want: { item: 'berries', qty: 1, coins: 0 }, items: [], coins: 0, expiresTick: t.s.tick + 900 }; me.pos = { ...near }; expect(on()).toBe(true); me.pos = { ...far }; expect(on()).toBe(false); } delete t.s.proposals.p900; expect(on()).toBe(true); me.pos = { ...near };
  t.give(me, 'berries', 15); expect(on()).toBe(true); t.give(me, 'berries', 1); expect(on()).toBe(false);
});
test('a builder goes on to the next step, and not without what it takes', () => {
  const t = town('wild'), b = t.of('carpenter'), hut = Object.values(t.s.buildings)[0]!, step: Action = { type: 'build', siteId: 'b900' }; t.s.buildings.b900 = { ...hut, id: 'b900', kind: 'house', ownerId: b.id, pos: { x: hut.pos.x + 8, y: hut.pos.y }, site: { step: 1, has: { ...t.s.rules.buildings.house!.cost } } }; go(t.s, b, { x: hut.pos.x + 8, y: hut.pos.y + 6 });
  expect(keepOn(t.s, b.id, [step, chat])).toEqual(step); expect(keepOn(t.s, b.id, [{ ...step, inviteId: b.id }])).toBeNull(); t.s.buildings.b900.site!.has = {}; expect(keepOn(t.s, b.id, [step])).toBeNull();
});
test('kept at, it really is done', () => {
  const t = town(), me = t.of('fisher'), plan: Action[] = [{ type: 'gather', targetId: bushOf(t.s, 'berries').id }];
  for (let i = 0; i < 9000 && countItem(t.s, { kind: 'character', id: me.id }, 'berries') < 5; i++) { me.needs.fed = 90; const a = !me.current && me.plan.length === 0 ? keepOn(t.s, me.id, plan) : null; applyTick(t.s, a ? [{ kind: 'plan', characterId: me.id, actions: [a] }] : []); }
  expect(countItem(t.s, { kind: 'character', id: me.id }, 'berries')).toBe(5);
});
