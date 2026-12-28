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
// Two people sold one stone to each other five times running, and none of what was tried in a copy could show it.
test('goods that only go to and fro between two people are noticed, and honest dealing is not', async () => {
  const look = async (list: [at: number, type: string, by: string, to: string | null, data: object][]) => { const { history } = open(), s = createWorld(1, 11, 'wild'), a = new Auditor({ history, probe: async () => ({ tried: 3, skipped: [], findings: [] }) });
    const [x, y] = Object.keys(s.characters) as [string, string], who = (k: string | null) => (k === 'x' ? x : k === 'y' ? y : null);
    s.tick = 17_999; for (const [at, type, by, to, data] of list) a.onTick(s, [{ id: at, tick: at, type, actorId: who(by), targetId: who(to), data } as never]); s.tick = 18_000; a.onTick(s, []); await settle(); s.tick = 90_000; a.onTick(s, []); await settle(); return history.audits(2).flatMap(x => x.findings); };
  const sale = (at: number, by: string, unitPrice = 3, item = 'stone'): [number, string, string, string, object] => [at, 'item_sold', by, by === 'x' ? 'y' : 'x', { item, qty: 1, unitPrice, total: unitPrice }], loop = [sale(100, 'x'), sale(300, 'y'), sale(500, 'x'), sale(700, 'y')];
  const found = await look(loop); expect(found).toEqual([expect.objectContaining({ id: 'to_and_fro', principle: 'causality' })]); expect(found[0]!.evidence).toMatch(/stone.*4 times/);
  expect(await look(loop.slice(0, 3))).toEqual([]); expect(await look([sale(100, 'x'), sale(300, 'x'), sale(500, 'x'), sale(700, 'x')])).toEqual([]);
  // Something was made in between, the price had changed, or much time had gone by.
  expect(await look([...loop.slice(0, 2), [400, 'item_crafted', 'x', null, { item: 'tool', qty: 1, recipe: 'tool_by_hand' }], ...loop.slice(2)])).toEqual([]); expect(await look([sale(100, 'x'), sale(300, 'y'), sale(500, 'x', 5), sale(700, 'y', 5)])).toEqual([]);
  expect(await look([sale(100, 'x'), sale(300, 'y'), sale(9000, 'x'), sale(9200, 'y')])).toEqual([]);
});
test('a loop that goes on over the morning is noticed, once, and a meal in between is no use of a stone', async () => {
  const { history } = open(), s = createWorld(1, 11), a = new Auditor({ history, probe: async () => ({ tried: 3, skipped: [], findings: [] }) }), [x, y] = Object.keys(s.characters) as [string, string];
  const tell = (tick: number, type: string, actorId: string, targetId: string | null, data: object): void => { s.tick = tick; a.onTick(s, [{ id: tick, tick, type, actorId, targetId, data } as never]); }, sale = (tick: number, by: string): void => tell(tick, 'item_sold', by, by === x ? y : x, { item: 'stone', qty: 1, unitPrice: 3 });
  sale(17_900, x); sale(17_950, y); tell(17_960, 'item_eaten', x, null, { item: 'bread' }); s.tick = 18_000; a.onTick(s, []); await settle(); sale(18_010, x); sale(18_030, y); sale(18_050, x); s.tick = 90_000; a.onTick(s, []); await settle(); s.tick = 162_000; a.onTick(s, []); await settle();
  const found = history.audits(3).map(h => h.findings.length); expect(found).toEqual([0, 1, 0]); expect(history.audits(3)[1]!.findings[0]).toMatchObject({ live: true, evidence: expect.stringContaining('5 times') });
  // One uninterrupted run is told once, also if a morning lies in the middle of it.
  for (const [i, t] of [161_000, 161_200, 161_400, 161_600].entries()) sale(t + 72_000, i % 2 ? y : x); s.tick = 234_000; a.onTick(s, []); await settle(); sale(234_100, x); s.tick = 306_000; a.onTick(s, []); await settle(); expect(history.audits(2).map(h => h.findings.length)).toEqual([1, 0]);
});
test('only what was really used up breaks a run: a stew of meat uses no fish, and work without new materials uses none', async () => {
  const look = async (type: string, data: object, item = 'fish'): Promise<number> => { const { history } = open(), s = createWorld(1, 11), a = new Auditor({ history, probe: async () => ({ tried: 3, skipped: [], findings: [] }) }), [x, y] = Object.keys(s.characters) as [string, string];
    for (const [i, by] of [x, y, null, x, y].entries()) { s.tick = 17_000 + i * 100; a.onTick(s, [(by ? { tick: s.tick, type: 'item_sold', actorId: by, targetId: by === x ? y : x, data: { item, qty: 1, unitPrice: 3 } } : { tick: s.tick, type, actorId: x, data }) as never]); } s.tick = 18_000; a.onTick(s, []); await settle(); return history.audits(1)[0]!.findings.length; };
  expect(await look('item_crafted', { item: 'meal', qty: 2, recipe: 'stew' })).toBe(1); expect(await look('item_crafted', { item: 'meal', qty: 1, recipe: 'meal' })).toBe(0);
  expect(await look('site_worked', { kind: 'mill', step: 2, brought: 0, stepped: 1, goods: '' }, 'stone')).toBe(1); expect(await look('site_worked', { kind: 'mill', step: 2, brought: 3, stepped: 1, goods: 'plank' }, 'stone')).toBe(1); expect(await look('site_worked', { kind: 'mill', step: 2, brought: 3, stepped: 1, goods: 'plank stone' }, 'stone')).toBe(0);
});
