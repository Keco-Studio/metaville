import * as fc from 'fast-check';
import { InputSchema, type WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { plainWords, quoted, readReply, readSummary } from '../src/index';
import { createItem } from '@metaville/sim';
import { field, marketWorld } from '../../sim/test/helpers';

function world(): WorldState {
  const s = marketWorld();
  s.nodes.n1 = field('n1', 2, 5, 5);
  s.buildings.b2 = { id: 'b2', kind: 'bakery', pos: { x: 1, y: 8 }, ownerId: 'c2', condition: 100 };
  s.buildings.b3 = { id: 'b3', kind: 'bakery', pos: { x: 6, y: 9 }, ownerId: 'c1', condition: 100 };
  for (const item of ['bread', 'flour']) createItem(s, { kind: 'character', id: 'c1' }, item, 5);
  return s;
}
const read = (x: unknown, s = world()) => readReply(s, 'c1', typeof x === 'string' ? x : JSON.stringify(x));

test('a good answer becomes a plan', () => {
  const actions = [{ type: 'gather', targetId: 'n1' }, { type: 'talk', targetId: 'c2', text: 'Hello' }];
  expect(read({ thought: 'Grain first.', actions })).toEqual({ ok: true, thought: 'Grain first.', actions });
});
test('small slips are forgiven', () => {
  const eat = { type: 'eat', item: 'bread' };
  expect(read('Here you go:\n```json\n{"thought":"x","actions":[{"type":"sleep"}]}\n```')).toEqual({ ok: true, thought: 'x', actions: [{ type: 'sleep' }] });
  expect(read({ thought: 'x', actions: [{ type: 'craft', recipe: 'bread' }] })).toMatchObject({ actions: [{ type: 'craft', recipe: 'bread', targetId: 'b3' }] });
  expect(read({ thought: 'x', actions: Array(7).fill(eat) })).toMatchObject({ actions: Array(5).fill(eat) });
  const long = read({ thought: 'y'.repeat(300), actions: [{ ...eat, mood: 'glad' }, { type: 'talk', targetId: 'c2', text: `a\nb${'z'.repeat(300)}` }], extra: 1 });
  expect(long).toMatchObject({ ok: true, thought: 'y'.repeat(200) });
  if (!long.ok) throw new Error();
  expect(long.actions[0]).toEqual(eat);
  expect(long.actions[1]).toMatchObject({ text: `a b${'z'.repeat(197)}` });
  expect(read({ thought: 'x', actions: [{ type: 'trade', targetId: 'c2', give: { item: 'bread', qty: 1 }, want: { coins: 5 } }] }))
    .toMatchObject({ actions: [{ give: { item: 'bread', qty: 1, coins: 0 }, want: { item: null, qty: 0, coins: 5 } }] });
  expect(read({ actions: [eat] })).toEqual({ ok: true, thought: '', actions: [eat] });
});
test.each([
  ['not json', 'not valid json'],
  ['[1]', 'not valid json'],
  ['{"thought":"x","actions":[]}', 'at least one action'],
  ['{"thought":"x"}', 'at least one action'],
  ['{"thought":"x","actions":[{"type":"fly"}]}', 'actions.0: there is no action "fly"'],
  ['{"thought":"x","actions":["eat"]}', 'actions.0'],
  ['{"thought":"x","actions":[{"type":"eat"}]}', 'actions.0 (eat): item'],
  ['{"thought":"x","actions":[{"type":"eat","item":"cake"}]}', 'actions.0 (eat): there is no "cake"'],
  ['{"thought":"x","actions":[{"type":"gather","targetId":"n9999"}]}', 'actions.0 (gather): there is no "n9999"'],
  ['{"thought":"x","actions":[{"type":"gather","targetId":"constructor"}]}', 'actions.0 (gather): there is no "constructor"'],
  ['{"thought":"x","actions":[{"type":"sleep"},{"type":"talk","targetId":"b2","text":"hi"}]}', 'actions.1 (talk): there is no "b2"'],
  ['{"thought":"x","actions":[{"type":"trade","accept":"p1"}]}', 'actions.0 (trade): there is no "p1"'],
  ['{"thought":"x","actions":[{"type":"petition","lawId":"l1","stance":"for","text":"x"}]}', 'actions.0 (petition): there is no "l1"'],
])('%s is refused with a reason the AI can act on', (text, why) => {
  const r = read(text); expect(r.ok).toBe(false); expect(r).toMatchObject({ why: expect.stringContaining(why) });
});
test('text is cut between characters, never through one', () => {
  const r = read({ thought: `${'a'.repeat(199)}🍞`, actions: [{ type: 'talk', targetId: 'c2', text: `${'b'.repeat(199)}🍞` }] });
  expect(r).toMatchObject({ thought: 'a'.repeat(199), actions: [{ text: 'b'.repeat(199) }] });
  expect(quoted(`${'c'.repeat(199)}🍞`)).toBe('c'.repeat(199)); expect(quoted('x\ud83dy 🍞')).toBe('xy 🍞');
});
test('an action the laws forbid is refused', () => {
  const s = world(); s.rules.actions.talk.enabled = false;
  expect(read({ actions: [{ type: 'talk', targetId: 'c2', text: 'hi' }] }, s)).toEqual({ ok: false, why: 'actions.0 (talk): not allowed by the laws.' });
});
test('a random answer never throws, and whatever passes is a plan the world takes', () => {
  const s = world(), word = fc.constantFrom('eat', 'talk', 'trade', 'build', 'craft', 'move', 'wait', 'c2', 'n1', 'b2', 'bread', 'constructor', '__proto__', 'treasury');
  const action = fc.dictionary(fc.constantFrom('type', 'item', 'targetId', 'text', 'give', 'want', 'accept', 'qty', 'to', 'ticks', 'recipe', 'at', 'kind', 'repairId'), fc.oneof(word, fc.jsonValue()));
  for (const arb of [fc.string(), fc.jsonValue().map(x => JSON.stringify(x)), fc.array(action).map(actions => JSON.stringify({ thought: 'x', actions }))])
    fc.assert(fc.property(arb, text => {
      const r = readReply(s, 'c1', text);
      if (r.ok) expect(InputSchema.safeParse({ kind: 'plan', characterId: 'c1', actions: r.actions, ...(r.thought ? { thought: r.thought } : {}) }).success).toBe(true);
      readSummary(s, 'c1', text);
    }), { numRuns: 500 });
});
test('a summary keeps notes only on people who exist, and never on oneself', () => {
  const notes = [{ about: 'c2', text: 'Fair.' }, { about: 'c99', text: 'Ghost.' }, { about: 'c1', text: 'Me.' }, { about: 'c3', text: 'q'.repeat(300) }, { about: 'c2', text: '' }, 5];
  expect(readSummary(world(), 'c1', JSON.stringify({ summary: 's'.repeat(900), notes }))).toEqual({ summary: 's'.repeat(400), notes: [{ about: 'c2', text: 'Fair.' }, { about: 'c3', text: 'q'.repeat(160) }] });
  expect(readSummary(world(), 'c1', '{"summary":"Fine."}')).toEqual({ summary: 'Fine.', notes: [] });
  for (const bad of ['', '{}', '{"summary":"  "}', 'null']) expect(readSummary(world(), 'c1', bad)).toBeNull();
});

test('what people say and think has names in it instead of ids', () => {
  const s = marketWorld(); s.characters.c2!.name = 'Oren'; s.characters.c3!.name = 'Petra';
  const add = (id: string, kind: string, ownerId: string | null): void => { s.buildings[id] = { id, kind, pos: { x: 0, y: 0 }, ownerId, condition: 100 }; };
  add('b25', 'bakery', 'c2'); add('b3', 'house', 'c1'); add('b4', 'house', 'c3'); s.nodes.n1 = { id: 'n1', kind: 'berry_bush', pos: { x: 5, y: 5 }, amount: 1, ownerId: null };
  const say = (text: string): string => plainWords(s, 'c1', text);
  expect(say('Bring it to b25 tonight.')).toBe('Bring it to the bakery tonight.');
  expect(say("Oren's bakery b25, then b3 or b4.")).toBe("Oren's bakery, then my house or Petra's house.");
  expect(say('Ask Oren (c2) or c3 about n1.')).toBe('Ask Oren or Petra about the berry bush.');
  expect(say('Row b99 and 5 bread at 3.')).toBe('Row b99 and 5 bread at 3.');
  const r = readReply(s, 'c1', JSON.stringify({ thought: 'Off to b25', actions: [{ type: 'talk', targetId: 'c2', text: 'Meet me at b1' }] }));
  expect(r).toMatchObject({ ok: true, thought: 'Off to the bakery', actions: [{ targetId: 'c2', text: 'Meet me at the market' }] });
});
test('nobody goes to bed in the early evening unless they are tired or ill', () => {
  const s = world(), c = s.characters.c1!, eat = { type: 'eat', item: 'bread' }, both = { thought: 'x', actions: [eat, { type: 'sleep' }] }, bed = { thought: 'x', actions: [{ type: 'sleep' }] };
  s.tick = 18 * 3000; c.needs.energy = 60; delete c.illUntil;
  expect(read(both, s)).toEqual({ ok: true, thought: 'x', actions: [eat] }); expect(read(bed, s)).toMatchObject({ ok: false, why: expect.stringContaining('not tired') });
  c.needs.energy = 29; expect(read(both, s)).toMatchObject({ actions: [eat, { type: 'sleep' }] });
  c.needs.energy = 60; c.illUntil = s.tick + 9000; expect(read(bed, s)).toMatchObject({ ok: true }); delete c.illUntil;
  for (const h of [20, 23, 4]) { s.tick = h * 3000; expect(read(both, s)).toMatchObject({ actions: [eat, { type: 'sleep' }] }); }
});
test('nobody makes more of what they have a dozen of unsold', () => {
  const s = world(), c = s.characters.c1!, eat = { type: 'eat', item: 'bread' }, bake = { type: 'craft', recipe: 'bread', targetId: 'b3' }, plan = { thought: 'x', actions: [bake, eat] };
  s.tick = 30_000; c.items = []; createItem(s, { kind: 'character', id: 'c1' }, 'flour', 9); createItem(s, { kind: 'character', id: 'c1' }, 'bread', 11);
  expect(read(plan, s)).toMatchObject({ actions: [bake, eat] });
  createItem(s, { kind: 'character', id: 'c1' }, 'bread', 1); expect(read(plan, s)).toMatchObject({ ok: true, actions: [eat] });
  expect(read({ thought: 'x', actions: [bake] }, s)).toMatchObject({ ok: false, why: expect.stringContaining('12 bread unsold') });
});
test('nobody plans to work in a workshop that is not theirs to use', () => {
  const s = world(), eat = { type: 'eat', item: 'bread' }, bake = { type: 'craft', recipe: 'bread', targetId: 'b2' }, name = s.characters.c2!.name;
  // There is no bread to eat but what they meant to bake there.
  s.tick = 30_000; s.characters.c1!.items = []; expect(read({ thought: 'x', actions: [bake, eat] }, s)).toMatchObject({ ok: false, why: expect.stringContaining(`Only ${name} may use`) });
  createItem(s, { kind: 'character', id: 'c1' }, 'bread', 1); expect(read({ thought: 'x', actions: [bake, eat] }, s)).toMatchObject({ ok: true, actions: [eat] });
  expect(read({ thought: 'x', actions: [bake] }, s)).toMatchObject({ ok: false, why: expect.stringContaining(`Only ${name} may use`) });
  createItem(s, { kind: 'character', id: 'c1' }, 'flour', 5); expect(read({ thought: 'x', actions: [{ ...bake, targetId: 'b3' }] }, s)).toMatchObject({ ok: true });
});
test('nobody plans to hand over coins they do not have, or to say they did', () => {
  const s = world(), pay = { type: 'trade', targetId: 'c2', give: { item: null, qty: 0, coins: 5 }, want: { item: null, qty: 0, coins: 0 } }, say = { type: 'talk', targetId: 'c2', text: 'Five coins, as promised.' };
  s.characters.c1!.coins = 3;
  expect(read({ thought: 'x', actions: [say, pay] }, s)).toMatchObject({ ok: false, why: expect.stringContaining(`You have 3 coins and cannot give ${s.characters.c2!.name} 5`) });
  s.characters.c1!.coins = 5; expect(read({ thought: 'x', actions: [say, pay] }, s)).toMatchObject({ ok: true, actions: [say, pay] });
  expect(read({ thought: 'x', actions: [pay, pay] }, s)).toMatchObject({ ok: false });
});
