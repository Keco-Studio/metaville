import type { Building, Character, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { actionError, applyTick, audit, bringUpToDate, countItem, createItem, createWorld, footprint, gardenOf, gardenRect, routinePlan, shelterOf } from '../src/index';

/** Somebody with a finished house on open grass, a berry in the bag and nothing to do, on a dry morning. */
function home(berries = 1): { s: WorldState; c: Character; b: Building; dig: { type: 'build'; gardenId: string }; run: (n: number) => void } {
  const s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0]!; s.creatures = {}; s.nodes = {}; s.offers = {}; s.terrain = s.terrain.map(() => 'grass'); s.tick = 72000 + 9 * 3000; s.weather = { kind: 'clear', untilTick: 9e6 };
  for (const o of Object.values(s.characters)) { o.driver = 'human'; o.plan = []; o.current = null; o.items = []; o.needs = { fed: 100, energy: 100, health: 100 }; }
  const b = s.buildings[c.homeId!]!; b.kind = 'house'; b.condition = 100; b.pos = { x: 40, y: 40 }; s.buildings = { [b.id]: b }; c.pos = { x: 41, y: 40 + footprint(s.rules, b).h }; if (berries) createItem(s, { kind: 'character', id: c.id }, 'berries', berries);
  return { s, c, b, dig: { type: 'build', gardenId: b.id }, run: n => { for (let i = 0; i < n; i++) { c.needs = { fed: 100, energy: 100, health: 100 }; applyTick(s, []); } } };
}
const ask = (t: ReturnType<typeof home>): void => { applyTick(t.s, [{ kind: 'plan', characterId: t.c.id, actions: [t.dig] }]); t.run(4000); };

test('a new house has no garden; its owner digs one beside it, sows a berry, and it grows as it is tended, once a day', () => {
  const t = home(); expect(t.b.garden).toBeUndefined(); ask(t); expect(t.b.garden).toMatchObject({ step: 1 });
  const g = gardenRect(t.b.garden!), r = footprint(t.s.rules, t.b); expect(g.x >= r.x + r.w || g.x + g.w <= r.x || g.y >= r.y + r.h).toBe(true);
  // They work in it, not beside the house.
  expect(t.c.pos.x >= g.x && t.c.pos.x < g.x + g.w && t.c.pos.y >= g.y && t.c.pos.y < g.y + g.h).toBe(true);
  // Not twice on one day.
  expect(actionError(t.s, t.c.id, t.dig)).toBe('invalid'); const berries = (): number => countItem(t.s, { kind: 'character', id: t.c.id }, 'berries'); expect(berries()).toBe(1);
  const next = (): void => { t.s.tick = (Math.floor(t.s.tick / 72000) + 1) * 72000 + 9 * 3000; ask(t); }; next(); expect([t.b.garden!.step, berries()]).toEqual([2, 0]);
  for (const step of [3, 4, 4]) { next(); expect(t.b.garden!.step).toBe(step); }
});
test('nobody digs at the home of another, in a hut, where there is no room, or sows with nothing to sow', () => {
  const t = home(), o = Object.values(t.s.characters)[1]!; expect(actionError(t.s, t.c.id, t.dig)).toBeNull(); expect(actionError(t.s, o.id, t.dig)).toBe('not_allowed');
  t.b.kind = 'hut'; expect(actionError(t.s, t.c.id, t.dig)).toBe('invalid'); t.b.kind = 'house'; const grass = t.s.terrain; t.s.terrain = grass.map(() => 'path'); expect(actionError(t.s, t.c.id, t.dig)).toBe('invalid'); t.s.terrain = grass;
  const bare = home(0); ask(bare); expect(bare.b.garden!.step).toBe(1); bare.s.tick += 72000; expect(actionError(bare.s, bare.c.id, bare.dig)).toBe('no_item');
});
test('where a road or a building has taken the bed they begin another', () => {
  const t = home(); ask(t); const at = { ...t.b.garden!.at }; t.s.terrain[at.y * t.s.width + at.x] = 'path'; ask(t); expect(t.b.garden!.step).toBe(1); expect(t.b.garden!.at).not.toEqual(at);
});
test('whoever goes by habit does it in their spare time, on a dry day; never in the rain, nor in towns of before', () => {
  const wants = (t: ReturnType<typeof home>): boolean => { t.c.driver = 'routine'; for (let i = 0; i < 40; i++) if (routinePlan(t.s, t.c.id).some(a => a.type === 'build' && 'gardenId' in a)) return true; return false; };
  expect(wants(home())).toBe(true); const wet = home(); wet.s.weather.kind = 'rain'; expect(wants(wet)).toBe(false);
  // Nor is it tried in vain: in a hut, with nothing to sow, or twice on a day.
  const hut = home(); hut.b.kind = 'hut'; expect(wants(hut)).toBe(false); const none = home(0); ask(none); none.s.tick += 72000; expect(wants(none)).toBe(false); const done = home(); ask(done); expect(wants(done)).toBe(false);
  const old = home(); delete old.s.ownGardens; expect(wants(old)).toBe(false); expect(actionError(old.s, old.c.id, old.dig)).toBe('invalid');
  // Their houses were shown with one all along, so they have it.
  bringUpToDate(old.s); expect(old.s.ownGardens).toBe(true); expect(old.b.garden).toMatchObject({ step: 4 });
});
test('whoever waits for an answer does so under a roof when it rains, if one is near', () => {
  const at = (near: boolean, old = false): string | undefined => { const t = home(), o = Object.values(t.s.characters)[1]!; if (old) { delete t.s.dryWait; delete t.s.dryHomes; } t.s.weather.kind = 'rain'; t.c.driver = 'routine'; t.b.garden = { step: 4, at: { x: 46, y: 41 }, tick: t.s.tick }; t.c.pos = { x: near ? 47 : 80, y: 46 }; o.pos = { x: t.c.pos.x + 1, y: 46 };
    t.s.proposals.p900 = { id: 'p900', kind: 'trade', from: t.c.id, to: o.id, give: { item: null, qty: 0, coins: 0 }, want: { item: null, qty: 0, coins: 1 }, expiresTick: t.s.tick + 9000 } as never; return routinePlan(t.s, t.c.id)[0]?.type; };
  expect(at(true)).toBe('move'); expect(at(false)).toBe('wait'); expect(at(true, true)).toBe('wait');
});
test('a garden and a stone road are never on the same ground, whichever came first', () => {
  const lay = (s: WorldState, ...ps: { x: number; y: number }[]): void => { s.roads = { ...(s.roads ?? { laid: [], steps: {} }), laid: [...(s.roads?.laid ?? []), ...ps.map(p => p.y * s.width + p.x)] } as never; };
  const before = home(); ask(before); const at = { ...before.b.garden!.at };
  // Laid first, about to be laid, or worn and to be mended: they dig elsewhere.
  for (const make of [(s: WorldState) => lay(s, { x: at.x + 1, y: at.y }), (s: WorldState) => { s.roads = { laid: [], worn: [at.y * s.width + at.x + 1] } as never; }, (s: WorldState) => { s.roads = { laid: [], going: { to: 'x', tiles: [{ x: at.x + 1, y: at.y }], of: 1, against: [], why: '' } } as never; }]) {
    const t = home(); make(t.s); ask(t); expect(t.b.garden).toBeDefined(); expect(t.b.garden!.at).not.toEqual(at);
  }
  // An older save with both: the road stays, and the bed does not come back when the stones have worn.
  lay(before.s, { x: at.x + 1, y: at.y }); expect(audit(before.s).some(p => p.includes('garden'))).toBe(true); bringUpToDate(before.s); expect(before.b.garden).toBeUndefined(); expect(audit(before.s).some(p => p.includes('garden'))).toBe(false);
});
test('in a town from before beds kept off the roads, what happened then happens again', () => {
  const t = home(); delete t.s.bedsClear; ask(t); const at = t.b.garden!.at; t.s.roads = { laid: [at.y * t.s.width + at.x + 1], steps: {} } as never; t.s.tick += 72000; ask(t); expect(t.b.garden).toMatchObject({ step: 2, at }); bringUpToDate(t.s); expect(t.s.bedsClear).toBe(true); expect(t.b.garden).toBeUndefined();
});
test('stones laid across a bed clear it, and it does not come back', () => {
  const t = home(2); ask(t); const g = t.b.garden!.at, i = g.y * t.s.width + g.x + 1; t.s.treasury += 500; t.s.ledger.coins += 500; createItem(t.s, { kind: 'character', id: t.c.id }, 'stone', 1); Object.assign(t.s, { roads: { laid: [], worn: [i] } });
  applyTick(t.s, [{ kind: 'plan', characterId: t.c.id, actions: [{ type: 'build', pave: true }] }]); t.run(1500); expect((t.s as WorldState).roads!.laid).toContain(i); expect(t.b.garden).toBeUndefined();
});
test('a ruin is no shelter, and whoever waits for an answer stays within call of the other', () => {
  const wait = (condition: number, other: { x: number; y: number }): string | undefined => { const t = home(), o = Object.values(t.s.characters)[1]!; t.b.condition = condition; t.s.weather.kind = 'rain'; t.c.driver = 'routine'; t.c.pos = { x: 41, y: 48 }; o.pos = other;
    t.s.proposals.p900 = { id: 'p900', kind: 'trade', from: t.c.id, to: o.id, give: { item: null, qty: 0, coins: 0 }, want: { item: null, qty: 0, coins: 1 }, expiresTick: t.s.tick + 9000 } as never; return routinePlan(t.s, t.c.id)[0]?.type; };
  expect(wait(100, { x: 42, y: 48 })).toBe('move'); expect(wait(0, { x: 42, y: 48 })).toBe('wait'); expect(wait(100, { x: 41, y: 56 })).toBe('wait');
  // One that falls to pieces while they are in it.
  const t = home(); t.s.weather.kind = 'rain'; t.c.driver = 'routine'; t.c.current = { action: { type: 'wait', ticks: 250 }, path: [], phase: 'doing', ticksLeft: 200, repaths: 0 }; expect(shelterOf(t.s, t.c)?.id).toBe(t.b.id); t.b.condition = 0; expect(shelterOf(t.s, t.c)).toBeUndefined();
});
test('there is room to stand all round a shop, a workshop or the market: no bed is dug there, and one that is there makes way', () => {
  for (const kind of ['market', 'bakery', 'workshop']) {
    const t = home(); ask(t); const first = { ...t.b.garden!.at }, near = { id: 'b900', kind, pos: { x: first.x + 3, y: first.y }, ownerId: null, condition: 100 } as Building, touches = (): boolean => { const g = gardenRect(t.b.garden!), r = footprint(t.s.rules, near); return g.x <= r.x + r.w && r.x <= g.x + g.w && g.y <= r.y + r.h && r.y <= g.y + g.h; };
    // It came up beside the bed: they begin another further off.
    t.s.buildings.b900 = near; expect(touches(), kind).toBe(true); ask(t); expect(t.b.garden!.step, kind).toBe(1); expect(touches(), kind).toBe(false);
    // Right beside a neighbour's house or a hut there is no trade, and nothing is in the way.
    for (const other of ['house', 'hut']) { const u = home(); ask(u); u.s.buildings.b900 = { ...near, kind: other }; expect(gardenOf(u.s, u.b), other).toBeDefined(); }
  }
  const old = home(); delete old.s.clearDoors; ask(old); const g = old.b.garden!; old.s.buildings.b900 = { id: 'b900', kind: 'bakery', pos: { x: g.at.x + 3, y: g.at.y }, ownerId: null, condition: 100 } as Building; expect(gardenOf(old.s, old.b)).toBeDefined(); bringUpToDate(old.s); expect(old.s.clearDoors).toBe(true); expect(old.b.garden).toBeUndefined();
});
