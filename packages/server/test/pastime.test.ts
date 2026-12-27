import { expect, test } from 'vitest';
import { createWorld, footprint } from '@metaville/sim';
import type { Pos } from '@metaville/shared';
import { characterView } from '../src/view';

function idle() {
  const s = createWorld(1, 11), [c, other] = Object.values(s.characters) as [typeof s.characters[string], typeof s.characters[string]];
  s.tick = 30_000; s.weather = { ...s.weather, kind: 'clear' }; s.creatures = {};
  for (const x of Object.values(s.characters)) { x.pos = { x: 0, y: 0 }; x.status = 'asleep'; }
  const rest = (who: typeof c, pos: Pos): void => { who.status = 'awake'; who.pos = pos; who.facing = 'down'; who.plan = []; who.current = { action: { type: 'wait', ticks: 90 }, path: [], phase: 'doing', ticksLeft: 50, repaths: 0 }; };
  return { s, c, other, rest };
}
const seen = (s: ReturnType<typeof idle>['s'], c: ReturnType<typeof idle>['c']) => { const { doing, facing } = characterView(s, c); return [doing, facing]; };

test('whoever rests beside something looks at it, and the caption says what', () => {
  const { s, c, other, rest } = idle();
  s.terrain = s.terrain.map(() => 'grass'); s.buildings = Object.fromEntries(Object.entries(s.buildings).filter(([, b]) => b.kind === 'market' || b.id === c.homeId));
  rest(c, { x: 5, y: 5 }); expect(seen(s, c)).toEqual(['resting', 'down']);
  s.terrain[5 * s.width + 4] = 'water'; expect(seen(s, c)).toEqual(['watching the water', 'left']);
  rest(other, { x: 6, y: 5 }); expect(seen(s, c)).toEqual([`standing with ${other.name}`, 'right']); expect(seen(s, other)).toEqual([`standing with ${c.name}`, 'left']);
  other.current!.phase = 'walking'; expect(seen(s, c)[0]).toBe('watching the water');
  const beside = (kind: string): Pos => { const r = footprint(s.rules, Object.values(s.buildings).find(b => (kind === 'home' ? b.id === c.homeId : b.kind === kind))!); return { x: r.x, y: r.y + r.h }; };
  rest(c, beside('market')); expect(seen(s, c)).toEqual(['looking over the market', 'up']);
  // Nobody stands and stares at their own wall.
  rest(c, beside('home')); expect(seen(s, c)).toEqual(['resting outside their home', 'down']);
});
test('whoever is played by a person looks where that person turned them, and in the rain nobody admires the water', () => {
  const { s, c, rest } = idle(); s.buildings = {}; s.terrain = s.terrain.map(() => 'grass'); rest(c, { x: 5, y: 5 }); s.terrain[5 * s.width + 4] = 'water';
  c.driver = 'human'; expect(seen(s, c)).toEqual(['resting', 'down']);
  c.driver = 'ai'; s.weather = { ...s.weather, kind: 'rain' }; expect(seen(s, c)).toEqual(['resting', 'down']);
});
test('of two beside them, they are standing with the nearer', () => {
  const { s, c, other, rest } = idle(), third = Object.values(s.characters)[2]!; s.buildings = {}; s.terrain = s.terrain.map(() => 'grass');
  rest(c, { x: 5, y: 5 }); rest(other, { x: 7, y: 5 }); rest(third, { x: 4, y: 5 });
  expect(seen(s, c)).toEqual([`standing with ${third.name}`, 'left']);
});
test('beside any other building the caption names it, and a creature close by is watched', () => {
  const { s, c, rest } = idle(); s.terrain = s.terrain.map(() => 'grass');
  const below = (b: { id: string }, down: number): Pos => { const r = footprint(s.rules, s.buildings[b.id]!); return { x: r.x, y: r.y + r.h - 1 + down }; }, all = Object.values(s.buildings), kind = (k: string) => all.find(b => b.kind === k)!;
  rest(c, below(kind('well'), 2)); expect(seen(s, c)).toEqual(['resting by the well', 'down']);
  rest(c, below(kind('healer'), 1)); expect(seen(s, c)[0]).toBe('resting by the healer\'s house');
  const oren = Object.values(s.characters).find(x => x.job === 'baker')!; rest(c, below({ id: oren.homeId! }, 2)); expect(seen(s, c)[0]).toBe(`resting outside ${oren.name}'s home`);
  const at = c.pos, kindOf = Object.keys(s.rules.species)[0]!; s.creatures = { a1: { id: 'a1', species: kindOf, pos: { x: at.x + 1, y: at.y }, ownerId: null } as never };
  expect(seen(s, c)).toEqual([`watching a ${s.rules.species[kindOf]!.name.toLowerCase()}`, 'right']);
});
