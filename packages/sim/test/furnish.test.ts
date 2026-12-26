import { expect, test } from 'vitest';
import { ActionSchema, type Action } from '@metaville/shared';
import { actionError, applyTick, audit, countItem, createItem, createWorld, homeCold, routinePlan, sleepShare } from '../src/index';

const me = (id: string) => ({ kind: 'character' as const, id });
const town = () => {
  const s = createWorld(1, 10), by = (job: string) => Object.values(s.characters).find(c => c.job === job)!, c = by('fisher'), home = s.buildings[c.homeId!]!; s.tick = 30_000; c.driver = 'human'; c.needs = { fed: 90, energy: 90, health: 100 };
  c.pos = { x: home.pos.x, y: home.pos.y + 3 }; return { s, by, c, home };
};
test('eight planks furnish your own home, three times and no more', () => {
  const { s, by, c, home } = town(), a: Action = { type: 'build', furnishId: home.id }; expect(ActionSchema.safeParse(a).success).toBe(true);
  createItem(s, me(c.id), 'plank', 7); expect(actionError(s, c.id, a)).toBe('no_item'); createItem(s, me(c.id), 'plank', 18); const seen: unknown[] = [];
  expect(actionError(s, by('miner').id, a)).not.toBeNull(); expect(actionError(s, c.id, { type: 'build', furnishId: by('miner').homeId! })).toBe('not_allowed');
  for (let k = 1; k <= 3; k++) { applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [a] }]); for (let i = 0; i < 900 && (home.comfort ?? 0) < k; i++) seen.push(...applyTick(s, []).filter(e => e.type === 'furnished').map(e => e.data.comfort)); expect(home.comfort).toBe(k); }
  expect(seen).toEqual([1, 2, 3]); expect(countItem(s, me(c.id), 'plank')).toBe(1); createItem(s, me(c.id), 'plank', 8); expect(actionError(s, c.id, a)).toBe('invalid'); expect(audit(s)).toEqual([]);
});
test('in a nicer home people are rested sooner and catch fewer colds', () => { expect([0, 3].map(sleepShare)).toEqual([1, 0.7]); expect(homeCold(3)).toBeLessThan(homeCold(0) / 2); expect(homeCold(undefined)).toBe(homeCold(0)); });
test('by habit, whoever has plenty buys planks and furnishes, and others do not', () => {
  const { s, by, c, home } = town(); c.driver = 'ai'; createItem(s, me(c.id), 'tool', 1);
  s.offers.t1 = { id: 't1', by: by('carpenter').id, side: 'sell', item: 'plank', qty: 9, unitPrice: 3, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 9000 }; createItem(s, { kind: 'offer', id: 't1' }, 'plank', 9);
  expect(routinePlan(s, c.id)[0]).not.toMatchObject({ offerId: 't1' }); c.coins = 200; expect(routinePlan(s, c.id)[0]).toMatchObject({ type: 'take_offer', offerId: 't1', qty: 8 });
  createItem(s, me(c.id), 'plank', 8); expect(routinePlan(s, c.id)[0]).toMatchObject({ type: 'build', furnishId: home.id }); home.comfort = 3; expect(routinePlan(s, c.id)[0]).not.toMatchObject({ type: 'build' });
});
