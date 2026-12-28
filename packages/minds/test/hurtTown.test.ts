import { expect, test } from 'vitest';
import { createItem, createWorld, measure } from '@metaville/sim';
import type { WorldState } from '@metaville/shared';
import { digestText } from '../src/index';

const told = (s: WorldState): string => digestText(s, { now: measure(s), dayAgo: null, threeDaysAgo: null, events: [], pending: [], past: [], lastReviews: [], rhythm: '' });
// The world mind called a town "bustling and healthy" in which ten of eleven were wounded and no medicine had ever been made.
test('the world mind is told how many are ill or wounded, who, and whether there is any help', () => {
  const s = createWorld(7, 11, 'wild'), all = Object.values(s.characters); expect(told(s)).toContain('ill or wounded now: 0'); expect(told(s)).not.toContain('Many are in trouble');
  all[0]!.hurtUntil = s.tick + 9000; expect(told(s)).toContain('1 of 11 people is ill or wounded. There is no medicine in town, and no healing house stands.'); expect(told(s)).not.toContain('Many are in trouble');
  for (const c of all.slice(1, 9)) c.hurtUntil = s.tick + 9000; all[9]!.illUntil = s.tick + 9000;
  expect(told(s)).toContain('ill or wounded now: 10'); expect(told(s)).toContain('Many are in trouble: 10 of 11 people are ill or wounded. There is no medicine in town, and no healing house stands.');
  expect(told(s)).toMatch(new RegExp(`${all[0]!.name} .*, wounded`)); expect(told(s)).toMatch(new RegExp(`${all[9]!.name} .*, ill`)); expect(told(s)).not.toMatch(new RegExp(`${all[10]!.name} .*, (ill|wounded)`));
  const hut = Object.values(s.buildings)[0]!; s.buildings.b900 = { ...hut, id: 'b900', kind: 'healer', site: { step: 1, has: {} } as never }; expect(told(s)).toContain('The healing house is only begun: 1 of 5 steps done.');
  delete s.buildings.b900.site; createItem(s, { kind: 'character', id: all[1]!.id }, 'medicine', 2); expect(told(s)).toContain('There is 2 medicine in town, and a healing house to make more.');
});
