import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Law } from '@metaville/shared';
import type { PastLaw } from '@metaville/minds';
import { createWorld, defaultRules, measure } from '@metaville/sim';
import { expect, test } from 'vitest';
import { History, Store } from '../src/index';

const past = (id: string, tick: number, more: Partial<PastLaw> = {}): PastLaw => ({ law: { id, title: id } as Law, outcome: 'enacted', tick, undo: [], before: null, after: { day1: null, day3: null }, ...more });
test('stats and laws survive a restart, and go with a rewind', () => {
  const dir = mkdtempSync(join(tmpdir(), 'metaville-')), path = join(dir, 'world.db'), store = new Store(path), h = new History(store), s = createWorld(1, 10);
  s.tick = 21_000; store.saveSnapshot(s); store.logInputs(30_000, [{ kind: 'set_rules', rules: defaultRules() }]);
  const m = (tick: number) => ({ ...measure(s), tick });
  for (const t of [18_000, 21_000, 21_000, 24_000]) h.addStats(m(t));
  h.record(past('l1', 20_000)); h.record(past('l2', 20_500)); h.record(past('l1', 20_000, { after: { day1: m(92_000), day3: null } })); h.record(past('l3', 25_000)); h.record(past('l2', 26_000, { outcome: 'repealed' }));
  h.addIdea(20_000, 'Boats'); h.addIdea(26_000, 'Trains'); store.close();

  const again = new Store(path), b = new History(again);
  expect(b.stats(18_000, 24_000).map(x => x.tick)).toEqual([18_000, 21_000, 24_000]); expect(b.stats(18_001, 21_000)).toHaveLength(1);
  expect(b.laws(10).map(p => [p.law.id, p.outcome])).toEqual([['l1', 'enacted'], ['l3', 'enacted'], ['l2', 'repealed']]); expect(b.laws(1)[0]!.law.id).toBe('l2');
  expect(b.laws(10)[0]!.after.day1!.tick).toBe(92_000); expect(b.ideas()).toEqual([{ tick: 20_000, text: 'Boats' }, { tick: 26_000, text: 'Trains' }]);

  expect(again.recover(join(dir, 'copy.db'))).toBe(21_000);
  expect(b.stats(0, 1e9).map(x => x.tick)).toEqual([18_000, 21_000]); expect(b.ideas()).toHaveLength(1);
  expect(b.laws(10)).toEqual([past('l1', 20_000), past('l2', 20_500)]);
});
