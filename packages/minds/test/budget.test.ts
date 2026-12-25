import { expect, test } from 'vitest';
import { Budget, paid, utcDay, worstCost, type Answer, type Ask, type Message, type Reservation } from '../src/index';
import { testStore } from './memoryStore';

const NOON = Date.parse('2026-12-26T12:00:00Z');
const say: Message[] = [{ role: 'user', content: 'json' }], about = { characterId: 'c1', tick: 5, kind: 'thought' as const };
const good: Answer = { ok: true, text: '{}', usage: { hit: 0, miss: 100, out: 10 } };
function setup(cap: number, ask: Ask, at = NOON) {
  const store = testStore(), clock = { now: at }, now = () => clock.now, budget = new Budget(store, cap, now), said: string[] = [];
  return { store, clock, budget, said, call: paid({ ask, budget, store, model: 'deepseek-flash', now, say: l => said.push(l) }) };
}

test('calls under way count against the cap, so many at once cannot overshoot it', async () => {
  const worst = worstCost(say, 500, 'deepseek-flash'); let sent = 0;
  const { call } = setup(worst * 3.5, async () => { sent++; await new Promise(r => setTimeout(r, 5)); return good; });
  const got = await Promise.all(Array.from({ length: 10 }, () => call(say, 500, about)));
  expect(sent).toBe(3);
  expect(got.filter(a => !a.ok && a.failure === 'budget')).toHaveLength(7);
});
test('money is set aside before the request goes out, whatever the call is for', async () => {
  for (const kind of ['thought', 'summary', 'review', 'decision', 'verification', 'selection'] as const) {
    const s = setup(1, async () => { expect(s.store.spent('town', '2026-12-26')).toBeCloseTo(worstCost(say, 500, 'deepseek-flash'), 12); return good; });
    await s.call(say, 500, { ...about, kind });
    expect(s.store.calls[0]).toMatchObject({ kind, result: 'ok', characterId: 'c1', tick: 5 });
  }
});
test('settling gives back what was not used, and an unknown cost keeps the worst case', async () => {
  const a = setup(1, async () => good); await a.call(say, 500, about);
  expect(a.store.spent('town', '2026-12-26')).toBeCloseTo((100 * 0.15 + 10 * 0.6) / 1e6, 12);
  const b = setup(1, async () => ({ ok: false, failure: 'timeout', usage: null })); await b.call(say, 500, about);
  expect(b.store.spent('town', '2026-12-26')).toBeCloseTo(worstCost(say, 500, 'deepseek-flash'), 12);
});
test('a call across the start of peak hours is counted at the higher price', async () => {
  const s = setup(1, async () => { s.clock.now += 2000; return good; }, Date.parse('2026-12-28T00:59:59Z'));
  await s.call(say, 500, about);
  expect(s.store.calls[0]!.cost).toBeCloseTo(2 * (100 * 0.15 + 10 * 0.6) / 1e6, 12);
});
test('a call that costs more than its limit stops all others, and says so once', async () => {
  let sent = 0; const s = setup(1, async () => { sent++; return { ok: true, text: '{}', usage: { hit: 0, miss: 1e5, out: 10 } }; });
  await s.call(say, 500, about); await s.call(say, 500, about);
  expect(sent).toBe(1); expect(s.said).toHaveLength(1);
  expect(s.store.calls[0]!.cost).toBeGreaterThan(0.01);
});
test('thinking slows at 80% and stops at 100%', () => {
  const store = testStore(), b = new Budget(store, 1, () => NOON);
  expect(b.pace()).toBe('full'); b.reserve(0.79); expect(b.pace()).toBe('full');
  b.reserve(0.01); expect(b.pace()).toBe('half'); b.reserve(0.2); expect(b.pace()).toBe('stop');
});
test('a new UTC day starts from zero, and a call that spans midnight is counted on the day it was reserved', () => {
  const store = testStore(); let now = Date.parse('2026-12-26T23:59:59Z');
  const b = new Budget(store, 1, () => now), r = b.reserve(1) as Reservation;
  now += 2000; expect(b.pace()).toBe('full');
  r.settle(0.4);
  expect([store.spent('town', '2026-12-26'), store.spent('town', utcDay(now))]).toEqual([0.4, 0]);
});
test.each([0, -1, NaN, Infinity])('a cap of %s is refused', cap => { expect(() => new Budget(testStore(), cap, () => 0)).toThrow('daily cap'); });
