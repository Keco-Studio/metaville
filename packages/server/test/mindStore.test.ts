import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Budget, type Reservation } from '@metaville/minds';
import { expect, test } from 'vitest';
import { BillingStore, MemoryBook, Store, billingPath } from '../src/index';

const folder = (): string => mkdtempSync(join(tmpdir(), 'metaville-')), DAY = '2026-12-26', NOON = Date.parse(`${DAY}T12:00:00Z`);
const call = { at: NOON, tick: 1, characterId: 'c1', model: 'deepseek-flash' as const, kind: 'thought' as const, result: 'ok' as const, usage: { hit: 1, miss: 2, out: 3 }, cost: 0.1, ms: 9 };

test('spending survives a crash: the amount is saved before the call is made', () => {
  const path = join(folder(), 'billing.db');
  new Budget(new BillingStore(path), 1, () => NOON).reserve(0.3);
  // Never settled and never closed, as if the process had been killed.
  expect(new BillingStore(path).spent('town', DAY)).toBeCloseTo(0.3, 9);
});
test('two programs racing for the last cents cannot both have them', () => {
  const path = join(folder(), 'billing.db'), a = new BillingStore(path), b = new BillingStore(path);
  expect(a.tryReserve('town', DAY, 1, 0.6)).toBeTypeOf('object');
  expect(b.tryReserve('town', DAY, 1, 0.6)).toBe('day');
  expect(b.tryReserve('someone', DAY, 1, 0.6)).toBeTypeOf('object');
  expect(b.tryReserve('town', DAY, 1, 0.4)).toBeTypeOf('object');
  expect(a.spent('town', DAY)).toBeCloseTo(1, 9);
});
test('settling twice counts once, on the day and run it was reserved for', () => {
  const b = new BillingStore(join(folder(), 'billing.db')); b.startRun('run1', 1);
  const r = b.tryReserve('town', DAY, 10, 0.5, 'run1') as Reservation;
  r.settle(0.2); r.settle(0.1); r.settle(null);
  expect([b.spent('town', DAY), b.runSpent('run1')]).toEqual([0.2, 0.2]);
});
test('a run has its own limit, across midnight and restarts', () => {
  const path = join(folder(), 'billing.db'), b = new BillingStore(path); b.startRun('week', 1);
  expect(b.tryReserve('town', DAY, 10, 0.7, 'week')).toBeTypeOf('object');
  const again = new BillingStore(path); again.startRun('week', 1);
  expect(again.tryReserve('town', '2026-12-27', 10, 0.7, 'week')).toBe('run');
  expect(again.spent('town', '2026-12-27')).toBe(0);
  expect(again.tryReserve('town', '2026-12-27', 10, 0.3, 'week')).toBeTypeOf('object');
  expect(() => again.startRun('week', 2)).toThrow('week');
  expect(() => again.tryReserve('town', DAY, 10, 0.1, 'unknown')).toThrow('unknown');
});
test('tiny amounts round up, never away', () => {
  const b = new BillingStore(join(folder(), 'billing.db'));
  for (let i = 0; i < 10; i++) b.tryReserve('town', DAY, 1, 1e-10);
  expect(b.spent('town', DAY)).toBeCloseTo(1e-8, 12);
  for (const bad of [NaN, -1, Infinity]) expect(() => b.tryReserve('town', DAY, 1, bad)).toThrow();
});
test('deleting the data folder and starting a fresh world keeps what was spent today', () => {
  const home = folder(), data = folder(), path = billingPath({}, home);
  expect(path).toBe(join(home, '.metaville', 'billing.db'));
  expect(billingPath({ METAVILLE_BILLING_DB: '/x/y.db' }, home)).toBe('/x/y.db');
  new Store(join(data, 'world.db')); new BillingStore(path).tryReserve('town', DAY, 1, 0.5);
  rmSync(data, { recursive: true }); new Store(join(data, 'world.db'));
  expect(new BillingStore(path).spent('town', DAY)).toBeCloseTo(0.5, 9);
  expect(statSync(join(home, '.metaville')).mode & 0o077).toBe(0);
});
test('calls are kept, and can be marked unusable later', () => {
  const b = new BillingStore(join(folder(), 'billing.db')), r = b.tryReserve('town', DAY, 1, 0.1) as Reservation;
  b.logCall({ reservationId: r.id, ...call }); b.unusable(r.id);
  expect(b.calls(NOON - 1)).toEqual([{ reservationId: r.id, ...call, result: 'unusable' }]);
  expect(b.calls(NOON + 1)).toEqual([]);
});
test('events are found for the actor and the target, and thoughts are not', () => {
  const store = new Store(join(folder(), 'world.db')), book = new MemoryBook(store);
  store.logEvents([
    { tick: 1, type: 'gave', actorId: 'c1', targetId: 'c2', data: {} }, { tick: 2, type: 'talked', actorId: 'c3', targetId: 'c1', data: { text: 'c2' } },
    { tick: 3, type: 'talked', actorId: 'c3', targetId: 'c2', data: { text: 'c1' } }, { tick: 4, type: 'thought', actorId: 'c1', data: { text: 'hm' } },
    { tick: 5, type: 'item_eaten', actorId: 'c1', data: {} },
  ]);
  expect(book.eventsAbout('c1', 0, 10).map(e => e.tick)).toEqual([1, 2, 5]);
  expect(book.eventsAbout('c1', 1, 1).map(e => e.tick)).toEqual([5]);
});
test('the latest note about each person and the last days are remembered', () => {
  const book = new MemoryBook(new Store(join(folder(), 'world.db'))), note = (tick: number, about: string, text: string) => book.remember({ characterId: 'c1', tick, kind: 'note', about, text });
  note(1, 'c2', 'old'); note(2, 'c3', 'fair'); note(3, 'c2', 'new');
  for (let d = 1; d <= 5; d++) book.remember({ characterId: 'c1', tick: d, kind: 'day', about: null, text: `day ${d}` });
  book.remember({ characterId: 'c9', tick: 9, kind: 'day', about: null, text: 'other' });
  expect(book.notes('c1').map(m => m.text).sort()).toEqual(['fair', 'new']);
  expect(book.days('c1', 3).map(m => m.text)).toEqual(['day 3', 'day 4', 'day 5']);
});
