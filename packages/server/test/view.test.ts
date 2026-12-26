import { createWorld, footprint } from '@metaville/sim';
import { expect, test } from 'vitest';
import { characterView } from '../src/view';

test('the page is told who sleeps indoors, and who has a cold', () => {
  const s = createWorld(1, 10), c = Object.values(s.characters)[0]!, home = s.buildings[c.homeId!]!, r = footprint(s.rules, home);
  c.pos = { x: r.x, y: r.y + r.h }; expect(characterView(s, c)).not.toHaveProperty('indoors'); expect(characterView(s, c)).not.toHaveProperty('ill');
  c.status = 'asleep'; c.illUntil = s.tick + 10; expect(characterView(s, c)).toMatchObject({ indoors: home.id, ill: true });
  c.pos = { x: r.x, y: r.y + r.h + 5 }; expect(characterView(s, c)).not.toHaveProperty('indoors');
});

test('the page is told who works indoors, on what, and how far along it is', () => {
  const s = createWorld(1, 10), c = Object.values(s.characters).find(x => x.job === 'cook')!, inn = Object.values(s.buildings).find(b => b.kind === 'inn')!, r = footprint(s.rules, inn), all = s.rules.recipes.meal!.ticks;
  c.pos = { x: r.x, y: r.y + r.h };
  const at = (left: number, phase: 'doing' | 'walking' = 'doing') => { c.current = { action: { type: 'craft', recipe: 'meal', targetId: inn.id }, path: [], phase, ticksLeft: left, repaths: 0 }; return characterView(s, c); };
  expect(at(all, 'walking')).not.toHaveProperty('indoors'); expect(at(all, 'walking')).not.toHaveProperty('making');
  expect(at(all)).toMatchObject({ indoors: inn.id, making: { item: 'meal', part: 0 } });
  expect(at(all / 2).making?.part).toBe(1); expect(at(1).making?.part).toBe(2);
  s.rules.recipes.meal!.building = null; const open = at(1); expect(open).not.toHaveProperty('indoors'); expect(open.making).toEqual({ item: 'meal', part: 2 });
});
