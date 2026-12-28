import { applyTick, createWorld } from '../src/index';
import { expect, test } from 'vitest';

/** How much grows in five nights on a field of whoever has this job, with so much practice. */
function grown(job: string, farming = 0, land: 'wild' | 'settled' = 'wild', owned = true): number {
  const s = createWorld(7, 11, land), c = Object.values(s.characters).find(x => x.job === job)!; for (const x of Object.values(s.characters)) { x.driver = 'human'; x.plan = []; x.current = null; }
  s.creatures = {}; c.skills.farming = farming; s.nodes = { n900: { id: 'n900', kind: 'field', pos: { x: 5, y: 5 }, amount: 0, ownerId: owned ? c.id : null } as never }; let all = 0;
  for (let day = 1; day <= 30; day++) { s.tick = day * 72_000 + 15_000 - 1; s.rules = { ...s.rules, nodes: { ...s.rules.nodes, field: { ...s.rules.nodes.field!, max: 99 } } }; s.nodes.n900!.amount = 0; applyTick(s, []); all += s.nodes.n900!.amount; } return all;
}
// Everybody's plot grew as well as the farmer's, so nobody but the miller ever needed a farmer's grain.
test('a field grows a third as well for whoever has not learned to farm', () => {
  const full = grown('farmer'); expect(full).toBeGreaterThan(100); const poor = grown('fisher'); expect(poor / full).toBeGreaterThan(0.2); expect(poor / full).toBeLessThan(0.47);
  expect(grown('fisher', 5) / full).toBeGreaterThan(0.85); expect(grown('fisher', 4.9) / full).toBeLessThan(0.47);
  expect(grown('fisher', 0, 'wild', false) / full).toBeGreaterThan(0.85); expect(grown('fisher', 0, 'settled') / full).toBeGreaterThan(0.85);
});
// By the twentieth day everybody had learned it from cutting their own bread, and nobody bought grain any more.
test('it is learned beside a farmer, and not alone on their own plot', () => {
  const cut = (withFarmer: boolean, land: 'wild' | 'settled' = 'wild'): number => { const s = createWorld(7, 11, land), all = Object.values(s.characters), c = all.find(x => x.job === 'fisher')!, f = all.find(x => x.job === 'farmer')!; s.creatures = {};
    for (const x of all) { x.driver = 'human'; x.plan = []; x.current = null; x.pos = { x: 3 + all.indexOf(x), y: 3 }; } s.nodes = { n900: { id: 'n900', kind: 'field', pos: { x: 60, y: 62 }, amount: 9, ownerId: c.id } as never }; c.pos = { x: 60, y: 61 }; if (withFarmer) f.pos = { x: 62, y: 61 }; c.skills.farming = 4.85;
    for (let i = 0; i < 4000; i++) applyTick(s, i ? [] : [{ kind: 'plan', characterId: c.id, actions: [{ type: 'gather', targetId: 'n900' }, { type: 'gather', targetId: 'n900' }] }]); return c.skills.farming; };
  expect(cut(false)).toBeLessThan(5); expect(cut(true)).toBeGreaterThanOrEqual(5); expect(cut(false, 'settled')).toBeGreaterThanOrEqual(5);
});
