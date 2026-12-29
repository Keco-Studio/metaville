import { applyTick, createItem, createWorld, routinePlan } from '../src/index';
import type { Character, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';

/** A baker with a bakery and plenty of flour, and a fisher with a free hour beside it. */
function shop(land: 'wild' | 'settled' = 'wild') {
  const s = createWorld(7, 11, land), all = Object.values(s.characters), of = (job: string): Character => all.find(c => c.job === job)!, baker = of('baker'), c = of('fisher'); s.creatures = {}; s.tick = 9 * 3000; s.nodes = {}; s.offers = {};
  for (const x of all) { x.driver = 'human'; x.plan = []; x.current = null; x.items = []; x.pos = { x: 3 + all.indexOf(x), y: 3 }; x.needs = { fed: 100, energy: 100, health: 100 }; }
  const b = Object.values(s.buildings).find(x => x.kind === 'bakery') ?? (s.buildings.b900 = { ...Object.values(s.buildings)[0]!, id: 'b900', kind: 'bakery', ownerId: baker.id, pos: { x: 60, y: 60 }, condition: 100 }); b.condition = 100; createItem(s, { kind: 'character', id: baker.id }, 'flour', 30);
  baker.pos = { x: b.pos.x + 1, y: b.pos.y + 4 }; c.pos = { x: baker.pos.x + 2, y: baker.pos.y }; createItem(s, { kind: 'character', id: c.id }, 'tool', 1);
  const events: string[] = [], run = (n: number): void => { for (let i = 0; i < n; i++) { for (const x of [baker, c]) x.needs = { fed: 100, energy: 100, health: 100 }; for (const e of applyTick(s, [])) if (e.type === 'learned_trade') events.push(`${s.characters[e.actorId!]!.job} ${String(e.data.skill)} ${s.characters[e.targetId!]!.job}`); } };
  const bake = (n: number): void => { for (let i = 0; i < n; i++) { baker.plan = [{ type: 'craft', recipe: 'bread', targetId: b.id }]; run(1); while (baker.current) run(1); } };
  return { s, baker, c, b, events, run, bake };
}
const baking = (c: Character): number => c.skills.baking ?? 0;
// One miller, one baker, one cook, and six people with free hours who had no way to learn any of it.
test('whoever stands by and watches a craft being done learns it, slowly, and in the end knows it', () => {
  const t = shop(); t.bake(1); t.c.pos = { x: t.baker.pos.x + 1, y: t.baker.pos.y }; const watch = (): void => { t.c.plan = [{ type: 'wait', ticks: 3000 }]; }; watch(); t.run(2); t.bake(1); expect(baking(t.c)).toBeCloseTo(0.5); expect(baking(t.baker)).toBeCloseTo(0.2);
  t.c.skills.baking = 4.9; watch(); t.run(2); t.bake(1); expect(baking(t.c)).toBe(5.4); expect(t.events).toEqual(['fisher baking baker']); watch(); t.run(2); t.bake(1); expect(baking(t.c)).toBe(5.4); expect(t.events).toHaveLength(1);
});
test('not from far off, nor while busy, nor from somebody who does not know it, nor in towns of old', () => {
  const far = shop(); far.bake(1); far.c.pos = { x: far.baker.pos.x + 6, y: far.baker.pos.y }; far.c.plan = [{ type: 'wait', ticks: 3000 }]; far.run(2); far.bake(1); expect(baking(far.c)).toBe(0);
  const clumsy = shop(); clumsy.baker.job = 'miner'; clumsy.bake(1); clumsy.c.pos = { x: clumsy.baker.pos.x + 1, y: clumsy.baker.pos.y }; clumsy.c.plan = [{ type: 'wait', ticks: 9000 }]; clumsy.run(2); clumsy.bake(1); expect(baking(clumsy.c)).toBe(0);
  const old = shop('settled'); old.bake(1); old.c.pos = { x: old.baker.pos.x + 1, y: old.baker.pos.y }; old.c.plan = [{ type: 'wait', ticks: 3000 }]; old.run(2); old.bake(1); expect(baking(old.c)).toBe(0);
});
test('with a free hour they go and watch somebody at work, not those who have a craft of their own, and two at most', () => {
  const goes = (change: (t: ReturnType<typeof shop>) => void = () => {}): number => { const t = shop(); t.baker.plan = [{ type: 'craft', recipe: 'bread', targetId: t.b.id }]; for (let i = 0; i < 3000 && t.baker.current?.phase !== 'doing'; i++) t.run(1); expect(t.baker.current?.phase).toBe('doing'); t.c.pos = { x: t.baker.pos.x + 8, y: t.baker.pos.y }; t.c.driver = 'routine'; change(t); let n = 0;
    for (let i = 0; i < 60; i++) { t.s.rng = { s: i * 7919 + 1 } as WorldState['rng']; const p = routinePlan(t.s, t.c.id); if (p[0]?.type === 'move' && Math.abs(p[0].to.x - t.baker.pos.x) + Math.abs(p[0].to.y - t.baker.pos.y) <= 2 && p[1]?.type === 'wait' && p[1].ticks >= 300) n++; } return n; };
  expect(goes()).toBeGreaterThan(10); expect(goes(t => { t.c.job = 'cook'; })).toBe(0); expect(goes(t => { t.c.skills.baking = 5; })).toBe(0); // One trade at a time, and one is enough.
  expect(goes(t => { t.c.skills = { milling: 0.4, baking: 0.2 }; })).toBe(0); expect(goes(t => { t.c.skills = { milling: 0.2, baking: 0.4 }; })).toBeGreaterThan(10); expect(goes(t => { t.c.skills = { cooking: 5 }; })).toBe(0); expect(goes(t => { t.c.hurtUntil = t.s.tick + 9000; })).toBe(0);
  expect(goes(t => { for (const [i, x] of Object.values(t.s.characters).filter(x => x !== t.c && x !== t.baker).slice(0, 2).entries()) { x.pos = { x: t.baker.pos.x + (i ? 1 : -1), y: t.baker.pos.y }; x.current = { action: { type: 'wait', ticks: 900 }, path: [], phase: 'doing', ticksLeft: 900, repaths: 0 }; } })).toBe(0);
});
test('who knows a craft is quicker at it by hand as well', () => {
  const time = (skill: number, job = 'fisher', land: 'wild' | 'settled' = 'wild'): number => { const t = shop(land); t.c.job = job; t.c.homeId = null; if (skill) t.c.skills.baking = skill; createItem(t.s, { kind: 'character', id: t.c.id }, 'grain', 2); t.c.plan = [{ type: 'craft', recipe: 'bread_by_hand', targetId: null }]; t.run(2); return t.c.current!.ticksLeft; };
  const slow = time(0); expect(time(4.9)).toBe(slow); expect(time(5) / slow).toBeCloseTo(0.6, 1); expect(time(0, 'baker') / slow).toBeCloseTo(0.6, 1); expect(time(0, 'cook')).toBe(slow);
});

test('moving into a shortage trade does not qualify a new baker to teach it', () => {
  const t = shop(); t.baker.late = { at: t.s.tick, for: 'bread' }; t.bake(1);
  t.c.pos = { x: t.baker.pos.x + 1, y: t.baker.pos.y };
  t.c.plan = [{ type: 'wait', ticks: 9000 }]; t.run(2); t.bake(1);
  expect(baking(t.baker)).toBeCloseTo(0.2); expect(baking(t.c)).toBe(0);
  t.baker.skills.baking = 5; t.bake(1); expect(baking(t.c)).toBeCloseTo(0.5);
});
