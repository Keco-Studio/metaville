import { expect, test } from 'vitest';
import type { Action } from '@metaville/shared';
import { applyTick, countItem, createItem, createWorld, footprint, trained } from '../src/index';

const cooking = (job: string, skill = 0) => {
  const s = createWorld(1, 10), c = Object.values(s.characters).find(x => x.job === job)!, b = Object.values(s.buildings).find(x => x.kind === 'inn')!, r = footprint(s.rules, b), me = { kind: 'character' as const, id: c.id };
  c.driver = 'ai'; c.pos = { x: r.x, y: r.y + r.h }; c.skills.cooking = skill; createItem(s, me, 'fish', 1); createItem(s, me, 'berries', 1);
  applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [{ type: 'craft', recipe: 'meal', targetId: b.id } as Action] }]);
  let ticks = 0; while (countItem(s, me, 'meal') === 0 && ticks < 3000) { applyTick(s, []); ticks++; } return ticks;
};
test('a meal takes the fisher three times as long as the cook', () => { const cook = cooking('cook'), fisher = cooking('fisher'); expect(cook).toBeLessThan(310); expect(fisher).toBeGreaterThan(880); expect(fisher).toBeLessThan(910); });
test('with practice anyone learns a trade', () => { expect(cooking('fisher', 5)).toBeLessThan(310); });
test('what belongs to no trade takes everyone the same', () => { const s = createWorld(1, 10), c = Object.values(s.characters)[0]!; s.rules.recipes.kite = { ...s.rules.recipes.plank!, skill: 'kite_making' }; expect(trained(s, c, 'kite')).toBe(true); expect(trained(s, c, 'plank')).toBe(false); });
test('people arrive with food for the first hours, not for days', () => { const s = createWorld(1, 10); for (const c of Object.values(s.characters)) expect(countItem(s, { kind: 'character', id: c.id }, 'bread')).toBe(2); });
