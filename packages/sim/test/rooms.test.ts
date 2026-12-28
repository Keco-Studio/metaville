import { TICKS_PER_DAY, type Action, type Character, type WorldEvent, type WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { actionError, applyTick, audit, cloneState, createItem, createWorld, deserialize, serialize } from '../src/index';

// Mira's healing house stood empty for seventeen days, mended three times, while Fenn built another beside it.

/** Somebody who has just become a healer, and somebody else who owns a healer's house and has no use for it. */
function town(purse = 12): { s: WorldState; p: Character; owner: Character } {
  const s = createWorld(19, 25, 'wild'); s.tick = 12 * TICKS_PER_DAY + 9 * 3000; const all = Object.values(s.characters), [p, owner] = all.filter(c => c.job === 'farmer') as [Character, Character], healer = all.find(c => c.job === 'healer')!;
  const put = (id: string, kind: string, x: number, ownerId: string | null): void => { s.buildings[id] = { id, kind, pos: { x, y: 2 }, ownerId, condition: 100 }; };
  put('b900', 'market', 2, null); put('b901', 'healer', 10, owner.id); put('b902', 'healer', 18, healer.id); put('b903', 'house', 26, p.id); p.homeId = 'b903'; p.troubles = {}; s.buildings.b902!.used = s.tick;
  const id = `o${s.nextId++}`; s.offers[id] = { id, by: healer.id, side: 'sell', item: 'medicine', qty: 2, unitPrice: 25, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 90_000 }; createItem(s, { kind: 'offer', id }, 'medicine', 2);
  for (const c of all) { c.needs = { fed: 95, energy: 95, health: 100 }; c.status = 'awake'; } s.treasury += p.coins - purse; p.coins = purse;
  p.job = 'healer'; p.late = { at: s.tick, for: 'medicine' }; owner.pos = { x: 14, y: 9 }; p.pos = { x: 17, y: 9 }; return { s, p, owner };
}
function live(s: WorldState, ticks: number, seen: (e: WorldEvent[]) => void = () => {}): WorldEvent[] { const all: WorldEvent[] = []; for (let i = 0; i < ticks; i++) { const e = applyTick(s, []); all.push(...e); seen(e); } return all; }
const ask = (coins: number, buildingId = 'b901'): Action => ({ type: 'trade', buildingId, coins });

test("whoever takes up a trade buys the place that somebody has no more use for, rather than build another beside it", () => {
  const { s, p, owner } = town(), had = owner.coins, all = s.ledger.coins, e = live(s, 6000), sold = e.find(x => x.type === 'place_sold');
  expect(sold).toMatchObject({ actorId: owner.id, targetId: p.id, data: { kind: 'healer' } }); expect(s.buildings.b901!.ownerId).toBe(p.id); expect(sold!.data.coins).toBe(6); expect(owner.coins).toBeGreaterThan(had); expect(s.ledger.coins).toBe(all);
  expect(e.some(x => x.type === 'site_marked' && x.actorId === p.id)).toBe(false); expect(Object.values(s.buildings).filter(b => b.kind === 'healer')).toHaveLength(2); expect(audit(s)).toEqual([]);
});
test('nobody is asked for what they use themselves, and whoever is too poor or gets no answer builds as before', () => {
  const marks = (change: (t: ReturnType<typeof town>) => void, purse = 12): { asked: boolean; marked: boolean; mine: boolean } => { const t = town(purse); change(t); const e = live(t.s, 9000); expect(audit(t.s)).toEqual([]); return { asked: e.some(x => x.type === 'trade_proposed' && x.actorId === t.p.id), marked: e.some(x => x.type === 'site_marked' && x.actorId === t.p.id), mine: t.s.buildings.b901!.ownerId === t.p.id }; };
  expect(marks(t => { t.s.buildings.b901!.used = t.s.tick - TICKS_PER_DAY; })).toEqual({ asked: false, marked: true, mine: false });
  expect(marks(t => { t.owner.job = 'healer'; })).toEqual({ asked: false, marked: true, mine: false });
  expect(marks(() => {}, 2)).toEqual({ asked: false, marked: true, mine: false });
  // Somebody with a mind of their own, who says nothing.
  expect(marks(t => { t.owner.driver = 'ai'; })).toEqual({ asked: true, marked: true, mine: false });
  expect(marks(t => { t.s.rules = { ...t.s.rules, actions: { ...t.s.rules.actions, trade: { ...t.s.rules.actions.trade, enabled: false } } }; })).toEqual({ asked: false, marked: true, mine: false });
});
test('a place changes hands only when its owner says so, once, and for the coins that were set aside', () => {
  const { s, p, owner } = town(14); for (const c of [p, owner]) c.driver = 'human'; const other = Object.values(s.characters).find(c => c.job === 'miner')!; other.driver = 'human'; other.pos = { x: 15, y: 9 }; const had = [p.coins, owner.coins, other.coins] as const;
  const does = (c: Character, a: Action): void => { applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [a] }]); for (let i = 0; i < 400 && (c.current || c.plan.length > 0); i++) applyTick(s, []); };
  expect(actionError(s, p.id, ask(15))).toBe('no_coins'); expect(actionError(s, owner.id, ask(1))).toBe('bad_target'); expect(actionError(s, other.id, ask(1, 'b903'))).toBe('bad_target'); expect(actionError(s, p.id, ask(1, 'b900'))).toBe('bad_target'); expect(actionError(s, p.id, ask(1, 'b999'))).toBe('bad_target');
  does(p, ask(5)); does(p, ask(9)); does(other, ask(3)); const asked = Object.values(s.proposals); expect(asked.map(x => [x.from, x.place, x.coins])).toEqual([[p.id, 'b901', 9], [other.id, 'b901', 3]]); expect(p.coins).toBe(had[0] - 9); expect(s.buildings.b901!.ownerId).toBe(owner.id);
  // Asking somebody for coins in the meantime is another matter.
  does(owner, { type: 'trade', targetId: p.id, give: { item: null, qty: 0, coins: 0 }, want: { item: null, qty: 0, coins: 9 } }); expect(s.buildings.b901!.ownerId).toBe(owner.id); expect(s.proposals[asked[0]!.id]).toBeDefined();
  expect(actionError(s, other.id, { type: 'trade', accept: asked[0]!.id })).toBe('bad_target'); const back = deserialize(serialize(s)); expect(back.proposals[asked[0]!.id]!.place).toBe('b901');
  const gone = cloneState(s); gone.buildings.b901!.ownerId = other.id; expect(actionError(gone, owner.id, { type: 'trade', accept: asked[0]!.id })).toBe('bad_target');
  does(owner, { type: 'trade', accept: asked[0]!.id }); expect(s.buildings.b901!.ownerId).toBe(p.id); expect(owner.coins).toBe(had[1] + 9); expect(other.coins).toBe(had[2]); expect(Object.values(s.proposals).filter(x => x.place)).toEqual([]); expect(audit(s)).toEqual([]);
  // What nobody answers comes back.
  does(other, ask(3)); for (let i = 0; i < 1600; i++) applyTick(s, []); expect(other.coins).toBe(had[2]); expect(s.buildings.b901!.ownerId).toBe(p.id);
});
