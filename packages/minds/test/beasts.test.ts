import { createItem, createWorld } from '@metaville/sim';
import { expect, test } from 'vitest';
import { observe } from '../src/observe';
import { retell } from '../src/memory';
import { townNews } from '../src/news';
import { lawsText } from '../src/laws';

const empty = { days: [], notes: [], recent: [] };
const town = () => { const s = createWorld(1, 11), by = (job: string) => Object.values(s.characters).find(c => c.job === job)!; s.creatures = { a1: { id: 'a1', species: 'tusker', pos: { x: 10, y: 40 }, ownerId: null } }; return { s, by }; };

test('only the hunter hears of beasts far off; anyone is warned of one close by', () => {
  const { s, by } = town(), cook = by('cook'), beast = 'Beast: tusker a1';
  expect(observe(s, by('hunter').id, empty)).toContain(beast); expect(observe(s, cook.id, empty)).not.toContain(beast);
  cook.pos = { x: 12, y: 41 }; expect(observe(s, cook.id, empty)).toContain(`${beast}, 3 tiles, dangerously close`);
});
test('a wound is told to whoever has it, with who sells a remedy, and to the healer', () => {
  const { s, by } = town(), w = by('woodcutter'), h = by('healer'); w.hurtUntil = s.tick + 72_000;
  s.offers.o9 = { id: 'o9', by: h.id, side: 'sell', item: 'medicine', qty: 1, unitPrice: 9, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 9000 }; createItem(s, { kind: 'offer', id: 'o9' }, 'medicine', 1);
  expect(observe(s, w.id, empty)).toMatch(/A beast wounded you\..*Halden sells some for 9: .*"o9"/);
  expect(observe(s, h.id, empty)).toContain(`Wounded by beasts: ${w.name}.`); expect(observe(s, by('cook').id, empty)).not.toContain('A beast wounded you');
});
test('a hunter without a tool hears that they cannot hunt', () => {
  const { s, by } = town(), k = by('hunter'); k.items = k.items.filter(i => i.item !== 'tool');
  expect(observe(s, k.id, empty)).toContain('without one you cannot hunt');
});
test('wounds and hunts are remembered, and reach the world mind', () => {
  const { s, by } = town(), id = by('hunter').id, e = (type: string, data: Record<string, string | number>) => ({ tick: 1, type, actorId: id, data });
  expect(retell(s, e('wounded', { by: 'tusker', hunting: 0 }), id)).toBe('A tusker attacked and wounded you.');
  expect(retell(s, e('hunted', { species: 'tusker', item: 'meat', qty: 3 }), id)).toBe('You hunted down a tusker and got 3 meat.');
  expect(retell(s, e('healed', { by: 'medicine' }), id)).toBe('The medicine healed your wound.');
  expect(townNews(s, [e('wounded', { by: 'cragcat', hunting: 1 })])).toContain('Kell was wounded by a cragcat while hunting it.');
});
test('the rules name the beasts, and only while there are any', () => {
  const { s } = town(); expect(lawsText(s.rules)).toContain('Beasts wound whoever lingers beside them: tusker (forest), cragcat (hill).'); expect(lawsText(s.rules)).not.toContain('tusker likes');
  delete s.rules.species.tusker; delete s.rules.species.cragcat; expect(lawsText(s.rules)).not.toContain('Beasts');
});
test('a hunter hears that the wild is empty, and when the beasts come back', () => {
  const s = createWorld(1, 11), h = Object.values(s.characters).find(c => c.job === 'hunter')!, w = Object.values(s.characters).find(c => c.job === 'fisher')!, says = 'No beast is left in the wild. A few come back each dawn: do something else until then.', see = (id: string) => observe(s, id, { days: [], notes: [], recent: [] });
  expect(see(h.id)).not.toContain(says); for (const a of Object.values(s.creatures)) if (s.rules.species[a.species]!.fierce) delete s.creatures[a.id];
  expect(see(h.id)).toContain(says); expect(see(w.id)).not.toContain(says);
});
test('a wounded hunter is told what another wound would do', () => {
  const s = createWorld(1, 11, 'wild'), h = Object.values(s.characters).find(c => c.job === 'hunter')!, says = 'Hunting is dangerous now: another wound could make you collapse.';
  expect(observe(s, h.id, empty)).not.toContain(says); h.hurtUntil = s.tick + 9000; h.needs.health = 90; expect(observe(s, h.id, empty)).not.toContain(says);
  h.needs.health = 15; expect(observe(s, h.id, empty)).toContain(says); delete h.hurtUntil; expect(observe(s, h.id, empty)).toContain(says);
  const cook = Object.values(s.characters).find(c => c.job === 'cook')!; cook.needs.health = 15; expect(observe(s, cook.id, empty)).not.toContain(says);
});
