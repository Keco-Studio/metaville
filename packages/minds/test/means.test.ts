import { expect, test } from 'vitest';
import { createItem, createWorld } from '@metaville/sim';
import { observe } from '../src/observe';
import { thoughtPrompt } from '../src/prompt';
import { readReply } from '../src/reply';

const none = { days: [], notes: [], recent: [] };
const town = () => { const s = createWorld(1, 10), [a, b] = Object.values(s.characters); return { s, a: a!, b: b!, see: () => observe(s, a!.id, none) }; };

test('people are told when they cannot pay for what they are offered', () => {
  const { s, a, b, see } = town(); a.coins = 3;
  s.proposals.p7 = { id: 'p7', kind: 'trade', from: b.id, to: a.id, give: { item: 'grain', qty: 6, coins: 0 }, want: { item: null, qty: 0, coins: 18 }, items: [], coins: 0, expiresTick: s.tick + 900 };
  expect(see()).toContain('You cannot accept: you are short of 15 coins'); expect(see()).not.toContain('"accept":"p7"');
  a.coins = 18; expect(see()).toContain('"accept":"p7"');
});
test('people hear that their goods are piling up, and that they can afford a proper meal', () => {
  const { s, a, b, see } = town(); expect(see()).not.toContain('unsold'); expect(see()).not.toContain('proper food');
  createItem(s, { kind: 'character', id: a.id }, 'medicine', 14); expect(see()).toContain('You have 14 medicine unsold');
  a.coins = 100; a.needs.fed = 55; s.offers.o9 = { id: 'o9', by: b.id, side: 'sell', item: 'meal', qty: 3, unitPrice: 9, expiresTick: s.tick + 900 } as never;
  expect(see()).toContain('proper food'); expect(see()).toContain('{"type":"take_offer","offerId":"o9","qty":1}');
  a.coins = 12; expect(see()).not.toContain('proper food');
});
test('makers hear what their goods cost to make and what they bring', () => {
  const s = createWorld(1, 10), miller = Object.values(s.characters).find(c => c.job === 'miller')!, see = () => observe(s, miller.id, none);
  const sold = (item: string, unitPrice: number) => { s.offers[`x${item}`] = { id: `x${item}`, by: 'c11', side: 'sell', item, qty: 5, unitPrice, items: [], coins: 0, expiresTick: s.tick + 900 } as never; };
  sold('grain', 4); sold('flour', 5);
  expect(see()).toContain('To make 1 flour takes 2 grain, worth about 8 coins. It sells for about 5: you lose 3 on each.');
  sold('grain', 2); expect(see()).toContain('you earn 1 on each');
  delete s.offers.xgrain; delete s.offers.xflour; expect(see()).not.toContain('To make 1 flour');
});
test('people know what is not their trade, and who does it well', () => {
  const s = createWorld(1, 10), by = (job: string) => Object.values(s.characters).find(c => c.job === job)!, inn = Object.values(s.buildings).find(b => b.kind === 'inn')!, fisher = by('fisher'), cook = by('cook');
  for (const c of [fisher, cook]) { c.pos = { ...inn.pos }; createItem(s, { kind: 'character', id: c.id }, 'fish', 1); createItem(s, { kind: 'character', id: c.id }, 'berries', 1); }
  expect(observe(s, fisher.id, none)).toContain(`meal (not your trade: it takes you three times as long as ${cook.name}, who sells it)`); expect(observe(s, cook.id, none)).not.toContain('not your trade');
});
test('a baker without flour hears what is missing, and that their own grain can be ground', () => {
  const s = createWorld(1, 10), baker = Object.values(s.characters).find(c => c.job === 'baker')!, me = { kind: 'character' as const, id: baker.id }, see = () => observe(s, baker.id, none), mill = Object.values(s.buildings).find(b => b.kind === 'mill')!;
  expect(see()).toContain('You cannot make bread now: you are short of 1 flour.'); expect(see()).not.toContain('Make flour first');
  mill.ownerId = null; createItem(s, me, 'grain', 4); expect(see()).toContain(`Make flour first, from the grain you carry: {"type":"craft","recipe":"flour","targetId":"${mill.id}"}`);
  createItem(s, me, 'flour', 1); expect(see()).not.toContain('You cannot make bread');
});
test('sleep is for the night, or for the tired', () => { const s = createWorld(1, 10); expect(JSON.stringify(thoughtPrompt(s, Object.keys(s.characters)[0]!, none, ''))).toContain('from 21:00, or when your energy is under 30'); });
test('people know that there is nobody in town besides the people in town', () => {
  const s = createWorld(1, 10), [a, b] = Object.values(s.characters); const see = () => observe(s, a!.id, none);
  expect(see()).toContain('Nobody else in town is ill or going hungry. There is no fever or cough about.');
  expect(see()).toContain('Only 10 people live here, you among them. None of them has workers, family or guests besides these 10.');
  b!.illUntil = s.tick + 900; expect(see()).toContain(`Ill: ${b!.name}.`); expect(see()).not.toContain('no fever');
});
test('gatherers without a tool hear what one would do for them, if they can afford it', () => {
  const s = createWorld(1, 10), by = (job: string) => Object.values(s.characters).find(c => c.job === job)!, me = by('farmer'), see = () => observe(s, me.id, none), said = 'With a tool you would gather much faster';
  me.coins = 60; expect(see()).not.toContain(said); s.offers.o8 = { id: 'o8', by: by('carpenter').id, side: 'sell', item: 'tool', qty: 2, unitPrice: 14, expiresTick: s.tick + 900 } as never;
  expect(see()).toContain(`${said}: ${by('carpenter').name} sells one for 14: {"type":"take_offer","offerId":"o8","qty":1}`);
  me.coins = 20; expect(see()).not.toContain(said); me.coins = 60; createItem(s, { kind: 'character', id: me.id }, 'tool', 1); expect(see()).not.toContain(said);
  expect(JSON.stringify(thoughtPrompt(s, me.id, none, ''))).toContain('A tool makes all gathering faster');
});
test('the ill hear who sells medicine, and the healer that herbs grow wild', () => {
  const s = createWorld(1, 10), by = (job: string) => Object.values(s.characters).find(c => c.job === job)!, me = by('farmer'), h = by('healer'); me.illUntil = s.tick + 9000; me.coins = 30;
  s.offers.o7 = { id: 'o7', by: h.id, side: 'sell', item: 'medicine', qty: 2, unitPrice: 9, items: [], coins: 0, expiresTick: s.tick + 9000 } as never; createItem(s, { kind: 'offer', id: 'o7' }, 'medicine', 2);
  expect(observe(s, me.id, none)).toContain(`${h.name} sells some for 9: {"type":"take_offer","offerId":"o7","qty":1}`); me.coins = 5; expect(observe(s, me.id, none)).toContain(`${h.name} sells some for 9, more than you have.`);
  h.items = h.items.filter(k => k.item !== 'herbs'); expect(observe(s, h.id, none)).toMatch(/herbs grow wild, free to gather/);
});
test('whoever has plenty hears that their home could be nicer', () => {
  const s = createWorld(1, 10), by = (job: string) => Object.values(s.characters).find(c => c.job === job)!, me = by('fisher'), see = () => observe(s, me.id, none);
  me.coins = 90; expect(see()).not.toContain('furnish'); me.coins = 200; s.offers.o6 = { id: 'o6', by: by('carpenter').id, side: 'sell', item: 'plank', qty: 9, unitPrice: 3, expiresTick: s.tick + 900 } as never;
  expect(see()).toContain(`You could furnish your home with 8 planks`); expect(see()).toContain('"offerId":"o6","qty":8'); createItem(s, { kind: 'character', id: me.id }, 'plank', 8);
  expect(see()).toContain(`{"type":"build","furnishId":"${me.homeId}","piece":0}`); s.buildings[me.homeId!]!.comfort = 3; expect(see()).not.toContain('You could furnish');
  delete s.buildings[me.homeId!]!.comfort; const read = readReply(s, me.id, JSON.stringify({ thought: 'x', actions: [{ type: 'build', furnishId: me.homeId }] })); expect(JSON.stringify(read)).toContain('furnishId');
});
test('the characters are told that bread is made over the fire at home, how far that is and what the way costs', () => {
  const s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0]!; c.pos = { x: 48, y: 44 }; createItem(s, { kind: 'character', id: c.id }, 'grain', 4); const text = () => observe(s, c.id, none);
  expect(text()).toMatch(/bread_by_hand \(over a fire of twigs at home, 33 tiles\): \{"type":"craft"/); s.rules.actions.move = { ...s.rules.actions.move, coins: 1 }; expect(text()).toMatch(/33 tiles, 32 coins for the way\)/);
  s.treasury += c.coins - 31; c.coins = 31; expect(text()).not.toMatch(/bread_by_hand \(/);
});
