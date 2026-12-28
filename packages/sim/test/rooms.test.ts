import { TICKS_PER_DAY, type Action, type Character, type WorldEvent, type WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { actionError, applyTick, audit, cloneState, createItem, createWorld, deserialize, isIdle, serialize } from '../src/index';
import { optionsFor } from '../src/options';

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
  const marks = (change: (t: ReturnType<typeof town>) => void, purse = 12): { asked: boolean; marked: boolean; mine: boolean } => { const t = town(purse); t.s.creatures = {}; change(t); const e = live(t.s, 9000); expect(audit(t.s)).toEqual([]); return { asked: e.some(x => x.type === 'trade_proposed' && x.actorId === t.p.id), marked: e.some(x => x.type === 'site_marked' && x.actorId === t.p.id), mine: t.s.buildings.b901!.ownerId === t.p.id }; };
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

// A law let people bake at home, and Isolde bought three houses with somebody living in each of them.
const work = (t: ReturnType<typeof town>, kind: string): void => { t.s.rules = { ...t.s.rules, recipes: { ...t.s.rules.recipes, by_the_hearth: { ...t.s.rules.recipes.medicine!, building: kind } } }; };
const does = (s: WorldState, c: Character, a: Action): WorldEvent[] => { const out = applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [a] }]); for (let i = 0; i < 900 && (c.current || c.plan.length > 0); i++) out.push(...applyTick(s, [])); return out; };
test('nobody buys a home, a hut or what is everyone’s, whatever a recipe says is made there', () => {
  for (const kind of ['house', 'hut', 'market', 'well']) {
    const t = town(60), { s, p, owner } = t; work(t, kind); s.buildings.b910 = { id: 'b910', kind, pos: { x: 34, y: 2 }, ownerId: owner.id, condition: 100 };
    expect(actionError(s, p.id, ask(5, 'b910')), kind).toBe('bad_target'); expect(isIdle(s, s.buildings.b910), kind).toBe(false);
  }
  const { s, p, owner } = town(60); expect(isIdle(s, s.buildings.b901!)).toBe(true); owner.homeId = 'b901'; expect(isIdle(s, s.buildings.b901!)).toBe(false); expect(actionError(s, p.id, ask(5))).toBe('bad_target');
});
test('what is no longer for sale is not sold to whoever asked before, and their coins come back', () => {
  for (const change of [(t: ReturnType<typeof town>) => { const { medicine: _gone, ...recipes } = t.s.rules.recipes; t.s.rules = { ...t.s.rules, recipes }; }, (t: ReturnType<typeof town>) => { t.owner.homeId = 'b901'; }, (t: ReturnType<typeof town>) => { t.s.buildings.b901!.forTown = true; }]) {
    const t = town(14), { s, p, owner } = t; for (const c of [p, owner]) c.driver = 'human'; does(s, p, ask(5)); const id = Object.keys(s.proposals)[0]!; expect(p.coins).toBe(9); change(t);
    expect(actionError(s, owner.id, { type: 'trade', accept: id })).toBe('bad_target'); applyTick(s, []); expect(s.proposals[id]).toBeUndefined(); expect(p.coins).toBe(14); expect(audit(s)).toEqual([]);
  }
});
test('nobody sells by habit for less than the sale costs them, and whoever decides for themselves is told what is left', () => {
  const dear = (coins: number, purse = 60): ReturnType<typeof town> => { const t = town(purse); t.s.rules = { ...t.s.rules, actions: { ...t.s.rules.actions, trade: { ...t.s.rules.actions.trade, coins } } }; return t; };
  for (const fee of [0, 2, 8, 30]) { const t = dear(fee), had = t.owner.coins, sold = live(t.s, 6000).find(e => e.type === 'place_sold'); if (sold) expect(Number(sold.data.coins) - fee, `a fee of ${fee}`).toBeGreaterThanOrEqual(7); expect(!!sold, `a fee of ${fee}`).toBe(fee < 30); if (!sold) expect(t.owner.coins).toBeLessThanOrEqual(had); }
  const { s, p, owner } = dear(8); for (const c of [p, owner]) c.driver = 'human'; does(s, p, ask(5)); owner.pos = { x: 14, y: 9 }; p.pos = { x: 15, y: 9 };
  const sale = optionsFor(s, owner.id).find(o => 'accept' in o.action)!; expect(sale.needs).toBe('sure'); expect(sale.label).toMatch(/healer's house/); expect(sale.label).toMatch(/5 coins/); expect(sale.label).toMatch(/laws take 8/); expect(sale.label).toMatch(/3 coins less/);
});
test('a place in which somebody works for its owner is used, and is not sold over their head', () => {
  const { s, p, owner } = town(30), hand = Object.values(s.characters).find(c => c.job === 'miner')!; for (const c of [p, owner, hand]) c.driver = 'human'; for (const n of Object.values(s.nodes)) if (n.ownerId === owner.id) n.ownerId = null;
  createItem(s, { kind: 'character', id: owner.id }, 'herbs', 6); hand.pos = { x: 13, y: 9 }; s.treasury -= 20; owner.coins += 20; does(s, p, ask(8)); const bid = Object.keys(s.proposals)[0]!;
  does(s, hand, { type: 'work_for', employerId: owner.id, wage: 4 }); const job = Object.values(s.proposals).find(x => x.kind === 'work')!; expect(isIdle(s, s.buildings.b901!)).toBe(true); applyTick(s, [{ kind: 'plan', characterId: owner.id, actions: [{ type: 'trade', accept: job.id }] }]); for (let i = 0; i < 100 && job.coins === 0; i++) applyTick(s, []);
  expect(job.coins).toBe(4); expect(isIdle(s, s.buildings.b901!)).toBe(false); expect(actionError(s, owner.id, { type: 'trade', accept: bid })).toBe('busy');
  let worked = 0; for (let i = 0; i < 1800 && !worked; i++) if (applyTick(s, []).some(e => e.type === 'worked')) worked = s.tick; expect(worked).toBeGreaterThan(0); expect(s.buildings.b901!.used).toBe(worked); expect(isIdle(s, s.buildings.b901!)).toBe(false); expect(audit(s)).toEqual([]);
  s.tick = worked + 3 * TICKS_PER_DAY - 1; expect(isIdle(s, s.buildings.b901!)).toBe(false); s.tick++; expect(isIdle(s, s.buildings.b901!)).toBe(true);
});
// The price of a sale was free, and a levy on it took eight coins of the five: Odette was three coins poorer and had no clinic.
const levy = (t: ReturnType<typeof town>, charged: number, moved: number): void => { const law = t.s.rules.actions.trade; t.s.rules = { ...t.s.rules, actions: { ...t.s.rules.actions, trade: { ...law, coins: charged, effects: [...law.effects, { do: 'transfer_coins', from: 'actor', to: 'treasury', amount: moved }] } } } as never; };
test('what a sale costs counts however the law takes it, for habit, for the menu, and when it comes to it', () => {
  for (const [charged, moved] of [[0, 8], [2, 6], [8, 0], [0, 30]] as const) { const t = town(60); levy(t, charged, moved); const { s, owner } = t; let before = owner.coins; for (let i = 0; i < 6000; i++) { before = owner.coins; if (applyTick(s, []).some(e => e.type === 'place_sold')) { expect(owner.coins - before, `${charged} and ${moved}`).toBeGreaterThanOrEqual(2); break; } } }
  const t = town(60), { s, p, owner } = t; for (const c of [p, owner]) c.driver = 'human'; does(s, p, ask(5)); levy(t, 2, 6); owner.pos = { x: 14, y: 9 }; p.pos = { x: 15, y: 9 }; const sale = optionsFor(s, owner.id).find(o => 'accept' in o.action)!; expect(sale.label).toMatch(/take 8 .*3 coins less/); expect(sale.action).toMatchObject({ atLeast: -3 });
  // Agreed to, and then the law changed on the way there.
  const had = owner.coins; levy(t, 2, 9); const e = does(s, owner, sale.action); expect(e.some(x => x.type === 'place_sold')).toBe(false); expect(e.find(x => x.type === 'action_failed')!.data.error).toBe('no_reason'); expect(owner.coins).toBe(had); expect(s.buildings.b901!.ownerId).toBe(owner.id);
  const again = optionsFor(s, owner.id).find(o => 'accept' in o.action)!; expect(does(s, owner, again.action).some(x => x.type === 'place_sold')).toBe(true); expect(owner.coins - had).toBe((again.action as { atLeast: number }).atLeast); expect(audit(s)).toEqual([]);
});
