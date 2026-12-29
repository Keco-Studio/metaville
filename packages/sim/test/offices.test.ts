import { TICKS_PER_DAY as DAY, type RuleChange, type WorldEvent, type WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyChanges, applyTick, audit, cloneState, createItem, createWorld, hashState, lawful, optionsFor, routinePlan, undoOf } from '../src/index';
import { C, plan } from './helpers';
import { smaller } from './sizes-of-old';

const office = (more: object = {}): RuleChange => ({ in: 'offices', key: 'planner', to: { name: 'Planner', chosenBy: 'vote', seats: 1, days: 7, powers: ['build'], about: 'Decides what is built for everyone.', ...more } });
function town(more: object = {}, start: 'wild' | 'settled' = 'wild') {
  const s = smaller(createWorld(1, 11, start)), all = Object.values(s.characters), events: WorldEvent[] = [], r = lawful(s, [office(more)]); if (!r.ok) throw new Error(r.reason);
  for (const c of all) c.driver = 'human';
  s.rules = r.rules; const go = (n: number) => { for (let i = 0; i < n; i++) { for (const c of all) c.needs = { fed: 100, energy: 100, health: 100 }; events.push(...applyTick(s, [])); } }; go(3000);
  const vote = (by: number, whom: number, text = 'They know the land.') => { applyTick(s, [plan(all[by]!.id, { type: 'petition', officeId: 'planner', choiceId: all[whom]!.id, text })]).forEach(e => events.push(e)); go(60); };
  return { s, all, events, go, vote, now: () => s.offices!.planner!, of: (t: string) => events.filter(e => e.type === t) };
}
const called = (s: WorldState, kind: string) => Object.values(s.buildings).filter(b => b.kind === kind);

test('nobody decides for a town until the rules say that somebody does', () => {
  const s = smaller(createWorld(1, 11, 'wild')); for (let i = 0; i < 6000; i++) applyTick(s, []); expect(s.offices).toBeUndefined(); expect(s.rules.offices).toBeUndefined();
});
test('an office is a rule like any other: it is checked, and can be taken back without a trace', () => {
  const s = createWorld(1, 11), before = hashState(s); expect(lawful(s, [office()]).ok).toBe(true);
  for (const bad of [{ chosenBy: 'magic' }, { seats: 0 }, { seats: 9 }, { days: 0 }, { powers: ['everything'] }]) expect(lawful(s, [office(bad)]).ok).toBe(false);
  const r = applyChanges(s.rules, [office()]); if (!r.ok) throw new Error(); const back = applyChanges(r.rules, undoOf(s.rules, [office()])); expect(back).toEqual({ ok: true, rules: s.rules }); expect(hashState(s)).toBe(before);
});
test('people have a day to say whom they want and why, and the one with the most votes holds the office', () => {
  const t = town(); expect(t.now()).toMatchObject({ holders: [], votes: {} }); expect(t.of('office_open')).toHaveLength(1);
  t.vote(0, 3); t.vote(1, 3); t.vote(2, 4); t.vote(2, 5); expect(Object.values(t.now().votes)).toEqual([t.all[3]!.id, t.all[3]!.id, t.all[5]!.id]);
  expect(t.of('petitioned')[0]).toMatchObject({ actorId: t.all[0]!.id, data: { stance: 'for', title: `${t.all[3]!.name} as Planner`, text: 'They know the land.' } });
  t.go(DAY); expect(t.now()).toMatchObject({ holders: [t.all[3]!.id], votes: {} }); expect(t.of('elected')).toMatchObject([{ actorId: t.all[3]!.id, data: { office: 'Planner', votes: 2 } }]);
});
test('nobody votes for themselves, for a stranger, or for an office that is not there', () => {
  const t = town(); t.vote(0, 0); expect(t.now().votes).toEqual({}); expect(t.all[0]!.lastError).toBe('invalid');
  applyTick(t.s, [plan(t.all[1]!.id, { type: 'petition', officeId: 'king', choiceId: t.all[2]!.id, text: 'x' })]); t.go(5); expect(t.all[1]!.lastError).toBe('bad_target');
});
test('without a single vote the office stays empty and they are asked again', () => { const t = town(); t.go(DAY * 1.2); expect(t.now().holders).toEqual([]); expect(t.of('nobody_chosen')).toHaveLength(1); expect(t.now().until).toBeGreaterThan(t.s.tick); });
test('a council has several seats, and an office may be drawn by lot', () => {
  const t = town({ seats: 3 }); t.vote(0, 3); t.vote(1, 4); t.vote(2, 5); t.vote(3, 5); t.go(DAY); expect(new Set(t.now().holders)).toEqual(new Set([3, 4, 5].map(i => t.all[i]!.id)));
  const l = town({ seats: 2, chosenBy: 'lot' }); l.go(2000); expect(new Set(l.now().holders).size).toBe(2); l.vote(0, 1); expect(l.now().votes).toEqual({});
});
test('more than half of the town can put somebody else in their place, and a term comes to an end', () => {
  const t = town({ days: 2 }); t.vote(0, 3); t.go(DAY); for (let i = 0; i < 5; i++) t.vote(i, 6); t.go(3000); expect(t.now().holders).toEqual([t.all[3]!.id]);
  t.vote(5, 6); t.go(3000); expect(t.now().holders).toEqual([t.all[6]!.id]); expect(t.of('elected')).toHaveLength(2); t.vote(0, 1); t.go(DAY * 2.1); expect(t.now().holders).toEqual([t.all[1]!.id]);
});
test('who holds it may have something built that belongs to everyone, and nobody else may', () => {
  const t = town(), [a, b] = [t.all[3]!, t.all[4]!]; t.vote(0, 3); t.go(DAY); for (const c of t.all) c.troubles = { cold_meal: 5 };
  const inn = { type: 'build' as const, kind: 'inn', at: { x: 48, y: 47 }, why: 'We eat cold', town: true as const }; for (const c of [a, b]) c.pos = { x: 47, y: 51 };
  applyTick(t.s, [plan(b.id, inn)]); t.go(400); expect(called(t.s, 'inn')).toEqual([]); expect(b.lastError).toBe('not_allowed');
  applyTick(t.s, [plan(a.id, inn)]); t.go(400); const [site] = called(t.s, 'inn'); expect(site).toMatchObject({ ownerId: null, forTown: true, why: '55 meals were eaten raw and cold' });
  // One thing at a time.
  t.s.rules.buildings.hall = { ...t.s.rules.buildings.inn!, name: 'Hall' }; applyTick(t.s, [plan(a.id, { ...inn, kind: 'hall', at: { x: 40, y: 54 } })]); t.go(600); expect(called(t.s, 'hall')).toEqual([]);
  // Anybody may bring something; the town pays the builder.
  for (const [i, n] of Object.entries(t.s.rules.buildings.inn!.cost)) createItem(t.s, C(b.id), i, n);
  applyTick(t.s, [plan(b.id, { type: 'build', siteId: site!.id })]); t.go(700); const builder = t.all.find(c => c.job === 'carpenter')!; builder.pos = { x: 50, y: 52 };
  applyTick(t.s, [plan(b.id, { type: 'build', siteId: site!.id, inviteId: builder.id })]); t.go(400); const had = [builder.coins, t.s.treasury]; for (let i = 0; i < 5; i++) { applyTick(t.s, [plan(builder.id, { type: 'build', siteId: site!.id })]); t.go(800); }
  expect(site!.site).toBeUndefined(); expect(site!.ownerId).toBeNull(); expect(builder.coins - had[0]!).toBe(20); expect(audit(t.s)).toEqual([]);
});
test('left to habit, people vote for somebody they have a reason to trust, and say the reason', () => {
  const t = town(), [a, b] = [t.all[0]!, t.all[4]!]; a.relationships = { [b.id]: 12 }; const said = () => routinePlan(t.s, a.id).find(x => x.type === 'petition');
  a.items = a.items.filter(k => k.item === 'bread'); for (const n of Object.values(t.s.nodes)) if (n.ownerId === a.id) { delete n.tilled; n.amount = 0; }
  expect(said()).toMatchObject({ officeId: 'planner', choiceId: b.id, text: expect.stringContaining('trust') }); t.vote(0, 4); expect(said()).toBeUndefined();
});
test('they judge a builder by what they built, not by the lessons they watched', () => {
  const t = town(), fenn = t.all.find(c => c.job === 'carpenter')!, watcher = t.all.find(c => c.job === 'fisher')!, a = t.all.find(c => c.job === 'miner')!; watcher.skills.building = 20; a.items = a.items.filter(k => k.item === 'bread'); for (const n of Object.values(t.s.nodes)) if (n.ownerId === a.id) { delete n.tilled; n.amount = 0; }
  const said = () => routinePlan(t.s, a.id).find(x => x.type === 'petition'); expect(said()).toBeUndefined();
  t.s.buildings.b900 = { id: 'b900', kind: 'house', pos: { x: 48, y: 47 }, ownerId: fenn.id, condition: 100, site: { step: 0, has: { ...t.s.rules.buildings.house!.cost } } };
  applyTick(t.s, [plan(fenn.id, { type: 'build', siteId: 'b900' })]); t.go(900); expect(fenn.built).toBe(1); expect(said()).toMatchObject({ choiceId: fenn.id, text: expect.stringContaining('built') });
});
test('a player can put somebody forward too, and have something built if they hold the office', () => {
  const t = town(), [a, b] = [t.all[0]!, t.all[1]!]; b.pos = { ...a.pos }; const has = (label: RegExp) => optionsFor(t.s, a.id).find(o => label.test(o.label)); expect(has(new RegExp(`Put ${b.name} forward as Planner`))).toMatchObject({ needs: 'text', action: { officeId: 'planner', choiceId: b.id } });
  // They can change their mind until the votes are counted, whatever became of their first choice.
  t.now().votes[a.id] = b.id; expect(has(new RegExp(`${b.name} forward.*your choice now`))).toBeDefined(); const other = t.all[2]!; other.pos = { ...a.pos }; expect(has(new RegExp(`Put ${other.name} forward as Planner$`))).toMatchObject({ action: { choiceId: other.id } });
  b.lodged = true; expect(has(new RegExp(`Put ${other.name} forward as Planner$`))?.why).toBeUndefined(); b.lodged = false;
  expect(has(/for everyone/)).toBeUndefined(); t.now().holders = [a.id]; for (const c of t.all) c.troubles = { cold_meal: 5 }; expect(has(/for everyone/)).toMatchObject({ action: { kind: 'inn', town: true } });
});
test('nobody on new land wishes for more of what is not there yet', () => {
  const wishes = (start: 'wild' | 'settled') => Object.values(createWorld(1, 25, start).characters).flatMap(c => c.goals).join('; '); expect(wishes('wild')).not.toMatch(/second house|the workshop|the inn\b/); expect(wishes('settled')).toContain('second house');
});
test('whoever is asleep at the inn for good neither votes nor wins', () => {
  const t = town({ days: 5 }), [a, b, c] = [t.all[3]!, t.all[6]!, t.all[1]!]; for (const p of [a, c]) p.joined = true;
  t.vote(0, 3); t.vote(2, 3); t.vote(4, 6); a.lodged = true; t.go(DAY); expect(t.now().holders).toEqual([b.id]);
  // Nine are awake: four of them are not enough, whatever a sleeper said before, and five are.
  for (const i of [0, 1, 2, 4, 5]) t.vote(i, 8); c.lodged = true; t.go(3000); expect(t.now().holders).toEqual([b.id]); t.vote(9, 8); t.go(3000); expect(t.now().holders).toEqual([t.all[8]!.id]);
});
test('when the town cannot pay, its builder does not work for nothing', () => {
  const t = town(), builder = t.all.find(c => c.job === 'carpenter')!; t.s.buildings.b900 = { id: 'b900', kind: 'inn', pos: { x: 48, y: 47 }, ownerId: null, condition: 100, forTown: true, site: { step: 0, has: { ...t.s.rules.buildings.inn!.cost }, builder: builder.id } };
  const purse = t.s.treasury; t.s.treasury = 3; applyTick(t.s, [plan(builder.id, { type: 'build', siteId: 'b900' })]); t.go(900); expect(t.s.buildings.b900.site!.step).toBe(0); expect(builder.lastError).toBe('no_coins');
  t.s.treasury = purse; const had = builder.coins; applyTick(t.s, [plan(builder.id, { type: 'build', siteId: 'b900' })]); t.go(900); expect(t.s.buildings.b900.site!.step).toBe(1); expect(builder.coins).toBe(had + 4);
});
test('when the law goes, so does the office', () => { const t = town(); t.vote(0, 3); t.go(DAY); delete t.s.rules.offices; t.go(3000); expect(t.s.offices).toBeUndefined(); expect(t.of('office_closed')).toHaveLength(1); expect(cloneState(t.s)).toEqual(t.s); });
