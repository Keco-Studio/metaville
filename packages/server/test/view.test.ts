import { createWorld, footprint } from '@metaville/sim';
import { expect, test } from 'vitest';
import { characterView } from '../src/view';

test('the page is told who sleeps indoors, and who has a cold', () => {
  const s = createWorld(1, 10), c = Object.values(s.characters)[0]!, home = s.buildings[c.homeId!]!, r = footprint(s.rules, home);
  c.pos = { x: r.x, y: r.y + r.h }; expect(characterView(s, c)).not.toHaveProperty('indoors'); expect(characterView(s, c)).not.toHaveProperty('ill');
  c.status = 'asleep'; c.illUntil = s.tick + 10; expect(characterView(s, c)).toMatchObject({ indoors: home.id, ill: true });
  c.pos = { x: r.x, y: r.y + r.h + 5 }; expect(characterView(s, c)).not.toHaveProperty('indoors');
});
