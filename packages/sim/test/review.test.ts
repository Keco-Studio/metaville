import { type WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { EXPERIMENTS, applyTick, causeFor, createWorld, probe, reasonToBuild, shelterOf } from '../src/index';
import { plan } from './helpers';

// What a second pair of eyes found on 27 December 2026.
const wild = (): WorldState => createWorld(1, 11, 'wild');
test('the silly things are still tried when everybody has learned to build', () => {
  const s = wild(); for (const c of Object.values(s.characters)) c.skills.building = 20; const p = probe(s); expect(p.skipped).toEqual([]); expect(p.tried).toBe(EXPERIMENTS.length); expect(p.findings).toEqual([]);
});
test('grain that comes back from the market is not taken for a harvest', () => {
  const s = wild(), a = Object.values(s.characters).find(c => c.job !== 'carpenter')!; a.items = []; s.offers.o900 = { id: 'o900', by: a.id, side: 'sell', item: 'grain', qty: 5, unitPrice: 3, items: [{ item: 'grain', qty: 5, bornDay: 1, wear: 0 }], coins: 0, postedTick: s.tick, expiresTick: s.tick + 72000 };
  s.ledger.items.grain = (s.ledger.items.grain ?? 0) + 5; for (const expires of [1000, 30000, 69100]) { s.offers.o900.expiresTick = s.tick + expires; expect(probe(s, EXPERIMENTS.filter(e => e.id === 'harvest_grass')).findings).toEqual([]); }
});
test('a builder is paid in whole coins or does not work', () => {
  const s = wild(), all = Object.values(s.characters), builder = all.find(c => c.job === 'carpenter')!, owner = all[0]!; for (const c of all) c.driver = 'human'; s.rules.values['work.public_wage'] = 4.5;
  s.buildings.b900 = { id: 'b900', kind: 'house', pos: { x: 48, y: 47 }, ownerId: owner.id, condition: 100, site: { step: 0, has: { ...s.rules.buildings.house!.cost }, builder: builder.id } }; const had = [builder.coins, owner.coins];
  applyTick(s, [plan(builder.id, { type: 'build', siteId: 'b900' })]); for (let i = 0; i < 900; i++) applyTick(s, []); expect(s.buildings.b900.site!.step).toBe(1); expect([builder.coins, owner.coins]).toEqual([had[0]! + 4, had[1]! - 4]);
});
test('ground marked out for an inn is no home and no roof, and a bed at the inn is not a home of their own', () => {
  const s = wild(), inn = s.buildings.b900 = { id: 'b900', kind: 'inn', pos: { x: 48, y: 47 }, ownerId: null, condition: 100, site: { step: 0, has: {} } } as WorldState['buildings'][string];
  const come = (id: string, name: string) => { applyTick(s, [{ kind: 'arrive', characterId: id, name, look: { hair: '#333333', shirt: '#aa3333' }, personality: 'Calm', goals: ['Live'], job: 'fisher', grant: { kit: true, coinLimit: 20 } }]); return s.characters[id]!; };
  const j = come('j1', 'Nell'); expect(j.homeId).toBeNull(); s.weather = { kind: 'rain', untilTick: s.tick + 9000 }; expect(shelterOf(s, j)).toBeUndefined(); expect(causeFor(s, j, 'house')).toBe('they have no home of their own'); expect(reasonToBuild(s, j)).toMatchObject({ kind: 'house' });
  delete inn.site; const k = come('j2', 'Orla'); expect(k.homeId).toBe('b900'); expect(causeFor(s, k, 'house')).toBe('they have no home of their own');
  // A hut of their own ends that, and calls for no second one. A house later takes its place, and the hut goes.
  j.driver = 'human'; j.job = 'carpenter'; s.weather = { kind: 'clear', untilTick: s.tick }; s.buildings.b902 = { id: 'b902', kind: 'hut', pos: { x: 40, y: 60 }, ownerId: j.id, condition: 100, site: { step: 4, has: { ...s.rules.buildings.hut!.cost } } };
  const finish = (id: string) => { j.needs = { fed: 100, energy: 100, health: 100 }; applyTick(s, [plan(j.id, { type: 'build', siteId: id })]); for (let i = 0; i < 1500; i++) applyTick(s, []); }; finish('b902'); expect(j.homeId).toBe('b902'); expect(causeFor(s, j, 'hut')).toBeNull(); expect(causeFor(s, j, 'house')).toBeNull();
  s.buildings.b903 = { id: 'b903', kind: 'house', pos: { x: 40, y: 65 }, ownerId: j.id, condition: 100, site: { step: 4, has: { ...s.rules.buildings.house!.cost } } }; finish('b903'); expect(j.homeId).toBe('b903'); expect(s.buildings.b902).toBeUndefined(); expect(s.buildings.b900).toBeDefined();
  // Once their house stands it is their home, and nobody pulls the inn down.
  k.driver = 'human'; k.skills.building = 9; s.buildings.b901 = { id: 'b901', kind: 'house', pos: { x: 40, y: 54 }, ownerId: k.id, condition: 100, site: { step: 4, has: { ...s.rules.buildings.house!.cost } } };
  applyTick(s, [plan(k.id, { type: 'build', siteId: 'b901' })]); for (let i = 0; i < 1500; i++) applyTick(s, []); expect(k.homeId).toBe('b901'); expect(s.buildings.b900).toBeDefined();
});
