import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { RuleChange } from '@metaville/shared';
import { createWorld, hashState } from '@metaville/sim';
import { afterEach, expect, test } from 'vitest';
import { runTrial, startServer, stopTrials } from '../src/index';

afterEach(() => stopTrials());
const tax: RuleChange[] = [{ in: 'values', key: 'tax.sale_percent', to: 9 }];

test('a trial leaves the real world untouched, and says how both towns fared', async () => {
  const s = createWorld(1, 10), was = hashState(s), r = await runTrial(s, tax, { days: 1 });
  expect(r).toMatchObject({ ok: true, without: [{ people: 10 }], with: [{ people: 10 }] }); expect(hashState(s)).toBe(was);
}, 90_000);
test('the world keeps its pace during a trial', async () => {
  const server = await startServer({ port: 0, dbPath: join(mkdtempSync(join(tmpdir(), 'metaville-')), 'world.db'), seed: 1, residents: 25 });
  const trial = runTrial(createWorld(1, 25), tax), t = server.tick(); await new Promise(r => setTimeout(r, 5000));
  const ticks = server.tick() - t; expect((await trial).ok).toBe(true); await server.close(); expect(ticks).toBeGreaterThanOrEqual(23);
}, 90_000);
test('a trial that takes too long is stopped and refused', async () => {
  const from = Date.now(), r = await runTrial(createWorld(1, 25), tax, { timeoutMs: 50 });
  expect(r).toMatchObject({ ok: false, reason: expect.stringContaining('too long') }); expect(Date.now() - from).toBeLessThan(3000);
}, 90_000);
test('two trials at once run one after the other, and a broken state is an answer, not a crash', async () => {
  const done: string[] = [], a = runTrial(createWorld(1, 10), tax, { days: 1 }).then(r => { done.push('a'); return r; }), b = runTrial({} as never, tax, { days: 1 }).then(r => { done.push('b'); return r; });
  expect((await a).ok).toBe(true); expect((await b).ok).toBe(false); expect(done).toEqual(['a', 'b']);
}, 90_000);
test('stopping ends the trial under way and those waiting', async () => {
  const all = [1, 2].map(() => runTrial(createWorld(1, 25), tax)); setTimeout(stopTrials, 100);
  for (const r of await Promise.all(all)) expect(r).toMatchObject({ ok: false, reason: expect.stringContaining('stopped') });
}, 90_000);
