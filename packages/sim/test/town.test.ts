import { expect, test } from 'vitest';
import { applyTick, audit, countItem, createItem, createWorld, deserialize, routinePlan, serialize } from '../src/index';

const me = (id: string) => ({ kind: 'character' as const, id });
/** Just before nine in the morning, with somebody selling at the market. */
const morning = (treasury = 350) => {
  const s = createWorld(1, 10), all = Object.values(s.characters), by = (job: string) => all.find(c => c.job === job)!; s.tick = 9 * 3000 - 1; s.ledger.coins += treasury - s.treasury; s.treasury = treasury;
  for (const c of all) { c.driver = 'human'; c.plan = []; }
  for (const b of Object.values(s.buildings)) b.condition = 100;
  const sells = (job: string, item: string, qty: number, unitPrice: number) => { const id = `t${item}${job}`; s.offers[id] = { id, by: by(job).id, side: 'sell', item, qty, unitPrice, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 9000 }; createItem(s, { kind: 'offer', id }, item, qty); return id; };
  return { s, by, sells, go: () => applyTick(s, []).filter(e => e.type === 'town_bought') };
};
test('the town buys planks from poor sellers and mends what everyone uses', () => {
  const { s, by, sells, go } = morning(), well = Object.values(s.buildings).find(b => b.ownerId === null)!; well.condition = 70; by('carpenter').coins = 5; by('miller').coins = 40; s.ledger.coins -= 155; sells('miller', 'plank', 9, 2); sells('carpenter', 'plank', 9, 4);
  const events = go(); expect(events).toMatchObject([{ actorId: by('carpenter').id, data: { item: 'plank', qty: 3, total: 12, use: 'repair' } }]);
  expect(well.condition).toBe(100); expect(by('carpenter').coins).toBe(17); expect(s.treasury).toBe(338); expect(audit(s)).toEqual([]);
});
test('it buys medicine for the ill and a meal for the poor who carry no food, and hands them over', () => {
  const { s, by, sells, go } = morning(), ill = by('fisher'), poor = by('miner'); ill.illUntil = s.tick + 9000; ill.coins = 4; s.ledger.coins -= 96; ill.items = ill.items.filter(k => k.item !== 'bread'); createItem(s, me(ill.id), 'bread', 1); s.ledger.items.bread! -= 2; poor.coins = 3; by('healer').coins = by('cook').coins = 20; s.ledger.coins -= 257; poor.items = poor.items.filter(k => k.item !== 'bread'); s.ledger.items.bread! -= 2; sells('healer', 'medicine', 3, 7); sells('cook', 'meal', 3, 8);
  expect(go().map(e => [e.data.use, e.targetId])).toEqual([['sick', ill.id], ['poor', poor.id]]); expect(countItem(s, me(ill.id), 'medicine')).toBe(1); expect(countItem(s, me(poor.id), 'meal')).toBe(1); expect(audit(s)).toEqual([]);
});
test('it buys medicine for the wounded who cannot pay, and leaves the rest to buy their own', () => {
  const { s, by, sells, go } = morning(), poor = by('fisher'), rich = by('woodcutter'); poor.hurtUntil = rich.hurtUntil = s.tick + 9000; poor.coins = 4; by('healer').coins = 20; s.ledger.coins -= 176; sells('healer', 'medicine', 3, 9);
  expect(go().filter(e => e.data.item === 'medicine').map(e => e.targetId)).toEqual([poor.id]); expect(countItem(s, me(rich.id), 'medicine')).toBe(0); expect(audit(s)).toEqual([]);
});
test('it keeps a reserve, spends a share a day, and buys nothing dear or from the rich', () => {
  const low = morning(20); low.by('healer').coins = 20; low.by('fisher').coins = 3; low.by('fisher').illUntil = low.s.tick + 9000; low.sells('healer', 'medicine', 1, 7); expect(low.go()).toEqual([]);
  const dear = morning(); dear.by('healer').coins = 20; dear.by('fisher').coins = 3; dear.by('fisher').illUntil = dear.s.tick + 9000; dear.sells('healer', 'medicine', 1, 80); expect(dear.go()).toEqual([]);
  const rich = morning(); rich.by('fisher').coins = 3; rich.by('fisher').items = []; rich.by('cook').coins = 500; rich.sells('cook', 'meal', 1, 7); expect(rich.go().filter(e => e.actorId === rich.by('cook').id)).toEqual([]);
  const off = morning(); off.s.rules.values['town.spend_percent'] = 0; off.by('healer').coins = 20; off.by('fisher').coins = 3; off.by('fisher').illUntil = off.s.tick + 9000; off.sells('healer', 'medicine', 1, 7); expect(off.go()).toEqual([]);
  const old = createWorld(1, 10); delete old.rules.values['town.spend_percent']; expect(deserialize(serialize(old)).rules.values['town.spend_percent']).toBe(30);
});
test('for the sick it buys from whoever has medicine, since there may be only one healer, and for everybody who has less than it costs', () => {
  const one = (coins: number, price: number, purse = 350): string[] => { const { s, by, sells, go } = morning(), sick = by('fisher'); sick.hurtUntil = s.tick + 9000; sick.coins = coins; by('healer').coins = 500; sells('healer', 'medicine', 3, price); s.sales.push({ tick: s.tick, item: 'medicine', qty: 1, unitPrice: price }); s.treasury -= 350 - purse; s.ledger.coins -= 350 - purse; return go().filter(e => e.data.item === 'medicine').map(e => e.targetId === sick.id ? 'the sick' : '?'); };
  expect(one(3, 14)).toEqual(['the sick']); expect(one(16, 18)).toEqual(['the sick']); expect(one(18, 18)).toEqual([]); expect(one(60, 18)).toEqual([]);
  // What the town keeps back is there for them, but not for bread or planks.
  expect(one(3, 14, 60)).toEqual(['the sick']); expect(one(3, 14, 30)).toEqual([]);
  // Where there is a choice, still from the poorer of them.
  const { s, by, sells, go } = morning(), sick = by('fisher'); sick.hurtUntil = s.tick + 9000; sick.coins = 3; by('healer').coins = 500; by('forager').coins = 5; sells('healer', 'medicine', 3, 9); sells('forager', 'medicine', 1, 10);
  expect(go().find(e => e.data.item === 'medicine')?.actorId).toBe(by('forager').id);
});
test('by habit, a cook counts all ingredients together and buys only at a gain', () => {
  const { s, by, sells } = morning(), cook = by('cook'); cook.needs = { fed: 100, energy: 100, health: 100 }; cook.coins = 100; cook.asking.meal = 12;
  sells('fisher', 'fish', 9, 8); sells('forager', 'berries', 9, 6); expect(routinePlan(s, cook.id)[0]).not.toMatchObject({ type: 'take_offer' });
  s.offers.tfishfisher!.unitPrice = 4; s.offers.tberriesforager!.unitPrice = 3; expect(routinePlan(s, cook.id)[0]).toMatchObject({ type: 'take_offer' });
});
test('by habit, the hungry do not pay a silly price while there are berries to pick', () => {
  const { s, by, sells } = morning(), c = by('miner'); c.needs.fed = 45; c.items = c.items.filter(k => k.item !== 'bread'); s.ledger.items.bread! -= 2; sells('fisher', 'fish', 9, 10);
  expect(routinePlan(s, c.id)[0]).toMatchObject({ type: 'gather' }); s.offers.tfishfisher!.unitPrice = 4; expect(routinePlan(s, c.id)[0]).toMatchObject({ type: 'take_offer' });
  s.offers.tfishfisher!.unitPrice = 10; for (const n of Object.values(s.nodes)) n.amount = 0; expect(routinePlan(s, c.id)[0]).toMatchObject({ type: 'take_offer' });
});
test('for the well the town buys stone, however cheap the planks', () => {
  const { s, by, sells, go } = morning(), well = Object.values(s.buildings).find(b => b.kind === 'well')!; well.condition = 70; by('carpenter').coins = 5; by('miner').coins = 40; s.ledger.coins -= 155; sells('carpenter', 'plank', 9, 1); sells('miner', 'stone', 9, 3);
  expect(go()).toMatchObject([{ actorId: by('miner').id, data: { item: 'stone', qty: 3, total: 9, use: 'repair' } }]); expect(well.condition).toBeGreaterThan(90);
});
test('each of the sick is asked for what medicine costs by then, and not for what the first one got it for', () => {
  const { s, by, sells, go } = morning(60), sick = Object.values(s.characters).filter(c => c.job !== 'healer' && c.job !== 'forager').slice(0, 2); for (const c of Object.values(s.characters)) c.coins = Math.max(c.coins, 200); s.ledger.coins = Object.values(s.characters).reduce((n, c) => n + c.coins, s.treasury);
  sick.forEach((c, i) => { c.hurtUntil = s.tick + 9000; s.ledger.coins -= c.coins - i * 6; c.coins = i * 6; }); by('forager').coins = 5; s.ledger.coins -= 195; sells('forager', 'medicine', 1, 5); sells('healer', 'medicine', 1, 12);
  expect(go().filter(e => e.data.item === 'medicine').map(e => [e.targetId, e.data.total])).toEqual([[sick[0]!.id, 5], [sick[1]!.id, 12]]); expect(audit(s)).toEqual([]);
});
