import { expect, test } from 'vitest';
import { applyTick, createWorld, distance, footprint, routinePlan } from '../src/index';

test('by habit, people with nothing to do are often on their way somewhere', () => {
  const s = createWorld(1, 10); s.weather.untilTick = 200_000; while (s.tick < 72_000 + 24_000) applyTick(s, []);
  let still = 0, all = 0; for (let i = 0; i < 24_000; i++) { applyTick(s, []); if (s.tick % 20 === 0) for (const c of Object.values(s.characters)) { all++; if (!c.current || c.current.action.type === 'wait') still++; } }
  expect(still / all).toBeLessThan(0.68);
});
test('by habit, some walk over to a neighbour who is up, and stand beside them, not on them', () => {
  const s = createWorld(1, 10), c = Object.values(s.characters).find(x => x.job === 'healer')!, others = Object.values(s.characters).filter(x => x !== c); s.tick = 30_000;
  for (const x of others) x.status = 'asleep'; const friend = others[0]!; friend.status = 'awake'; const well = Object.values(s.buildings).find(b => b.kind === 'well')!.pos; friend.pos = { x: well.x + 4, y: well.y + 4 }; c.pos = { x: well.x + 9, y: well.y + 4 }; c.needs = { fed: 90, energy: 90, health: 100 }; c.items = []; c.coins = 20; for (const n of Object.values(s.nodes)) n.amount = 0; for (const b of Object.values(s.buildings)) b.condition = 100;
  let visits = 0, walks = 0; for (let i = 0; i < 200; i++) { const m = routinePlan(s, c.id).find(a => a.type === 'move'); if (m?.type !== 'move') continue; walks++;
    const away = Math.hypot(m.to.x - friend.pos.x, m.to.y - friend.pos.y); expect(away).toBeGreaterThan(0); const byHouse = Object.values(s.buildings).some(b => distance(m.to, footprint(s.rules, b)) <= 2); if (away <= 2 && !byHouse) visits++; else if (away <= 1.5) visits++; }
  expect(walks).toBeGreaterThan(150); expect(visits).toBeGreaterThan(30); expect(visits).toBeLessThan(150);
});
test('by habit, whoever waits for an answer, or is asked something, stays where they can be found', () => {
  const s = createWorld(1, 10), [c, d] = Object.values(s.characters).slice(-2) as [never, never] as unknown as (typeof s.characters)[string][]; s.tick = 30_000;
  for (const x of [c!, d!]) { x.needs = { fed: 90, energy: 90, health: 100 }; x.items = []; x.coins = 20; } for (const n of Object.values(s.nodes)) n.amount = 0; for (const b of Object.values(s.buildings)) b.condition = 100;
  const moves = (id: string) => Array.from({ length: 60 }, () => routinePlan(s, id)).filter(p => p.some(a => a.type === 'move')).length; expect(moves(c!.id)).toBeGreaterThan(40);
  s.proposals.p1 = { id: 'p1', kind: 'trade', from: c!.id, to: d!.id, give: { item: null, qty: 0, coins: 1 }, want: { item: 'fish', qty: 1, coins: 0 }, items: [], coins: 0, expiresTick: s.tick + 900 } as never;
  expect(moves(c!.id)).toBe(0); expect(moves(d!.id)).toBe(0);
});
test('by habit, nobody goes to stand about behind a building, where they cannot be seen', () => {
  const s = createWorld(1, 11), c = Object.values(s.characters).find(x => x.job === 'healer')!; s.tick = 30_000; c.needs = { fed: 90, energy: 90, health: 100 }; c.items = []; c.coins = 20; for (const n of Object.values(s.nodes)) n.amount = 0; for (const b of Object.values(s.buildings)) b.condition = 100;
  let walks = 0, behind = 0; for (let i = 0; i < 400; i++) { const m = routinePlan(s, c.id).find(a => a.type === 'move'); if (m?.type !== 'move') continue; walks++;
    if (Object.values(s.buildings).some(b => { const r = footprint(s.rules, b); return b.kind !== 'well' && m.to.x >= r.x && m.to.x < r.x + r.w && m.to.y < r.y && m.to.y >= r.y - 3; })) behind++; }
  expect(walks).toBeGreaterThan(300); expect(behind).toBe(0);
});
test('by habit, nobody goes to stand about squeezed against the side of a building', () => {
  const s = createWorld(1, 11), c = Object.values(s.characters).find(x => x.job === 'healer')!; s.tick = 30_000; c.needs = { fed: 90, energy: 90, health: 100 }; c.items = []; c.coins = 20; for (const n of Object.values(s.nodes)) n.amount = 0; for (const b of Object.values(s.buildings)) b.condition = 100;
  let walks = 0, beside = 0; for (let i = 0; i < 400; i++) { const m = routinePlan(s, c.id).find(a => a.type === 'move'); if (m?.type !== 'move') continue; walks++;
    if (Object.values(s.buildings).some(b => { const r = footprint(s.rules, b); return b.kind !== 'well' && r.h > 1 && (m.to.x === r.x - 1 || m.to.x === r.x + r.w) && m.to.y >= r.y && m.to.y < r.y + r.h; })) beside++; }
  expect(walks).toBeGreaterThan(300); expect(beside).toBe(0);
});
test('by habit, some now and then go down to the water, near the houses', () => {
  const s = createWorld(1, 11), c = Object.values(s.characters).find(x => x.job === 'healer')!; s.tick = 30_000; s.creatures = {}; c.needs = { fed: 90, energy: 90, health: 100 }; c.items = []; c.coins = 20; for (const n of Object.values(s.nodes)) n.amount = 0; for (const b of Object.values(s.buildings)) b.condition = 100;
  for (const x of Object.values(s.characters)) if (x !== c) x.status = 'asleep'; s.treasury = 0;
  const wet = (x: number, y: number) => s.terrain[y * s.width + x] === 'water'; c.pos = { x: 60, y: 45 };
  let walks = 0, shore = 0; for (let i = 0; i < 300; i++) { const m = routinePlan(s, c.id).find(a => a.type === 'move'); if (m?.type !== 'move') continue; walks++; const { x, y } = m.to;
    if (wet(x - 1, y) || wet(x + 1, y) || wet(x, y - 1) || wet(x, y + 1)) { shore++; expect(Object.values(s.buildings).some(b => distance(m.to, footprint(s.rules, b)) <= 4)).toBe(true); } }
  expect(walks).toBeGreaterThan(250); expect(shore / walks).toBeGreaterThan(0.2); expect(shore / walks).toBeLessThan(0.6);
});
