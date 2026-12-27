import { expect, test } from 'vitest';
import { countItem, createItem, createWorld, wearTool } from '@metaville/sim';
import { lawsText } from '../src/laws';
import { observe, placeName, plenty } from '../src/observe';
import { retell } from '../src/memory';
import { thoughtPrompt } from '../src/prompt';

const none = { days: [], notes: [], recent: [] };
const town = () => { const s = createWorld(1, 10), by = (job: string) => Object.values(s.characters).find(c => c.job === job)!; return { s, by, see: (job: string) => observe(s, by(job).id, none) }; };
test('whoever has a cold is not told that no cold is about', () => {
  const { s, by, see } = town(); expect(see('miner')).toContain('There is no fever or cough about.'); by('miner').illUntil = s.tick + 9000;
  expect(see('miner')).toContain('Nobody else in town is ill or going hungry.'); expect(see('miner')).not.toContain('no fever or cough');
});
test('the place where healing is done is not called a healer', () => {
  const { s, by, see } = town(), b = Object.values(s.buildings).find(x => x.kind === 'healer')!;
  expect(placeName(s, b.id, by('miner').id)).toBe('the healing house'); expect(placeName(s, b.id, b.ownerId ?? '')).toMatch(/healing house$/);
  expect(see('healer')).not.toMatch(/my healer|the healer \(|, healer b\d/); expect(lawsText(s.rules)).not.toMatch(/ at a (inn|healer)\b/);
});
test('whoever has a pile unsold is not told what they lack to make more of it', () => {
  const { s, by, see } = town(), baker = by('baker'); baker.items = baker.items.filter(k => k.item !== 'flour'); expect(see('baker')).toContain('You cannot make bread now');
  createItem(s, { kind: 'character', id: baker.id }, 'bread', 15); expect(see('baker')).toContain('bread unsold'); expect(see('baker')).not.toContain('You cannot make bread now');
});
test('people know how their home is furnished', () => {
  const { s, by, see } = town(), home = s.buildings[by('fisher').homeId!]!; expect(see('fisher')).not.toContain('You have added'); expect(see('fisher')).not.toContain(`You own house ${home.id}`);
  home.comfort = 2; expect(see('fisher')).toContain('You have added a chair and a chest of drawers.'); home.comfort = 3; expect(see('fisher')).toContain('You have added a chair, a chest of drawers and a shelf of books.');
});
test('the market says how many of a thing they can pay for', () => {
  const { s, by, see } = town(), baker = by('baker'), me = by('fisher'); s.offers = {};
  s.offers.o9 = { id: 'o9', by: baker.id, side: 'sell', item: 'bread', qty: 4, unitPrice: 8, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 9000 } as never;
  me.coins = 40; expect(see('fisher')).toMatch(/4 bread at 8, from \w+$/m); me.coins = 14; expect(see('fisher')).toContain(', you can pay for 1'); me.coins = 7; expect(see('fisher')).toContain(', too dear');
});
test('people know how a debt is paid, and that buying pays none', () => {
  const { s, by } = town(), text = thoughtPrompt(s, by('fisher').id, none, 'You are free to decide.')[0]!.content;
  expect(text).toContain('Buying on the market costs the full price and pays off no debt'); expect(text).toContain('a trade that asks for nothing');
});
test('a swap is remembered with what changed hands, by both', () => {
  const { s, by } = town(), a = by('baker'), b = by('fisher');
  const e = { tick: s.tick, type: 'traded', actorId: b.id, targetId: a.id, data: { got: '8 coins', gave: 'nothing' } };
  expect(retell(s, e, b.id)).toBe(`You and ${a.name} made a swap: you gave nothing and got 8 coins.`); expect(retell(s, e, a.id)).toBe(`You and ${b.name} made a swap: you gave 8 coins and got nothing.`);
  expect(retell(s, { ...e, data: {} }, a.id)).toBe(`You and ${b.name} made a swap.`);
});
test('in the evening people know how much of it is left', () => {
  const { s, see } = town(); s.tick = 18 * 3000; expect(see('miner')).toContain('18:00, evening: people meet at the inn until 21:00.'); s.tick = 12 * 3000; expect(see('miner')).not.toContain('evening');
});
test('what someone has a pile of is not among the things to make now', () => {
  const { s, by, see } = town(), baker = by('baker'), at = { kind: 'character' as const, id: baker.id }; createItem(s, at, 'flour', 5);
  expect(see('baker')).toContain('"recipe":"bread"'); createItem(s, at, 'bread', 12); expect(see('baker')).not.toContain('"recipe":"bread"'); expect(see('baker')).toContain('Buy nothing to make more of it');
});
test('people know who in town is asleep', () => {
  const { by, see } = town(), a = by('fisher'); a.status = 'asleep'; a.pos = { x: 0, y: 0 }; expect(see('miner')).toContain(`${a.name} (${a.id}, asleep)`);
});
test('people know which workshops are not theirs to use, and are not sent there', () => {
  const { s, by, see } = town(), miller = by('miller'), baker = by('baker'), mill = Object.values(s.buildings).find(b => b.kind === 'mill')!; mill.ownerId = miller.id;
  baker.items = baker.items.filter(k => k.item !== 'flour'); createItem(s, { kind: 'character', id: baker.id }, 'grain', 20);
  const only = new RegExp(`the mill \\(${mill.id}\\), .* for ${miller.name} only$`, 'm'); expect(see('baker')).toMatch(only); expect(see('baker')).toContain('You cannot make bread now');
  expect(see('baker')).not.toContain('"recipe":"flour"'); expect(see('baker')).toContain(`Only ${miller.name} may make flour at the mill: buy it, or swap your grain for it.`);
  expect(see('miller')).not.toMatch(/ mill \(.* only$/m); mill.ownerId = null; expect(see('baker')).toContain('"recipe":"flour"'); expect(see('baker')).not.toMatch(only);
});
test('what went wrong is told in words', () => {
  const { by, see } = town(); by('baker').lastError = 'not_allowed'; expect(see('baker')).toContain('Your last action failed: You do not have permission.'); expect(see('baker')).not.toContain('not_allowed');
});
test('the market says what would be of no use to them', () => {
  const { s, by, see } = town(), [miner, baker, carpenter, seller] = ['miner', 'baker', 'carpenter', 'fisher'].map(by) as [ReturnType<typeof by>, ReturnType<typeof by>, ReturnType<typeof by>, ReturnType<typeof by>]; s.offers = {};
  for (const [kind, who] of [['bakery', baker], ['workshop', carpenter], ['mill', by('miller')]] as const) for (const b of Object.values(s.buildings)) if (b.kind === kind) b.ownerId = who.id;
  for (const [i, item] of ['flour', 'wood', 'bread', 'tool', 'plank', 'stone', 'grain'].entries()) s.offers[`o${i}`] = { id: `o${i}`, by: seller.id, side: 'sell', item, qty: 2, unitPrice: 5, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 9000 } as never;
  const useless = (job: string) => see(job).split('\n').filter(l => l.endsWith(', no use to you')).map(l => l.split(' ')[4]);
  expect(useless('miner')).toEqual(['flour', 'wood', 'grain']); expect(useless('baker')).toEqual(['wood', 'grain']); expect(useless('carpenter')).toEqual(['flour', 'grain']); expect(useless('miller')).not.toContain('grain');
  miner.coins = 0; expect(useless('miner')).toEqual(['flour', 'wood', 'grain']);
});
test('who has a companion is shown no more wild creatures to befriend', () => {
  const { s, by, see } = town(), me = by('forager'), [a, b] = Object.values(s.creatures) as [typeof s.creatures[string], typeof s.creatures[string]];
  for (const x of [a, b]) { x.pos = { ...me.pos }; x.ownerId = null; }
  createItem(s, { kind: 'character', id: me.id }, s.rules.species[a.species]!.eats, 2);
  expect(see('forager')).toContain(`Wild ${a.species} ${a.id}`);
  b.ownerId = me.id; expect(see('forager')).not.toContain('Wild ');
});
test('a payment is remembered as a payment by both', () => {
  const { s, by } = town(), a = by('miller'), b = by('farmer'), e = { tick: s.tick, type: 'traded', actorId: a.id, targetId: b.id, data: { got: 'nothing', gave: '5 coins' } };
  expect(retell(s, e, a.id)).toBe(`You gave ${b.name} 5 coins.`); expect(retell(s, e, b.id)).toBe(`${a.name} gave you 5 coins.`);
});
test('whose trade needs a tool hears that they have none, and in good time that it will break', () => {
  const { s, by, see } = town(), me = by('miner'), maker = by('carpenter'), mine = { kind: 'character' as const, id: me.id }; s.offers = {};
  const offer = (unitPrice: number) => ({ o1: { id: 'o1', by: maker.id, side: 'sell', item: 'tool', qty: 1, unitPrice, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 9000 } }) as never;
  expect(see('miner')).not.toMatch(/You have no tool|will break/);
  for (let i = 0; i < 32; i++) wearTool(s, mine, 'tool', 40);
  expect(see('miner')).toContain('Your tool will break after 8 more uses. Get another in time.');
  for (let i = 0; i < 8; i++) wearTool(s, mine, 'tool', 40);
  expect(see('miner')).toContain(`You have no tool, and without one you cannot gather stone or ore. Nobody sells one: ask ${maker.name} for one.`);
  s.offers = offer(15); me.coins = 20; expect(see('miner')).toContain(`cannot gather stone or ore. ${maker.name} sells one for 15: {"type":"take_offer","offerId":"o1","qty":1}`);
  me.coins = 9; expect(see('miner')).toContain(`cannot gather stone or ore. ${maker.name} sells one for 15, more than you have.`);
  expect(see('baker')).not.toContain('You have no tool');
});
test('who has gathered far more than they sell hears it, with the price they ask; what their own trade needs is no such pile', () => {
  const s = createWorld(1, 11), by = (job: string) => Object.values(s.characters).find(c => c.job === job)!, w = by('woodcutter'), h = by('healer'), told = (id: string) => observe(s, id, { days: [], notes: [], recent: [] });
  createItem(s, { kind: 'character', id: w.id }, 'wood', 4); expect(told(w.id)).not.toContain('unsold');
  createItem(s, { kind: 'character', id: w.id }, 'wood', 300); expect(told(w.id)).toContain('You have 304 wood unsold. Gather no more of it for now: ask less');
  s.offers.o9 = { id: 'o9', by: w.id, side: 'sell', item: 'wood', qty: 5, unitPrice: 14, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 9000 }; createItem(s, { kind: 'offer', id: 'o9' }, 'wood', 5);
  expect(told(w.id)).toContain('You have 309 wood unsold, and ask 14 each.');
  createItem(s, { kind: 'character', id: h.id }, 'herbs', 60); expect(told(h.id)).not.toContain('herbs unsold');
});
test('being asked for something with nothing in return is said plainly to both', () => {
  const s = createWorld(1, 11), by = (job: string) => Object.values(s.characters).find(c => c.job === job)!, m = by('miller'), f = by('farmer'), nil = { item: null, qty: 0, coins: 0 };
  s.proposals.p9 = { id: 'p9', kind: 'trade', from: f.id, to: m.id, give: { ...nil }, want: { ...nil, coins: 24 }, items: [], coins: 0, expiresTick: s.tick + 3000 };
  expect(observe(s, m.id, none)).toContain(`Mira (${f.id}) asks you for 24 coins and gives nothing for it. Accept:`); expect(observe(s, f.id, none)).toContain(`You asked Tobin (${m.id}) for 24 coins and offered nothing for it.`);
});
test('whoever holds enough for a dozen of what they make is told to buy no more of it', () => {
  const s = createWorld(1, 11), by = (job: string) => Object.values(s.characters).find(c => c.job === job)!, told = (job: string) => observe(s, by(job).id, none), hold = (job: string, item: string, n: number) => createItem(s, { kind: 'character', id: by(job).id }, item, n);
  hold('miller', 'grain', 20); expect(told('miller')).not.toContain('Buy and gather no more'); hold('miller', 'grain', 69);
  expect(told('miller')).toContain('You carry 89 grain, enough for 44 flour. Buy and gather no more of it until that is used.');
  hold('cook', 'berries', 45); expect(told('cook')).toContain('You carry 45 berries, enough for 45 meal.'); hold('fisher', 'grain', 89); expect(told('fisher')).not.toContain('enough for');
});
test('whoever is wounded or ill hears of the bed at the healing house while it is free', () => {
  const s = createWorld(1, 11), [a, b] = Object.values(s.characters).filter(c => ['miner', 'woodcutter'].includes(c.job)) as [typeof s.characters[string], typeof s.characters[string]], says = 'The bed at the healing house is free and costs nothing: sleep, and it passes three times as fast.';
  expect(observe(s, a.id, none)).not.toContain(says); a.hurtUntil = s.tick + 9000; expect(observe(s, a.id, none)).toContain(says);
  const h = Object.values(s.buildings).find(x => x.kind === 'healer')!, d = s.rules.buildings.healer!; b.status = 'asleep'; b.pos = { x: h.pos.x, y: h.pos.y + d.h }; expect(observe(s, a.id, none)).not.toContain(says);
});
test('sellers are told how to change a price', () => {
  const s = createWorld(1, 11), c = Object.values(s.characters)[0]!; s.offers.o1 = { id: 'o1', by: c.id, side: 'sell', item: 'grain', qty: 3, unitPrice: 5, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 9000 };
  expect(observe(s, c.id, none)).toContain('Yours: o1 selling 3 grain at 5. Post again at a new price, or take_offer to take it back.');
  expect(retell(s, { tick: 1, type: 'offer_withdrawn', actorId: c.id, data: { item: 'grain', qty: 3 } }, c.id)).toBe('You took back 3 grain from the market.');
});
test('medicine and tools sell slowly, so a few unsold are enough', () => {
  const s = createWorld(1, 11), h = Object.values(s.characters).find(c => c.job === 'healer')!, me = { kind: 'character', id: h.id } as const, told = () => observe(s, h.id, none), have = countItem(s, me, 'medicine');
  createItem(s, me, 'medicine', 3 - have); expect(told()).not.toContain('medicine unsold'); createItem(s, me, 'medicine', 1); expect(told()).toContain('You have 4 medicine unsold'); expect(plenty(s, h, 'medicine')).toBe(4);
  createItem(s, me, 'bread', 5); expect(told()).not.toContain('bread unsold');
  const big = createWorld(1, 25), b = Object.values(big.characters).find(c => c.job === 'healer')!; createItem(big, { kind: 'character', id: b.id }, 'medicine', 5 - countItem(big, { kind: 'character', id: b.id }, 'medicine')); expect(plenty(big, b, 'medicine')).toBe(0);
});
test('the healthy are told when they carry medicine already, the ill are not put off', () => {
  const s = createWorld(1, 11), [c, h] = [Object.values(s.characters).find(x => x.job === 'miner')!, Object.values(s.characters).find(x => x.job === 'healer')!], line = () => observe(s, c.id, none).split('\n').find(l => l.startsWith('For sale') && l.includes('medicine'));
  s.offers.o1 = { id: 'o1', by: h.id, side: 'sell', item: 'medicine', qty: 2, unitPrice: 7, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 9000 };
  expect(line()).not.toContain('already'); createItem(s, { kind: 'character', id: c.id }, 'medicine', 1); expect(line()).toContain(', you carry some already');
  c.hurtUntil = s.tick + 9000; expect(line()).not.toContain('already');
});
test('the rules say that a change of food does more good', () => { expect(lawsText(createWorld(1, 11).rules)).toContain('A change of food feeds a quarter more.'); });
