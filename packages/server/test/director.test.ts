import type { Id, Law, WorldEvent, WorldState } from '@metaville/shared';
import { applyTick, createWorld, footprint } from '@metaville/sim';
import { expect, test } from 'vitest';
import { field, marketWorld, person } from '../../sim/test/helpers';
import { Director, type Scene } from '../src/index';

const ev = (type: string, actorId?: Id, targetId?: Id, data: WorldEvent['data'] = {}): WorldEvent => ({ tick: 0, type, data, ...(actorId ? { actorId } : {}), ...(targetId ? { targetId } : {}) });
/** Noon, with c1 to c4 awake and busy walking about. */
function stage() {
  const s = marketWorld(), d = new Director(), scenes: (Scene & { tick: number })[] = []; s.tick = 36_000; s.characters.c4 = person('c4', 8, 8);
  for (const c of Object.values(s.characters)) c.current = { action: { type: 'move', to: { x: 1, y: 1 } }, path: [], phase: 'walking', ticksLeft: 1e6, repaths: 0 } as never;
  const tick = (...events: WorldEvent[]) => { s.tick++; const x = d.onTick(s, events); if (x) scenes.push({ ...x, tick: s.tick }); };
  const secs = (n: number, ...events: WorldEvent[]) => { tick(...events); for (let i = 1; i < n * 5; i++) tick(); };
  const now = (): Scene => scenes.at(-1)!; return { s, d, scenes, tick, secs, now };
}
const law = (s: WorldState, changes: Law['changes'], title = 'The rot law'): Law => (s.laws.l1 = { id: 'l1', title, reason: 'R', prediction: 'P', changes, announced: changes, major: false, announcedTick: s.tick, effectTick: s.tick + 6000, petitions: [], delayed: false });

test('stays at least 20 seconds, except for a collapse', () => {
  const t = stage(); t.secs(1, ev('talked', 'c1', 'c2')); const first = t.now().id, other = first === 'c1' ? 'c3' : 'c3'; expect(['c1', 'c2']).toContain(first);
  t.secs(12, ev('law_x'), ev('hired', other, 'c4'), ev('talked', other, 'c4'), ev('talked', other, 'c4')); expect(t.now().id).toBe(first); t.secs(9); expect(['c3', 'c4']).toContain(t.now().id);
  const u = stage(); u.secs(3, ev('talked', 'c1', 'c2')); const was = u.now().id; u.s.characters.c3!.status = 'collapsed'; u.secs(1, ev('character_collapsed', 'c3')); expect(u.now().id).toBe(was); u.secs(3); expect(u.now()).toEqual({ id: 'c3', caption: 'c3 has collapsed' , tick: expect.any(Number) });
});
test('someone who once collapsed and got up again can be left for a new collapse', () => {
  const t = stage(); t.secs(1, ev('character_collapsed', 'c1')); t.s.characters.c1!.status = 'awake'; t.secs(60, ev('recovered', 'c1')); t.secs(30, ...Array.from({ length: 6 }, () => ev('talked', 'c1', 'c2')), ...Array.from({ length: 5 }, () => ev('talked', 'c2', 'c1')));
  for (let i = 0; i < 60 && t.now().id !== 'c1'; i++) t.secs(5, ev('talked', 'c1', 'c2'), ev('talked', 'c1', 'c2')); expect(t.now().id).toBe('c1'); t.secs(6, ev('talked', 'c1', 'c2')); expect(t.now().id).toBe('c1');
  t.s.characters.c3!.status = 'collapsed'; t.secs(2, ev('character_collapsed', 'c3')); expect(t.now().id).toBe('c3');
});
test('does not show the same person again within 3 minutes when others are nearly as interesting', () => {
  const t = stage(); const says = (id: Id, n: number) => Array.from({ length: n }, () => ev('talked', id)); t.secs(25, ...says('c1', 1)); expect(t.now().id).toBe('c1'); t.secs(25, ...says('c2', 2)); expect(t.now().id).toBe('c2');
  t.secs(25, ...says('c1', 3), ...says('c3', 2)); expect(t.now().id).toBe('c3');
});
test('a conversation beats a walk, and a collapse beats a conversation', () => {
  const t = stage(); t.s.characters.c3!.pos = { x: 9, y: 8 }; t.secs(1, ev('talked', 'c3', 'c4'), ev('building_built', 'c1')); expect(['c3', 'c4']).toContain(t.now().id); expect(t.now().caption).toMatch(/^c[34] is talking to c[34]$/);
  const u = stage(); u.s.characters.c2!.status = 'collapsed'; u.secs(1, ev('talked', 'c3', 'c4'), ev('character_collapsed', 'c2')); expect(u.now().id).toBe('c2');
});
test('a law about grain sends the camera to someone who grows it', () => {
  const t = stage(); t.s.nodes.n1 = { ...field('n1', 9, 9, 3), ownerId: 'c3' }; law(t.s, [{ in: 'items', key: 'grain', to: { ...t.s.rules.items.grain!, spoilDays: 2 } }]);
  t.secs(1, ev('law_announced', undefined, undefined, { law: 'l1', title: 'The rot law' })); expect(t.now().id).toBe('c3'); expect(t.now().caption).toBe('c3 is walking. Coming in 2 hours: "The rot law"');
  const u = stage(); u.s.characters.c2!.asking = { bread: 4 }; law(u.s, [{ in: 'triggers', key: 'dole', to: { id: 'dole', do: [{ item: 'bread' }] } }]); u.secs(1, ev('law_announced', undefined, undefined, { law: 'l1', title: 'x' })); expect(u.now().id).toBe('c2');
  u.secs(30, ev('petitioned', 'c4', undefined, { law: 'l1', title: 'The rot law', stance: 'against', text: 'No' }), ev('petitioned', 'c4', undefined, { law: 'l1', title: 'The rot law', stance: 'against', text: 'No' })); expect(t.scenes.length).toBeGreaterThan(0); expect(u.scenes.some(x => x.id === 'c4' && x.caption === 'c4 speaks against "The rot law"')).toBe(true);
});
test('a pressing need is named', () => { const t = stage(); Object.assign(t.s.characters.c1!, { coins: 1 }); t.s.characters.c1!.needs.fed = 10; t.secs(1, ev('talked', 'c1', 'c1')); expect(t.now().caption).toBe('c1 is hungry and has 1 coin'); });
test('at night the caption says so, and the camera rests', () => {
  const t = stage(); for (const c of Object.values(t.s.characters)) { c.status = 'asleep'; c.current = null; } t.s.tick = 4 * 72_000 + 3000 * 3; t.secs(200); expect(new Set(t.scenes.map(x => x.id)).size).toBe(1); expect(t.now().caption).toBe('The town is asleep. Day 5 begins in 2 hours.');
  t.s.tick = 4 * 72_000 + 3000 * 23; t.secs(1); expect(t.now().caption).toBe('The town is asleep. Day 6 begins in 6 hours.');
});
test('someone who is gone is left, and an empty town has no scene', () => { const t = stage(); t.secs(1, ev('talked', 'c1', 'c1')); delete t.s.characters.c1; t.secs(1); expect(t.now().id).not.toBe('c1'); t.s.characters = {}; expect(new Director().onTick(t.s, [])).toBeNull(); });

test('every caption is short, has no gaps and no "undefined"; and in a normal hour at least 5 different people are shown', () => {
  const s = createWorld(1, 10), d = new Director(), hours: Set<Id>[] = [], captions = new Set<string>(); let shown = '', since = 0; const stays: number[] = [];
  for (let i = 0; i < 144_000; i++) { const x = d.onTick(s, applyTick(s, [])); if (!x) continue; captions.add(x.caption); (hours[Math.floor(i / 18_000)] ??= new Set()).add(x.id); if (x.id !== shown) { if (shown) stays.push(s.tick - since); shown = x.id; since = s.tick; } }
  for (const c of captions) { expect(c.length, c).toBeLessThanOrEqual(90); expect(c.length).toBeGreaterThan(8); expect(c).not.toMatch(/undefined|null|NaN|  |_/); }
  expect(hours[0]!.size).toBeGreaterThanOrEqual(5); expect(hours[1]!.size).toBeGreaterThanOrEqual(5); expect(Math.min(...stays)).toBeGreaterThanOrEqual(25);
  expect([...captions].some(c => c.includes('wants to'))).toBe(true); expect([...captions].some(c => c.includes(' sold '))).toBe(true);
});
// The news went on saying "Mira is talking to Sela" for half a minute, with Sela on the other side of the town by then.
test('the news says that two are talking only while they are, beside each other', () => {
  const t = stage(), at = (id: Id, x: number, y: number) => { t.s.characters[id]!.pos = { x, y }; }; at('c1', 8, 8); at('c2', 9, 8); t.secs(1, ev('talked', 'c1', 'c2')); expect(t.now().caption).toMatch(/^c[12] is talking to c[12]/);
  const u = stage(); u.s.characters.c1!.pos = { x: 8, y: 8 }; u.s.characters.c2!.pos = { x: 9, y: 8 }; u.secs(1, ev('talked', 'c1', 'c2')); u.s.characters[u.now().id === 'c1' ? 'c2' : 'c1']!.pos = { x: 1, y: 1 }; u.secs(1); expect(u.now().caption).not.toContain('talking');
  t.secs(12); expect(t.now().caption).not.toContain('talking');
});
test('the news says who was at the market and who had only left things there', () => {
  const t = stage(), stall = Object.values(t.s.buildings).find(b => b.kind === 'market')!; for (const id of ['c1', 'c2', 'c3', 'c4']) t.s.characters[id]!.pos = { x: stall.pos.x > 15 ? 1 : 28, y: 1 }; t.s.characters.c2!.pos = { x: stall.pos.x, y: stall.pos.y + 2 };
  t.secs(1, ev('item_sold', 'c1', 'c2', { item: 'bread', qty: 2, total: 8 })); expect(t.now().caption).toBe("c2 bought 2 bread of c1's at the market for 8 coins");
  const u = stage(); for (const id of ['c1', 'c2', 'c3', 'c4']) u.s.characters[id]!.pos = { x: stall.pos.x > 15 ? 1 : 28, y: 1 }; u.s.characters.c1!.pos = { x: stall.pos.x, y: stall.pos.y + 2 }; u.secs(1, ev('item_sold', 'c1', 'c2', { item: 'bread', qty: 2, total: 8 })); expect(['c1 sold 2 bread at the market for 8 coins', 'c1 brought 2 bread to the market that c2 had ordered']).toContain(u.now().caption);
});
test('a sale in a shop is told with whoever stood behind the counter', () => {
  const t = stage(); t.secs(1, ev('item_sold', 'c1', 'c2', { item: 'bread', qty: 2, total: 8, shop: 'b1', at: 'market', keeper: 'c3' })); expect(t.now().caption).toBe('c2 bought 2 bread from c3, who sells for c1, at the market for 8 coins'); expect(['c2', 'c3']).toContain(t.now().id);
  const u = stage(); u.secs(1, ev('item_sold', 'c1', 'c2', { item: 'bread', qty: 2, total: 8, shop: 'b9', at: 'bakery' })); expect(u.now().caption).toBe('c2 bought 2 bread from c1, at the bakery for 8 coins');
});
test('where a long aim leaves no room for what they look at, the camera says it shortly, and says the same between two rests', () => {
  const s = createWorld(1, 11), all = Object.values(s.characters), c = all[0]!; s.tick = 30_000; s.weather = { ...s.weather, kind: 'clear' }; s.creatures = {}; for (const x of all) { x.status = 'asleep'; x.pos = { x: 0, y: 0 }; x.goals = []; }
  const inn = Object.values(s.buildings).find(b => b.kind === 'market')!, r = footprint(s.rules, inn); c.status = 'awake'; c.driver = 'routine'; c.needs = { fed: 90, energy: 90, health: 100 }; c.pos = { x: r.x, y: r.y + r.h }; c.plan = [];
  const says = (): string => new Director().onTick(s, [])!.caption, rest = (): void => { c.current = { action: { type: 'wait', ticks: 90 }, path: [], phase: 'doing', ticksLeft: 50, repaths: 0 }; };
  c.goals = ['Buy a hut']; rest(); expect(says()).toBe(`${c.name} is looking over the market and wants to buy a hut`); c.current = null; c.idle = true; expect(says()).toBe(`${c.name} is looking over the market and wants to buy a hut`);
  c.goals = ['Get a fair price for grain and stop Tobin from setting it']; rest(); const short = `${c.name} is resting and wants to get a fair price for grain and stop Tobin from setting it`; expect(says()).toBe(short); c.current = null; expect(says()).toBe(short);
});
