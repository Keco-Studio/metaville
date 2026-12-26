import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createWorld } from '@metaville/sim';
import { expect, test } from 'vitest';
import { fakeDeepSeek } from '../../minds/test/fake';
import { worldCheck } from '../scripts/worldCheck';
import { Store } from '../src/index';

test('a law goes the whole way on the copy, and the saved town is not touched', async () => {
  const fake = await fakeDeepSeek(), dir = mkdtempSync(join(tmpdir(), 'metaville-')), world = join(dir, 'world.db'), said: string[] = [], store = new Store(world); store.saveSnapshot(createWorld(1, 10)); store.close();
  const before = readFileSync(world), left = (): number => readdirSync(tmpdir()).filter(f => f.startsWith('metaville-check-')).length, was = left();
  fake.reply({ text: JSON.stringify({ do: 'law', title: 'Quicker growth', reason: 'Food is short.', prediction: 'More food.', changes: [{ in: 'values', key: 'nature.growth', to: 1.2 }] }) }); fake.reply({ text: JSON.stringify({ do: 'nothing', reason: 'All is well.' }) });
  const o = { key: 'k', url: fake.url, billing: join(dir, 'billing.db'), say: (l: string) => { said.push(l); } };
  const r = await worldCheck(world, { ...o, reviews: 2 });
  expect(r).toMatchObject({ asked: 2, complete: true, usable: 2, announced: 1, repeated: 0 }); expect(r.laws).toEqual([{ title: 'Quicker growth', outcome: 'enacted', measured: expect.any(Boolean) }]); expect(r.spent).toBeGreaterThan(0);
  expect(said.join('\n')).toContain('Trial: passed'); expect(readFileSync(world).equals(before)).toBe(true); expect(left()).toBe(was);
  // Too little money for even one answer.
  expect(await worldCheck(world, { ...o, limit: 0.0001 })).toMatchObject({ asked: 0, complete: false, spent: 0 }); await fake.close();
}, 120_000);
