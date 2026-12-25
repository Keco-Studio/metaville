import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createWorld } from '@metaville/sim';
import type { CallRecord, Reservation } from '@metaville/minds';
import { expect, test } from 'vitest';
import { report, reportText } from '../scripts/report';
import { BillingStore, Store } from '../src/index';

test('the report counts what happened, and works while the town has its files open', () => {
  const dir = mkdtempSync(join(tmpdir(), 'metaville-')), world = join(dir, 'world.db'), money = join(dir, 'billing.db'), now = Date.parse('2026-12-26T12:00:00Z');
  const store = new Store(world), billing = new BillingStore(money), s = createWorld(1, 10), [a, b] = Object.keys(s.characters) as [string, string], from = s.tick;
  store.saveSnapshot(s);
  const call = (characterId: string, at: number, result: CallRecord['result'], cost = 0.001, kind: CallRecord['kind'] = 'thought'): void => {
    const r = billing.tryReserve('town', '2026-12-26', 10, cost) as Reservation; r.settle(cost);
    billing.logCall({ reservationId: r.id, at: now - at, tick: from, characterId, model: 'deepseek-flash', kind, result, usage: result === 'down' ? null : { hit: 600, miss: 400, out: 100 }, cost, ms: 500 });
  };
  call(a, 60_000, 'unusable'); call(a, 59_400, 'ok');           // one thought, mended by the retry
  call(a, 30_000, 'ok'); call(b, 30_000, 'cut'); call(b, 29_400, 'unusable'); call(b, 5000, 'down');
  call(b, 4000, 'ok', 0.002, 'summary'); call(a, 9 * 3_600_000, 'ok', 5);
  store.logInputs(from + 100, [{ kind: 'set_driver', characterId: a, driver: 'ai' }, { kind: 'plan', characterId: a, actions: [{ type: 'eat', item: 'bread' }, { type: 'talk', targetId: b, text: 'hi' }, { type: 'talk', targetId: b, text: 'ho' }, { type: 'sleep' }] }]);
  store.logEvents([
    { tick: from + 50, type: 'item_sold', actorId: a, targetId: b, data: { item: 'bread', qty: 2, total: 9, unitPrice: 4.5 } },
    { tick: from + 60, type: 'character_collapsed', actorId: b, data: {} },
  ]);
  store.setLastTick(from + 1000);

  const r = report(world, money, 1, now);
  expect(r).toMatchObject({ calls: 7, thoughts: 4, usable: 2 / 3, unusableAnswers: 3, failures: { down: 1 }, actions: { eat: 1, talk: 2, sleep: 1 }, sales: 1, collapsed: [s.characters[b]!.name] });
  expect(r.spent).toBeCloseTo(0.008, 9); expect(r.perThought).toBeCloseTo(0.0015, 9); expect(r.cached).toBeCloseTo(0.6, 9);
  // One of ten was off habit for 900 of 1000 ticks.
  expect(r.habit).toBeCloseTo(0.91, 9);
  expect(reportText(r)).toContain('67%'); expect(reportText(r)).toContain('talk 50%');
  store.close(); billing.close();
});
test('a world without any AI gives a report of nothing, not an error', () => {
  const dir = mkdtempSync(join(tmpdir(), 'metaville-')), world = join(dir, 'world.db'); new Store(world).saveSnapshot(createWorld(1, 10));
  const r = report(world, join(dir, 'none.db'), 24, Date.now());
  expect(r).toMatchObject({ calls: 0, spent: 0, habit: 1 }); expect(reportText(r)).not.toContain('NaN');
});
