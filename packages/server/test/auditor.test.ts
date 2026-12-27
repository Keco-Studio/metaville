import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createWorld, hashState, type Probe } from '@metaville/sim';
import type { WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { Auditor, History, Store, runProbe } from '../src/index';

const open = () => { const path = join(mkdtempSync(join(tmpdir(), 'metaville-')), 'world.db'), store = new Store(path); return { path, store, history: new History(store) }; };
const settle = () => new Promise(r => setTimeout(r, 0));
test('silly things are tried in a thread of their own, and the town is left alone', async () => {
  const s = createWorld(1, 11), was = hashState(s), p = (await runProbe(s)) as Probe; expect(p.tried).toBeGreaterThan(20); expect(p.findings).toEqual([]); expect(hashState(s)).toBe(was);
  s.rules.values['property.enforced'] = false; expect(((await runProbe(s)) as Probe).findings).toContainEqual(expect.objectContaining({ id: 'reap_what_others_sowed', principle: 'ownership' }));
  // A world too broken to try anything on is itself something to report.
  expect(((await runProbe({} as never)) as Probe).findings[0]!.evidence).toContain('stopped working');
}, 60_000);
test('once each town morning, and what it shows is kept for the owner', async () => {
  const { path, store, history } = open(), asked: number[] = [], s = createWorld(1, 11), finding = { id: 'x', principle: 'labor' as const, question: 'Q?', evidence: 'E' };
  const a = new Auditor({ history, probe: async (t: WorldState): Promise<Probe> => { asked.push(t.tick); return { tried: 3, skipped: ['y'], findings: [finding] }; } });
  for (s.tick = 0; s.tick < 72_000 * 2; s.tick += 100) { a.onTick(s); await Promise.resolve(); } await settle();
  expect(asked).toEqual([18_000, 90_000]); store.close(); expect(new History(new Store(path)).audits(10)).toEqual([18_000, 90_000].map(tick => ({ tick, tried: 3, skipped: 1, missed: ['y'], findings: [finding] })));
});
test('what was tried on a world that is gone is not written down for the new one', async () => {
  const { history } = open(), s = createWorld(1, 11); let done = (_: Probe): void => {}; const a = new Auditor({ history, probe: () => new Promise<Probe>(r => { done = r; }) });
  s.tick = 18_000; a.onTick(s); a.reset(); done({ tried: 1, skipped: [], findings: [] }); await settle(); expect(history.audits(10)).toEqual([]);
});
test('checks that broke down are written down as that, and checks that were called off are not', async () => {
  const { history } = open(), s = createWorld(1, 11), answers = ['failed', null] as const; let n = 0; const a = new Auditor({ history, probe: async () => answers[n++]! });
  for (const day of [0, 1]) { s.tick = 18_000 + day * 72_000; a.onTick(s); await settle(); }
  expect(history.audits(10)).toEqual([{ tick: 18_000, tried: 0, skipped: 0, findings: [], failed: true }]);
});
