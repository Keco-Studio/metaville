import { AREA_USES, TICKS_PER_DAY as DAY, type Action, type RuleChange, type WorldEvent, type WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { actionError, applyTick, audit, cloneState, createItem, createWorld, footprint, hashState, isWalkable, lawful, meantFor, nextArea, optionsFor, routinePlan, whyPlan } from '../src/index';
import { C, plan } from './helpers';
import { smaller } from './sizes-of-old';

const office = (more: object = {}): RuleChange => ({ in: 'offices', key: 'planner', to: { name: 'Planner', chosenBy: 'vote', seats: 1, days: 7, powers: ['plan'], ...more } });
type Mark = Extract<Action, { w: number }>;
/** A new town in which the first of them plans, and enough has happened to call for it. */
function town(more: object = {}) {
  const s = smaller(createWorld(1, 11, 'wild')), all = Object.values(s.characters), events: WorldEvent[] = [], r = lawful(s, [office(more)]); if (!r.ok) throw new Error(r.reason);
  for (const c of all) { c.driver = 'human'; c.troubles = { unsold: 1, plank_by_hand: 2 }; }
  s.rules = r.rules; const go = (n: number): void => { for (let i = 0; i < n; i++) { for (const c of all) c.needs = { fed: 100, energy: 100, health: 100 }; events.push(...applyTick(s, [])); } }; go(3000);
  const a = all[0]!; s.offices!.planner!.holders = [a.id]; s.offices!.planner!.until = s.tick + 6 * DAY; createItem(s, C(a.id), 'wood', 20);
  const act = (who: typeof a, action: Action): void => { events.push(...applyTick(s, [plan(who.id, action)])); for (let i = 0; i < 3000 && (who.current || who.plan.length); i++) go(1); };
  const mark = (): Mark => { const n = nextArea(s, a)!; return { type: 'build', area: n.use, at: { x: n.x, y: n.y }, w: n.w, h: n.h, why: n.why }; };
  const speak = (i: number, stance: 'for' | 'against' = 'against'): void => act(all[i]!, { type: 'petition', area: 'square', stance, text: 'It is a bad place.' });
  return { s, all, a, events, go, act, mark, speak, of: (t: string) => events.filter(e => e.type === t) };
}
const wood = (s: WorldState, i = 0): number => Object.values(s.characters)[i]!.items.filter(k => k.item === 'wood').reduce((n, k) => n + k.qty, 0);

test('nobody sets ground aside until the rules let somebody, and then only that one', () => {
  const t = town({ powers: ['build'] }); expect(nextArea(t.s, t.a)).toBeNull(); expect(actionError(t.s, t.a.id, { type: 'build', area: 'square', at: { x: 40, y: 40 }, w: 12, h: 10, why: 'x' })).toBe('not_allowed');
  const u = town(), m = u.mark(); expect(actionError(u.s, u.a.id, m)).toBeNull(); createItem(u.s, C(u.all[1]!.id), 'wood', 9); expect(actionError(u.s, u.all[1]!.id, m)).toBe('not_allowed'); expect(u.s.plan).toBeUndefined();
});
test('marking it out takes four posts, a walk and a reason that is true', () => {
  const t = town(), m = t.mark(), had = wood(t.s), from = t.s.tick; t.act(t.a, m);
  expect(t.s.plan!.areas.square).toMatchObject({ ...m.at, w: m.w, h: m.h, by: t.a.id, against: [], why: '11 people have goods and nowhere to sell them' }); expect(wood(t.s)).toBe(had - 4); expect(t.s.tick - from).toBeGreaterThan(200); expect(audit(t.s)).toEqual([]);
  expect(t.of('area_marked')).toMatchObject([{ actorId: t.a.id, data: { use: 'square', office: 'Planner' } }]);
  // Room for workshops is only called for while one is missing.
  const w = town(), id = Object.keys(w.s.buildings)[0]!; for (const c of w.all) c.troubles = { plank_by_hand: 5 }; expect(whyPlan(w.s, 'works')).toContain('split by hand'); w.s.buildings[id]!.kind = 'workshop'; expect(whyPlan(w.s, 'works')).toBeNull();
  const u = town(); for (const c of u.all) delete c.troubles; expect(actionError(u.s, u.a.id, m)).toBe('no_reason'); u.all[0]!.items = []; for (const c of u.all) c.troubles = { unsold: 1 }; expect(actionError(u.s, u.a.id, m)).toBe('no_item');
});
test('what does not belong there is built somewhere else, and what is there already may stay', () => {
  const t = town(), m = t.mark(); t.act(t.a, m); const b = t.all[1]!, at = { x: m.at.x + 6, y: m.at.y + 1 }, on = (kind: string): string | undefined => meantFor(t.s, kind, { ...at, w: 3, h: 3 });
  expect([on('house'), on('workshop'), on('market'), on('well'), on('dance_hall')]).toEqual(['square', 'square', undefined, undefined, undefined]);
  b.homeId = null; expect(actionError(t.s, b.id, { type: 'build', kind: 'house', at, why: 'x' })).toBe('planned'); const old = cloneState(t.s); delete old.plan; expect(actionError(old, b.id, { type: 'build', kind: 'house', at, why: 'x' })).toBeNull();
  expect(actionError(t.s, b.id, { type: 'build', kind: 'market', at, why: 'x' })).toBeNull();
});
test('two uses never share the same ground, and none may swallow the town', () => {
  const t = town(), m = t.mark(); t.act(t.a, m); const homes = (x: number, y: number, w = 12, h = 10): string | null => actionError(t.s, t.a.id, { type: 'build', area: 'homes', at: { x, y }, w, h, why: 'x' });
  expect(homes(m.at.x + 2, m.at.y + 2)).toBe('planned'); expect(homes(0, 0, 60, 60)).toBe('invalid'); expect(homes(0, 0, 2, 2)).toBe('invalid'); expect(homes(-5, 3)).toBe('invalid'); expect(actionError(t.s, t.a.id, m)).toBe('invalid');
  expect(actionError(t.s, t.a.id, { type: 'build', area: 'farms', at: { x: m.at.x, y: Math.max(0, m.at.y - 7) }, w: 6, h: 6, why: 'x' })).toBe('bad_target');
});
test('more than half of the town together can have it taken away, for three days', () => {
  const t = town(), m = t.mark(); t.act(t.a, m); for (let i = 1; i <= 5; i++) t.speak(i); t.speak(5); expect(t.s.plan!.areas.square!.against).toHaveLength(5); expect(t.all[5]!.lastError).toBe('invalid');
  t.speak(5, 'for'); expect(t.s.plan!.areas.square!.against).toHaveLength(4);
  // Moved a little, it is still the ground they spoke against.
  t.act(t.a, { ...m, at: { x: m.at.x + 1, y: m.at.y } }); expect(t.s.plan!.areas.square!.against).toHaveLength(4);
  t.speak(5); t.speak(6); expect(t.s.plan!.areas.square).toBeUndefined(); expect(t.of('area_lifted')).toMatchObject([{ data: { use: 'square', by: 'many' } }]);
  expect(actionError(t.s, t.a.id, m)).toBe('not_allowed'); expect(nextArea(t.s, t.a)?.use).not.toBe('square'); t.go(3 * DAY + 3000); expect(actionError(t.s, t.a.id, m)).toBeNull();
}, 30_000);
test('whoever plans may take it back, and nothing is left of a plan once the laws let nobody plan', () => {
  const t = town(), m = t.mark(); t.act(t.a, m); t.act(t.a, { type: 'petition', area: 'square', stance: 'against', text: 'I was wrong.' }); expect(t.s.plan).toBeUndefined(); expect(t.of('area_lifted')).toMatchObject([{ data: { by: 'planner' } }]);
  t.act(t.a, m); expect(t.s.plan).toBeDefined(); delete t.s.rules.offices; t.go(3001); expect(t.s.plan).toBeUndefined(); expect(t.of('plan_ended')).toHaveLength(1);
});
test('by habit a planner fetches the posts first, marks out what is called for, and others build where it is meant', () => {
  const s = smaller(createWorld(1, 11, 'wild')), r = lawful(s, [office({ days: 30, powers: ['build', 'plan'] })]); if (!r.ok) throw new Error(r.reason);
  const marked: string[] = [], begun: [string, string | undefined, boolean][] = [];
  for (let i = 0; i < 6 * DAY; i++) { if (i === 3000) s.rules = r.rules; for (const e of applyTick(s, [])) { if (e.type === 'area_marked') marked.push(String(e.data.use)); if (e.type === 'site_marked') { const b = s.buildings[e.targetId!]!, k = s.rules.buildings[b.kind]!; begun.push([b.kind, meantFor(s, b.kind, { ...b.pos, w: k.w, h: k.h }), s.plan !== undefined]); } } }
  expect(marked).toEqual(expect.arrayContaining(['square', 'homes', 'farms'])); expect(begun.length).toBeGreaterThan(4); expect(begun.filter(b => b[1] !== undefined)).toEqual([]); expect(audit(s)).toEqual([]);
  const homes = s.plan!.areas.homes!, houses = Object.values(s.buildings).filter(b => b.kind === 'house' && b.pos.x >= homes.x && b.pos.x < homes.x + homes.w && b.pos.y >= homes.y && b.pos.y < homes.y + homes.h); expect(houses.length).toBeGreaterThan(1);
}, 60_000);
test('a plan is kept with the world, and a town without one is as it was', () => {
  const t = town(); t.act(t.a, t.mark()); const c = cloneState(t.s); for (const s of [t.s, c]) for (let i = 0; i < 6000; i++) applyTick(s, []); expect(hashState(c)).toBe(hashState(t.s)); expect(AREA_USES).toHaveLength(4);
  const s = smaller(createWorld(1, 11, 'wild')); expect('plan' in s).toBe(false); expect(routinePlan(s, Object.keys(s.characters)[0]!)).toBeDefined();
});
test('a player who plans can mark ground out, and any player can speak against it and take that back', () => {
  const t = town(), b = t.all[1]!, find = (id: string, word: string) => optionsFor(t.s, id).find(o => o.label.startsWith(word));
  expect(find(t.a.id, 'Set ground aside for the town square')).toMatchObject({ action: t.mark() }); expect(find(b.id, 'Set ground aside')).toBeUndefined(); t.act(t.a, t.mark());
  const no = find(b.id, 'Speak against the ground for the town square')!; expect(no.why).toBeUndefined(); t.act(b, { ...no.action, text: 'Not there.' } as Action); expect(t.s.plan!.areas.square!.against).toEqual([b.id]);
  const back = find(b.id, 'No longer speak against')!; expect(back.label).toContain('1 against it'); t.act(b, { ...back.action, text: 'Very well.' } as Action); expect(t.s.plan!.areas.square!.against).toEqual([]);
});
test('what the town would not have stays refused, though the office goes and comes back', () => {
  const t = town(), m = t.mark(), rules = t.s.rules; t.act(t.a, m); for (let i = 1; i <= 6; i++) t.speak(i); const until = t.s.plan!.rest!.square!; expect(until).toBeGreaterThan(t.s.tick + 2 * DAY);
  t.s.rules = { ...rules }; delete t.s.rules.offices; t.go(9001); expect(t.s.plan).toEqual({ areas: {}, rest: { square: until } }); expect(t.of('plan_ended')).toEqual([]);
  t.s.rules = rules; t.go(3001); Object.assign(t.s.offices!.planner!, { holders: [t.a.id], until: t.s.tick + 6 * DAY }); expect(actionError(t.s, t.a.id, m)).toBe('not_allowed');
  t.go(until - t.s.tick + 1); Object.assign(t.s.offices!.planner!, { holders: [t.a.id] }); expect(actionError(t.s, t.a.id, m)).toBeNull(); delete t.s.rules.offices; t.go(3001); expect(t.s.plan).toBeUndefined();
}, 30_000);
const touch = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
test('ground for fields is laid around where people live', () => {
  for (const seed of [1, 2, 3, 5, 7, 11]) {
    const s = smaller(createWorld(seed, 11, 'wild')), r = lawful(s, [office()]); if (!r.ok) throw new Error(r.reason); s.rules = r.rules; const a = Object.values(s.characters)[0]!; s.offices = { planner: { holders: [a.id], votes: {}, until: 9 * DAY } };
    const n = nextArea(s, a), all = n?.use === 'homes' ? (s.plan = { areas: { homes: { ...n, by: a.id, against: [] } } }, nextArea(s, a)) : n; expect(all?.use, `seed ${seed}`).toBe('farms');
    expect(Object.values(s.buildings).filter(b => touch(footprint(s.rules, b), all!)), `seed ${seed}`).toEqual([]); expect(Object.values(s.nodes).filter(x => x.kind === 'field' && touch({ x: x.pos.x - 2, y: x.pos.y, w: 5, h: 2 }, all!)).length).toBeGreaterThan(3);
  }
});
test('whoever has their home on ground meant for something else says so, however little of it lies there', () => {
  for (const use of ['square', 'works', 'farms', 'homes'] as const) {
    const s = smaller(createWorld(1, 11, 'wild')), all = Object.values(s.characters), c = all[4]!, r = footprint(s.rules, s.buildings[c.homeId!]!), law = lawful(s, [office()]); if (!law.ok) throw new Error(law.reason); s.rules = law.rules;
    s.offices = { planner: { holders: [all[0]!.id], votes: {}, until: 9 * DAY } }; s.plan = { areas: { [use]: { x: r.x + r.w - 1, y: r.y + r.h - 1, w: 10, h: 10, by: all[0]!.id, why: 'x', against: [] } } };
    for (let i = 0; i < DAY / 3 && s.plan!.areas[use]!.against.length === 0; i++) applyTick(s, []); expect(s.plan!.areas[use]!.against, use).toEqual(use === 'homes' ? [] : [c.id]);
  }
});
type Box = { x: number; y: number; w: number; h: number };
/** The free ground right beside the market, and how much of it lies in there. */
function front(s: WorldState, r: Box): { whole: boolean; all: number; held: number } {
  const m = footprint(s.rules, Object.values(s.buildings).find(b => b.kind === 'market')!), beside: [number, number][] = [], holds = (x: number, y: number): boolean => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
  for (let x = m.x; x < m.x + m.w; x++) beside.push([x, m.y - 1], [x, m.y + m.h]); for (let y = m.y; y < m.y + m.h; y++) beside.push([m.x - 1, y], [m.x + m.w, y]);
  const free = beside.filter(([x, y]) => isWalkable(s, { x, y })); return { whole: holds(m.x, m.y) && holds(m.x + m.w - 1, m.y + m.h - 1), all: free.length, held: free.filter(([x, y]) => holds(x, y)).length };
}
function settledTown(seed: number, people: 10 | 11 | 25): { s: WorldState; id: string } {
  const s = createWorld(seed, people, 'settled'), r = lawful(s, [office()]); if (!r.ok) throw new Error(r.reason); const id = Object.keys(s.characters)[0]!;
  s.rules = r.rules; s.offices = { planner: { holders: [id], votes: {}, until: 9 * DAY } }; createItem(s, C(id), 'wood', 8); return { s, id };
}
test('where there is a market the square is laid around it, among paths and houses too', () => {
  for (const people of [10, 11, 25] as const) for (let seed = 1; seed <= 10; seed++) {
    const { s, id } = settledTown(seed, people), n = nextArea(s, s.characters[id]!)!, f = front(s, n), name = `${people} people, seed ${seed}`; expect(n.use, name).toBe('square'); expect(f.whole, name).toBe(true); expect(f.held * 2, name).toBeGreaterThanOrEqual(f.all);
    expect(actionError(s, id, { type: 'build', area: 'square', at: { x: n.x, y: n.y }, w: n.w, h: n.h, why: 'x' }), name).toBeNull();
    expect(Object.values(s.buildings).filter(b => !['market', 'well', 'inn', 'healer'].includes(b.kind) && touch(footprint(s.rules, b), n)), name).toEqual([]);
  }
});
test('a square that leaves the market out is refused, and the posts are kept', () => {
  const { s, id } = settledTown(4, 10), c = s.characters[id]!, m = footprint(s.rules, Object.values(s.buildings).find(b => b.kind === 'market')!); c.driver = 'human';
  const at = (x: number, y: number, w: number, h: number): Action => ({ type: 'build', area: 'square', at: { x, y }, w, h, why: 'x' });
  expect(actionError(s, id, at(12, 7, 8, 8))).toBe('bad_target'); expect(actionError(s, id, at(m.x + 1, m.y, 8, 8))).toBe('bad_target');
  applyTick(s, [plan(id, at(12, 7, 8, 8))]); for (let i = 0; i < 2000; i++) applyTick(s, []); expect(s.plan).toBeUndefined(); expect(wood(s)).toBe(8);
});
test('a square marked out before there was a market is moved to where the market came to stand', () => {
  const t = town(); t.act(t.a, t.mark()); const old = { ...t.s.plan!.areas.square! }; expect(nextArea(t.s, t.a)?.use).not.toBe('square');
  const hut = Object.values(t.s.buildings).find(b => !touch({ ...b.pos, w: 5, h: 4 }, old))!; for (const c of t.all) if (c.homeId === hut.id) c.homeId = null; hut.kind = 'market'; hut.ownerId = null;
  const n = nextArea(t.s, t.a)!; expect(n.use).toBe('square'); expect(front(t.s, n).whole).toBe(true);
});
test('while the market is still being built nobody is said to come to it', () => {
  const t = town(), hut = Object.values(t.s.buildings)[0]!; hut.kind = 'market'; expect(whyPlan(t.s, 'square')).toContain('everyone comes to the market');
  hut.site = { step: 0, builder: null } as never; expect(whyPlan(t.s, 'square')).toBe('a market is being built, and it needs free ground around it');
});
test('the reason for keeping ground for fields counts only the fields that lie there', () => {
  const t = town(); for (const use of ['square', 'homes', 'works'] as const) t.s.plan = { areas: {}, rest: { ...t.s.plan?.rest, [use]: t.s.tick + DAY } };
  const n = nextArea(t.s, t.a)!; expect(n.use).toBe('farms'); const there = new Set(Object.values(t.s.nodes).filter(x => x.kind === 'field' && x.pos.x - 2 >= n.x && x.pos.x + 3 <= n.x + n.w && x.pos.y >= n.y && x.pos.y + 2 <= n.y + n.h).map(x => x.ownerId));
  expect(there.size).toBeLessThan(11); expect(n.why).toBe(`${there.size} people have fields there, and anybody may build right beside them`); t.act(t.a, t.mark()); expect(t.s.plan!.areas.farms!.why).toBe(n.why);
});
