import { TICKS_PER_DAY, type WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, countItem, deserialize, moveCoins, recentPrice, serialize } from '../src/index';
import { C, field, give, marketWorld, plan, run } from './helpers';

const sell = (s: WorldState, item: string, qty: number, unitPrice: number) => {
  give(s, 'c1', item, qty);
  applyTick(s, [plan('c1', { type: 'post_offer', side: 'sell', item, qty, unitPrice })]); run(s, 100);
  expect(Object.values(s.offers)).toHaveLength(1);
  return Object.values(s.offers)[0]!;
};

test('a sale moves goods, coins and tax', () => {
  const s = marketWorld(), o = sell(s, 'bread', 10, 4);
  expect(countItem(s, C('c1'), 'bread')).toBe(0);
  applyTick(s, [plan('c2', { type: 'take_offer', offerId: o.id, qty: 10 })]); const ev = run(s, 100);
  expect(countItem(s, C('c2'), 'bread')).toBe(10);
  expect(s.characters.c1!.coins).toBe(138); // 100 + 40 - 5%
  expect(s.characters.c2!.coins).toBe(60);
  expect(s.treasury).toBe(2);
  expect(recentPrice(s, 'bread')).toBe(4);
  expect(recentPrice(s, 'fish')).toBeNull();
  expect(ev).toContainEqual(expect.objectContaining({ type: 'item_sold', actorId: 'c1', targetId: 'c2', data: { item: 'bread', qty: 10, unitPrice: 4, total: 40 } }));
  expect(s.offers).toEqual({});
  expect(audit(s)).toEqual([]);
});
test('part of an offer can be taken', () => {
  const s = marketWorld(), o = sell(s, 'bread', 10, 4);
  applyTick(s, [plan('c2', { type: 'take_offer', offerId: o.id, qty: 3 })]); run(s, 100);
  expect(Object.values(s.offers)).toMatchObject([{ qty: 7 }]);
  expect(countItem(s, C('c2'), 'bread')).toBe(3);
});
test('a buy offer holds the coins until someone sells', () => {
  const s = marketWorld(); give(s, 'c2', 'fish', 5);
  applyTick(s, [plan('c1', { type: 'post_offer', side: 'buy', item: 'fish', qty: 5, unitPrice: 6 })]); run(s, 100);
  expect(s.characters.c1!.coins).toBe(70);
  applyTick(s, [plan('c2', { type: 'take_offer', offerId: Object.keys(s.offers)[0]!, qty: 5 })]); run(s, 100);
  expect(countItem(s, C('c1'), 'fish')).toBe(5);
  expect(s.characters.c2!.coins).toBe(129); // 100 + 30 - 5%
  expect(audit(s)).toEqual([]);
});
test('two buyers finishing on the same tick cannot both get the last one', () => {
  const s = marketWorld(), o = sell(s, 'bread', 1, 4);
  s.characters.c2!.pos = { x: 5, y: 6 }; s.characters.c3!.pos = { x: 5, y: 7 };
  applyTick(s, [plan('c2', { type: 'take_offer', offerId: o.id, qty: 1 }), plan('c3', { type: 'take_offer', offerId: o.id, qty: 1 })]); run(s, 50);
  expect(countItem(s, C('c2'), 'bread')).toBe(1);
  expect(s.characters.c3).toMatchObject({ coins: 100, items: [], lastError: 'bad_target' });
  expect(audit(s)).toEqual([]);
});
test('nobody can buy from themselves or overspend', () => {
  const s = marketWorld(), o = sell(s, 'bread', 10, 40);
  applyTick(s, [plan('c1', { type: 'take_offer', offerId: o.id, qty: 1 }), plan('c2', { type: 'take_offer', offerId: o.id, qty: 5 })]); run(s, 100);
  expect(s.characters.c1).toMatchObject({ lastError: null, coins: 100 }); expect(s.sales).toEqual([]);
  expect(s.characters.c2).toMatchObject({ lastError: 'no_coins', coins: 100 });
});
test('an expired offer returns its goods', () => {
  const s = marketWorld(); s.rules.values['offer.days'] = 2; sell(s, 'bread', 10, 4);
  s.tick += 2 * TICKS_PER_DAY; run(s, 1);
  expect(countItem(s, C('c1'), 'bread')).toBe(10);
  expect(s.offers).toEqual({});
  expect(audit(s)).toEqual([]);
});
test('a barter swaps both sides at once', () => {
  const s = marketWorld(); give(s, 'c1', 'bread', 2); give(s, 'c2', 'fish', 3);
  const none = { item: null, qty: 0, coins: 0 };
  applyTick(s, [plan('c1', { type: 'trade', targetId: 'c2', give: { item: 'bread', qty: 2, coins: 5 }, want: { item: 'fish', qty: 3, coins: 0 } })]); run(s, 20);
  const id = Object.keys(s.proposals)[0]!;
  expect(countItem(s, C('c1'), 'bread')).toBe(0);
  applyTick(s, [plan('c3', { type: 'trade', accept: id })]); run(s, 20);
  expect(s.characters.c3!.lastError).toBe('bad_target');
  applyTick(s, [plan('c2', { type: 'trade', accept: id })]); run(s, 20);
  expect([countItem(s, C('c1'), 'fish'), countItem(s, C('c2'), 'bread'), s.characters.c2!.coins]).toEqual([3, 2, 105]);
  expect(s.sales).toEqual([]);
  applyTick(s, [plan('c1', { type: 'trade', targetId: 'c2', give: none, want: none })]); run(s, 20);
  expect(s.characters.c1!.lastError).toBe('invalid');
  expect(audit(s)).toEqual([]);
});
test('a barter needs both sides', () => {
  const s = marketWorld(); give(s, 'c1', 'bread', 2);
  applyTick(s, [plan('c1', { type: 'trade', targetId: 'c2', give: { item: 'bread', qty: 2, coins: 0 }, want: { item: 'fish', qty: 3, coins: 0 } })]); run(s, 20);
  applyTick(s, [plan('c2', { type: 'trade', accept: Object.keys(s.proposals)[0]! })]); run(s, 20);
  expect(s.characters.c2!.lastError).toBe('no_item');
  run(s, 1500);
  expect(countItem(s, C('c1'), 'bread')).toBe(2);
  expect(s.proposals).toEqual({});
  expect(audit(s)).toEqual([]);
});
test('goods for coins face to face counts as a sale', () => {
  const s = marketWorld(); give(s, 'c1', 'bread', 2);
  applyTick(s, [plan('c1', { type: 'trade', targetId: 'c2', give: { item: 'bread', qty: 2, coins: 0 }, want: { item: null, qty: 0, coins: 20 } })]); run(s, 20);
  applyTick(s, [plan('c2', { type: 'trade', accept: Object.keys(s.proposals)[0]! })]); run(s, 20);
  expect(recentPrice(s, 'bread')).toBe(10);
  expect(s.characters.c1!.coins).toBe(119);
});
test('hired work is agreed, done and paid', () => {
  const s = marketWorld(); s.nodes.n1 = { ...field('n1', 2, 5, 5), ownerId: 'c2' };
  applyTick(s, [plan('c1', { type: 'work_for', employerId: 'c2', wage: 6 })]); run(s, 20);
  expect(countItem(s, C('c2'), 'grain')).toBe(0);
  applyTick(s, [plan('c2', { type: 'trade', accept: Object.keys(s.proposals)[0]! })]); run(s, 20);
  expect(s.characters.c2!.coins).toBe(94);
  run(s, 1700);
  expect(countItem(s, C('c2'), 'grain')).toBe(3);
  expect(s.nodes.n1.amount).toBe(2);
  expect(s.characters.c1!.coins).toBe(106);
  expect(s.proposals).toEqual({});
  expect(audit(s)).toEqual([]);
});
test('a worker who wanders off is not paid', () => {
  const s = marketWorld(); s.nodes.n1 = { ...field('n1', 11, 11, 5), ownerId: 'c2' };
  applyTick(s, [plan('c1', { type: 'work_for', employerId: 'c2', wage: 6 })]); run(s, 20);
  applyTick(s, [plan('c2', { type: 'trade', accept: Object.keys(s.proposals)[0]! })]); run(s, 12);
  applyTick(s, [plan('c1', { type: 'move', to: { x: 0, y: 0 } })]); run(s, 6000);
  expect([s.characters.c1!.coins, s.characters.c2!.coins]).toEqual([100, 100]);
  expect(audit(s)).toEqual([]);
});
test('the town pays for public work while it can', () => {
  const s = marketWorld(); s.buildings.b1!.condition = 40; s.treasury = 5; s.ledger.coins += 5;
  const work = { type: 'work_for' as const, employerId: 'treasury', wage: 1 };
  applyTick(s, [plan('c1', work, work)]); run(s, 3200);
  expect(s.buildings.b1!.condition).toBe(50);
  expect([s.characters.c1!.coins, s.treasury]).toEqual([104, 1]);
  expect(s.characters.c1!.lastError).toBe('no_coins');
  expect(audit(s)).toEqual([]);
});
test('banning trade returns what was set aside', () => {
  const s = marketWorld(); sell(s, 'bread', 10, 4); give(s, 'c2', 'fish', 1);
  applyTick(s, [plan('c2', { type: 'trade', targetId: 'c3', give: { item: 'fish', qty: 1, coins: 9 }, want: { item: 'bread', qty: 1, coins: 0 } })]); run(s, 20);
  const r = structuredClone(s.rules); r.actions.post_offer.enabled = false; r.actions.trade.enabled = false;
  applyTick(s, [{ kind: 'set_rules', rules: r }]);
  expect(s.offers).toEqual({}); expect(s.proposals).toEqual({});
  expect(countItem(s, C('c1'), 'bread')).toBe(10);
  expect([countItem(s, C('c2'), 'fish'), s.characters.c2!.coins]).toEqual([1, 100]);
  expect(audit(s)).toEqual([]);
});

/** `worker` keeps asking `boss` for work; `boss` accepts the first request `wait` ticks after it arrives. */
function hiring(worker: 'c1' | 'c2', boss: 'c1' | 'c2', wait: number) {
  const s = marketWorld(), ask = { type: 'work_for' as const, employerId: boss, wage: 5 };
  s.nodes.n1 = { ...field('n1', 2, 3, 5), ownerId: boss };
  applyTick(s, [plan(worker, ask, ask, ask, ask, ask)]);
  while (Object.keys(s.proposals).length === 0) run(s, 1);
  const accept = Object.keys(s.proposals)[0]!;
  run(s, wait);
  const events = applyTick(s, [plan(boss, { type: 'trade', accept })]);
  while (!events.some(e => e.type === 'hired')) events.push(...run(s, 1));
  return s;
}
const ORDERS = [['c1', 'c2'], ['c2', 'c1']] as const;
test.each(ORDERS)('%s, hired by %s while still asking for work, does the whole job before being paid', (worker, boss) => {
  // Every way the acceptance can line up with the second request, including the very same tick.
  for (let wait = 0; wait < 25; wait++) {
    const s = hiring(worker, boss, wait);
    run(s, 1500);
    expect(s.characters[worker]!.coins, `accepted after ${wait}`).toBe(100);
    run(s, 100);
    expect([s.characters[worker]!.coins, s.characters[boss]!.coins], `accepted after ${wait}`).toEqual([105, 95]);
    run(s, 400);
    expect(s.proposals).toEqual({});
    expect(s.characters[worker]!.coins).toBe(105);
    expect(countItem(s, C(boss), 'grain')).toBe(3);
    expect(audit(s)).toEqual([]);
  }
});
test('an agreement that ran out cannot be paid by a later one', () => {
  const s = hiring('c1', 'c2', 0);
  run(s, 200);
  const old = Object.values(s.proposals)[0]!;
  expect(s.characters.c1!.current).toMatchObject({ phase: 'doing', agreementId: old.id });
  // The first agreement ends half-way and another takes its place.
  old.expiresTick = s.tick + 1; run(s, 2);
  expect(s.proposals).toEqual({});
  s.proposals.p900 = { ...old, id: 'p900', coins: 0, items: [], expiresTick: s.tick + 9000 };
  moveCoins(s, C('c2'), { kind: 'proposal', id: 'p900' }, 5);
  run(s, 1500);
  expect(s.characters.c1!.coins).toBe(100);
  expect(s.characters.c1!.lastError).toBe('bad_target');
  expect(audit(s)).toEqual([]);
});
test('a law that changes how long work takes applies to hired workers', () => {
  const quick = marketWorld(); quick.rules.actions.work_for.ticks = 50;
  quick.nodes.n1 = { ...field('n1', 2, 3, 5), ownerId: 'c2' };
  applyTick(quick, [plan('c1', { type: 'work_for', employerId: 'c2', wage: 5 })]); run(quick, 60);
  applyTick(quick, [plan('c2', { type: 'trade', accept: Object.keys(quick.proposals)[0]! })]); run(quick, 112);
  expect(quick.characters.c1!.coins).toBe(105);
  const slow = marketWorld(); slow.rules.actions.work_for.ticks = { op: '*', a: { arg: 'base_ticks' }, b: 4 };
  slow.nodes.n1 = { ...field('n1', 2, 3, 5), ownerId: 'c2' };
  applyTick(slow, [plan('c1', { type: 'work_for', employerId: 'c2', wage: 5 })]); run(slow, 60);
  applyTick(slow, [plan('c2', { type: 'trade', accept: Object.keys(slow.proposals)[0]! })]); run(slow, 6100);
  expect(slow.characters.c1!.coins).toBe(105);
});
test('nobody can be hired twice at once, and a job that cannot be done gives the wage back', () => {
  const s = marketWorld();
  s.nodes.n1 = { ...field('n1', 2, 3, 5), ownerId: 'c2' }; s.nodes.n2 = { ...field('n2', 4, 3, 5), ownerId: 'c3' };
  applyTick(s, [plan('c1', { type: 'work_for', employerId: 'c2', wage: 5 }, { type: 'work_for', employerId: 'c3', wage: 7 })]); run(s, 30);
  const [first, second] = Object.values(s.proposals);
  applyTick(s, [plan('c2', { type: 'trade', accept: first!.id }), plan('c3', { type: 'trade', accept: second!.id })]); run(s, 30);
  expect(s.characters.c3).toMatchObject({ coins: 100, lastError: 'bad_target' });
  s.nodes.n1.amount = 0; run(s, 1600);
  expect([s.characters.c1!.coins, s.characters.c2!.coins, s.characters.c3!.coins]).toEqual([100, 100, 100]);
  expect(s.proposals).toEqual({});
  expect(audit(s)).toEqual([]);
});
test('a job saved before agreements were tied to it starts again, once, and is paid', () => {
  const s = hiring('c1', 'c2', 0); run(s, 1000);
  delete s.characters.c1!.current!.agreementId;
  const back = deserialize(serialize(s));
  run(back, 600); expect(back.characters.c1!.coins).toBe(100);
  run(back, 1500); expect(back.characters.c1!.coins).toBe(105);
  expect(audit(back)).toEqual([]);
});
test('two workers hired by one farmer each do the job once', () => {
  const s = marketWorld(); s.nodes.n1 = { ...field('n1', 2, 5, 10), ownerId: 'c1' }; s.nodes.n2 = { ...field('n2', 8, 5, 9), ownerId: 'c1' };
  const from = s.tick, ev = applyTick(s, [plan('c2', { type: 'work_for', employerId: 'c1', wage: 5 }), plan('c3', { type: 'work_for', employerId: 'c1', wage: 5 })]); ev.push(...run(s, 20));
  ev.push(...applyTick(s, [plan('c1', ...Object.keys(s.proposals).map(accept => ({ type: 'trade' as const, accept })))]), ...run(s, 1700));
  const paid = ev.filter(e => e.type === 'worked'); expect(paid.map(e => e.actorId).sort()).toEqual(['c2', 'c3']);
  expect(from).toBe(0); expect(s.nodes.n1.amount + s.nodes.n2.amount).toBe(13); expect(audit(s)).toEqual([]);
});
test('a proposal waits long enough for someone who thinks every two minutes', () => {
  const s = marketWorld(); give(s, 'c1', 'bread', 2);
  applyTick(s, [plan('c1', { type: 'trade', targetId: 'c2', give: { item: 'bread', qty: 2, coins: 0 }, want: { item: null, qty: 0, coins: 20 } })]); run(s, 1300);
  applyTick(s, [plan('c2', { type: 'trade', accept: Object.keys(s.proposals)[0]! })]); run(s, 100);
  expect(s.characters.c1!.coins).toBe(119); expect(audit(s)).toEqual([]);
});
test('proposing again to the same person takes the place of the first proposal', () => {
  const s = marketWorld(); give(s, 'c1', 'bread', 4);
  const ask = (coins: number) => plan('c1', { type: 'trade', targetId: 'c2', give: { item: 'bread', qty: 2, coins: 0 }, want: { item: null, qty: 0, coins } });
  applyTick(s, [ask(20)]); run(s, 20); applyTick(s, [ask(16)]); run(s, 20);
  expect(Object.values(s.proposals).map(p => p.want.coins)).toEqual([16]);
  expect(countItem(s, C('c1'), 'bread')).toBe(2); expect(audit(s)).toEqual([]);
});
test('repeating a proposal while it is being accepted does not take it away', () => {
  const s = marketWorld(); give(s, 'c1', 'bread', 4);
  const same = plan('c1', { type: 'trade', targetId: 'c2', give: { item: 'bread', qty: 2, coins: 0 }, want: { item: null, qty: 0, coins: 20 } });
  applyTick(s, [same]); run(s, 20); const id = Object.keys(s.proposals)[0]!, until = s.proposals[id]!.expiresTick;
  applyTick(s, [same]); run(s, 20);
  expect(Object.keys(s.proposals)).toEqual([id]); expect(s.proposals[id]!.expiresTick).toBeGreaterThan(until); expect(countItem(s, C('c1'), 'bread')).toBe(2);
  applyTick(s, [plan('c2', { type: 'trade', accept: id })]); run(s, 20);
  expect(countItem(s, C('c2'), 'bread')).toBe(2); expect(s.proposals).toEqual({}); expect(audit(s)).toEqual([]);
});
test('coins asked for are paid only when the other agrees, and the event tells what changed hands', () => {
  const s = marketWorld(); applyTick(s, [plan('c2', { type: 'trade', targetId: 'c1', give: { item: null, qty: 0, coins: 0 }, want: { item: null, qty: 0, coins: 8 } })]); run(s, 20);
  expect(s.characters.c2!.coins).toBe(100); applyTick(s, [plan('c1', { type: 'trade', accept: Object.keys(s.proposals)[0]! })]); const e = run(s, 20).find(x => x.type === 'traded');
  expect(e).toMatchObject({ actorId: 'c1', targetId: 'c2', data: { got: 'nothing', gave: '8 coins' } }); expect(s.characters.c2!.coins).toBe(108); expect(audit(s)).toEqual([]);
});
test('a payment that asks for nothing is handed over at once', () => {
  const s = marketWorld(), [a, b] = [s.characters.c1!, s.characters.c2!], had = [a.coins, b.coins];
  const ev = [...applyTick(s, [plan('c1', { type: 'trade', targetId: 'c2', give: { item: null, qty: 0, coins: 8 }, want: { item: null, qty: 0, coins: 0 } })]), ...run(s, 60)];
  expect([a.coins, b.coins]).toEqual([had[0]! - 8, had[1]! + 8]); expect(s.proposals).toEqual({}); expect(audit(s)).toEqual([]);
  expect(ev).toContainEqual(expect.objectContaining({ type: 'traded', actorId: 'c1', targetId: 'c2', data: { got: 'nothing', gave: '8 coins' } }));
});
