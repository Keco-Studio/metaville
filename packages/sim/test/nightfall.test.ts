import type { Action, Character, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, bringUpToDate, createWorld, tile, distance } from '../src/index';

/** Half an hour before nightfall somebody is cutting wood, with two more to cut after that. */
function dusk(hour = 20.5): { s: WorldState; c: Character; tree: Action } {
  const s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0]!; s.creatures = {}; for (const o of Object.values(s.characters)) if (o !== c) { o.driver = 'human'; o.plan = []; o.current = null; }
  s.tick = 72000 + hour * 3000; const n = Object.values(s.nodes).filter(x => x.kind === 'tree' && x.amount > 3).sort((a, b) => distance(c.pos, tile(a.pos)) - distance(c.pos, tile(b.pos)))[0]!; c.pos = { x: n.pos.x, y: n.pos.y + 1 };
  c.needs = { fed: 80, energy: 50, health: 100 }; c.current = null; /* Somebody who keeps early hours. */ c.personality = 'Patient, hard-working, and always prepared'; const tree: Action = { type: 'gather', targetId: n.id }; c.plan = [tree, tree, tree]; return { s, c, tree };
}
const until = (s: WorldState, done: () => boolean): number => { const from = s.tick; while (!done() && s.tick - from < 72000) applyTick(s, []); return (s.tick % 72000) / 3000; };

test('at nightfall people finish what they have in hand and go to bed, and are up in the morning', () => {
  const { s, c } = dusk(); let cut = 0; const step = (): boolean => { for (const e of applyTick(s, [])) if (e.actorId === c.id && e.type === 'item_gathered' && e.data.item === 'wood') cut++; return c.status === 'asleep'; };
  while (!step() && s.tick < 72000 * 2); const bed = (s.tick % 72000) / 3000; expect(bed).toBeGreaterThan(21); expect(bed).toBeLessThan(22.5);
  // It may lie on their fire by now.
  expect(cut).toBeGreaterThan(0);
  expect(until(s, () => c.status === 'awake')).toBeLessThan(8);
});
test('whoever is still on the way to such work at nightfall turns back', () => {
  const { s, c, tree } = dusk(20.995); delete s.selves; const home = s.buildings[c.homeId!]!.pos; c.pos = { x: home.x, y: home.y + 3 }; const far = Object.values(s.nodes).filter(n => n.kind === 'tree' && n.amount > 3 && distance(c.pos, tile(n.pos)) > 24)[0]!; c.plan = [{ ...tree, targetId: far.id } as Action];
  expect(until(s, () => c.status === 'asleep')).toBeLessThan(21.6);
});
test('whoever is hungry and has nothing to eat still looks for something first', () => {
  const { s, c } = dusk(21.2); c.items = c.items.filter(i => !(s.rules.items[i.item]!.feeds > 0)); c.needs.fed = 30; const bush = Object.values(s.nodes).find(n => n.kind === 'berry_bush' && n.amount > 3)!; c.pos = { x: bush.pos.x, y: bush.pos.y + 1 }; c.plan = [{ type: 'gather', targetId: bush.id }];
  let ate = false; until(s, () => { ate ||= c.current?.action.type === 'eat'; return c.status === 'asleep'; }); expect(ate).toBe(true);
});
test('whoever is hungry and has nothing to eat leaves the wood as well, and looks for food at once', () => {
  const { s, c } = dusk(20.8); c.items = c.items.filter(i => !(s.rules.items[i.item]!.feeds > 0)); c.needs = { fed: 45, energy: 45, health: 100 }; let cuts = 0, food = false;
  while (!food && s.tick < 72000 * 2) for (const e of applyTick(s, [])) { if (e.actorId !== c.id) continue; if (e.type === 'item_gathered' && e.data.item === 'wood') cuts++; if (['item_eaten', 'item_bought'].includes(e.type) || (e.type === 'item_gathered' && e.data.item !== 'wood')) food = true; }
  expect([food, cuts]).toEqual([true, 1]);
});
test('only habit goes by the sun: who thinks for themselves, or is played, works as long as they like, and so did people in towns of before', () => {
  for (const who of ['ai', 'human', 'old'] as const) {
    const { s, c } = dusk(); if (who === 'old') delete s.byDaylight; else c.driver = who; let cut = 0; const from = s.tick;
    while (s.tick - from < 9000) for (const e of applyTick(s, [])) if (e.type === 'item_gathered' && e.actorId === c.id) cut++; expect([who, cut]).toEqual([who, 3]);
  }
  const { s } = dusk(); delete s.byDaylight; bringUpToDate(s); expect(s.byDaylight).toBe(true);
});
