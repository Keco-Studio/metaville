import type { WorldEvent } from '@metaville/shared';
import { expect, test } from 'vitest';
import { actedMyself, plainSummary, recall, retell, tellAll } from '../src/index';
import { createWorld } from '@metaville/sim';
import { observe } from '../src/observe';
import { marketWorld } from '../../sim/test/helpers';
import { testStore } from './memoryStore';

const s = marketWorld(); s.characters.c1!.name = 'Isolde'; s.characters.c2!.name = 'Fenn'; s.tick = 100_000;
const e = (type: string, data: WorldEvent['data'] = {}, actorId = 'c1', targetId: string | undefined = 'c2'): WorldEvent => ({ tick: 99_000, type, actorId, ...(targetId ? { targetId } : {}), data });

test('events are told from the right side', () => {
  const sale = e('item_sold', { item: 'ore', qty: 2, total: 12, unitPrice: 6 });
  expect(retell(s, sale, 'c1')).toBe('You sold 2 ore to Fenn for 12 coins.');
  expect(retell(s, sale, 'c2')).toBe('You bought 2 ore from Isolde for 12 coins.');
  expect(retell(s, sale, 'c3')).toBeNull();
  expect(retell(s, e('hired', { wage: 5 }), 'c2')).toBe('Isolde hired you for 5 coins.');
  expect(retell(s, e('hired', { wage: 5 }), 'c1')).toBe('You hired Fenn for 5 coins.');
  expect(retell(s, e('worked', { wage: 5 }), 'c1')).toBe('You finished the work for Fenn and were paid 5 coins.');
  expect(retell(s, e('talked', { text: 'He said "no"\nand left' }), 'c2')).toBe(`Isolde said to you: "He said 'no' and left"`);
  expect(retell(s, e('talked', { text: 'Hi' }), 'c1')).toBe('You said to Fenn: "Hi"');
  expect(retell(s, e('gave', { item: 'bread', qty: 1 }, 'c1', 'c77'), 'c1')).toBe('You gave 1 bread to someone who left.');
  expect(retell(s, e('hour_start', {}, 'c1'), 'c1')).toBeNull();
});
test('repeated work is one line, so it does not push out a promise', () => {
  const store = testStore(); store.events.push(e('talked', { text: 'I will pay you tomorrow' }, 'c2', 'c1'));
  for (let i = 0; i < 40; i++) store.events.push(e('item_gathered', { item: 'ore', qty: 1 }, 'c1', 'n5'));
  store.events.push(e('item_eaten', { item: 'bread', qty: 1 }, 'c1', undefined));
  expect(recall(store, s, 'c1').recent).toEqual(['Fenn said to you: "I will pay you tomorrow"', 'You gathered 1 ore. (40 times)', 'You ate bread.']);
});
test('only the last 12 things, the last 3 days and what is still fresh', () => {
  const store = testStore();
  store.events.push({ ...e('talked', { text: 'ages ago' }), tick: 100 });
  for (let i = 0; i < 20; i++) store.events.push(e('talked', { text: `n${i}` }));
  for (let tick = 1; tick <= 5; tick++) store.remember({ characterId: 'c1', tick, kind: 'day', about: null, text: `d${tick}` });
  store.remember({ characterId: 'c1', tick: 1, kind: 'note', about: 'c2', text: 'fair' });
  const r = recall(store, s, 'c1');
  expect(r.recent).toHaveLength(12); expect(r.recent.at(-1)).toContain('n19');
  expect(r.days.map(m => m.text)).toEqual(['d3', 'd4', 'd5']); expect(r.notes).toHaveLength(1);
});
test('without the AI, a day is still remembered', () => {
  const lines = tellAll(s, Array.from({ length: 60 }, (_, i) => e('talked', { text: `line ${i}` })), 'c1'), text = plainSummary(7, lines);
  expect(text).toContain('7'); expect(text.length).toBeLessThanOrEqual(400); expect(text).toContain('line 59');
  expect(plainSummary(2, [])).toContain('2');
});

test('an hour of gathering is one line, and a promise and a gift are not lost among it', () => {
  const at = (n: number, x: WorldEvent): WorldEvent => ({ ...x, tick: 1000 + n }), many = Array.from({ length: 60 }, (_, n) => at(n + 5, { ...e('item_gathered', { item: 'berries', qty: 2 }), targetId: undefined as never }));
  const long = Array.from({ length: 8 }, (_, n) => at(n + 80, e('talked', { text: `${'abcdefgh'[n]} is what I say, and then I go on about the weather and the price of fish for as long as anyone will listen to me, which is not all that long.` })));
  const text = actedMyself(s, 'c1', 1000, 2000, [at(1, e('talked', { text: 'I will bring you bread at noon.' })), at(2, e('gave', { item: 'plank', qty: 3 })), at(3, e('item_sold', { item: 'ore', qty: 2, total: 12, unitPrice: 6 })), ...many, ...long]);
  expect(text.length).toBeLessThanOrEqual(600); for (const x of ['I will bring you bread at noon.', 'You gave 3 plank to Fenn.', 'You sold 2 ore to Fenn', 'You gathered 2 berries. (60 times)']) expect(text).toContain(x); expect(text.match(/gathered/g)).toHaveLength(1);
  // It is their own life, whoever was at the wheel.
  expect(text).not.toMatch(/player|owner|human|person|\bAI\b|control/i); expect(actedMyself(s, 'c1', 1000, 2000, [])).toBe('');
});
test('what was paid or given for nothing back is remembered for a day by both, however much has happened since', () => {
  const s = createWorld(1, 11), [a, b] = Object.values(s.characters) as [typeof s.characters[string], typeof s.characters[string]], store = testStore(); s.tick = 60_000;
  const paid = { tick: 51_000, type: 'traded', actorId: a.id, targetId: b.id, data: { got: 'nothing', gave: '28 coins' } }, busy = Array.from({ length: 30 }, (_, i) => ({ tick: 52_000 + i, type: i % 2 ? 'item_gathered' : 'item_crafted', actorId: a.id, data: { item: 'ore', qty: 1 } }));
  const swap = { ...paid, data: { got: '2 fish', gave: '4 coins' } }; store.events.push(paid, swap, ...busy, ...busy.map(e => ({ ...e, actorId: b.id })));
  expect(recall(store, s, a.id).paid).toEqual([`At 17:00 you gave ${b.name} 28 coins.`]); expect(recall(store, s, b.id).paid).toEqual([`At 17:00 ${a.name} gave you 28 coins.`]);
  expect(observe(s, b.id, recall(store, s, b.id))).toContain('Already paid or given, with nothing owed back for it');
  s.tick += 72_000; expect(recall(store, s, a.id).paid).toBeUndefined();
});
