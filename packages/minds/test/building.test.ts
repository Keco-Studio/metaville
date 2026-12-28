import type { WorldState } from '@metaville/shared';
import { applyTick, createWorld, optionsFor, placeFor } from '@metaville/sim';
import { expect, test } from 'vitest';
import { readReply, retell, thoughtPrompt } from '../src/index';
import { give } from '../../sim/test/helpers';

const town = (start: 'wild' | 'settled' = 'wild') => { const s = createWorld(1, 11, start); for (const c of Object.values(s.characters)) c.driver = 'human'; return { s, by: (job: string) => Object.values(s.characters).find(c => c.job === job)! }; };
const told = (s: WorldState, id: string): string => thoughtPrompt(s, id, { days: [], notes: [], recent: [] }, 'x').at(-1)!.content;
/** Every action written out in what someone is told about building. */
const offered = (text: string): unknown[] => [...text.matchAll(/\{"type":"build".*?\}(?=[^,}]|$)/gm)].map(m => JSON.parse(m[0]) as unknown);
const reply = (s: WorldState, id: string, ...actions: unknown[]) => readReply(s, id, JSON.stringify({ thought: 'To work.', actions }));

test('who has a reason to build is told so, and nobody else', () => {
  const { s, by } = town(), miner = by('miner'); expect(told(s, miner.id)).not.toContain('reason to build');
  miner.troubles = { rough_night: 8 }; const t = told(s, miner.id); expect(t).toContain('You have a reason to build a house: 8 bad nights in a hut');
  const [mark] = offered(t); expect(mark).toMatchObject({ type: 'build', kind: 'house' }); expect(reply(s, miner.id, mark)).toMatchObject({ ok: true, actions: [mark] });
});
test('who is building is told what is missing, who can build, and what to do next', () => {
  const { s, by } = town(), miner = by('miner'), carpenter = by('carpenter'); s.buildings.b900 = { id: 'b900', kind: 'house', pos: { x: 48, y: 47 }, ownerId: miner.id, condition: 100, site: { step: 0, has: { plank: 4 } } };
  let t = told(s, miner.id); expect(t).toMatch(/Your house \(b900\): 0 of 5 steps done.*still needs.*6 plank/); expect(offered(t)).not.toContainEqual({ type: 'build', siteId: 'b900' });
  give(s, miner.id, 'plank', 10); expect(offered(told(s, miner.id))).toContainEqual({ type: 'build', siteId: 'b900' });
  s.buildings.b900.site!.has = { ...s.rules.buildings.house!.cost }; t = told(s, miner.id); expect(t).toContain('You have not learned to build'); expect(t).toContain(`${carpenter.name} (${carpenter.id})`);
  const ask = { type: 'build', siteId: 'b900', inviteId: carpenter.id }; expect(offered(t)).toContainEqual(ask); expect(reply(s, miner.id, ask)).toMatchObject({ ok: true, actions: [ask] });
  s.buildings.b900.site!.builder = carpenter.id; expect(told(s, miner.id)).toMatch(new RegExp(`${carpenter.name} is to build it.*beside.*learn`));
  s.treasury += miner.coins - 3; miner.coins = 3; expect(told(s, miner.id)).toContain('You cannot pay them: each step costs 4 coins and you have 3'); expect(told(s, carpenter.id)).toContain(`${miner.name} cannot pay you now`); s.treasury -= 40; miner.coins = 43;
  t = told(s, carpenter.id); expect(t).toMatch(new RegExp(`${miner.name}'s house \\(b900\\).*${miner.name} asked you.*4 coins`)); expect(offered(t)).toContainEqual({ type: 'build', siteId: 'b900' });
  expect(told(s, by('baker').id)).not.toContain('b900');
  s.rules.values['work.public_wage'] = 4.5; expect(told(s, carpenter.id)).toContain('for 4 coins a step'); expect(told(s, carpenter.id)).not.toContain('4.5');
});
test('a site is no place to go to yet, a hut is somebody\'s home, and there is no inn to meet at before there is one', () => {
  const { s, by } = town(), c = by('baker'); s.buildings.b900 = { id: 'b900', kind: 'market', pos: { x: 48, y: 47 }, ownerId: c.id, condition: 100, site: { step: 2, has: {} } }; s.tick = 18 * 3000;
  const t = told(s, by('miner').id); expect(t).not.toContain('meet at the inn'); expect(t.split('## Places in town')[1]?.split('##')[0] ?? '').not.toMatch(/hut|market/); expect(t).toMatch(/The market \(b900\): 2 of 5 steps/);
});
test('they are told which places have a beast beside them, and the safe ones come first', () => {
  const { s, by } = town('settled'), c = by('miner'), veins = () => told(s, c.id).split('\n').filter(l => l.startsWith('ore_vein ')); for (const id in s.creatures) delete s.creatures[id];
  const [first] = veins(), id = first!.match(/n\d+/)![0]; expect(first).not.toContain('beside it');
  const species = Object.entries(s.rules.species).find(([, k]) => k.fierce)![0]; s.creatures.a900 = { id: 'a900', species, pos: { ...s.nodes[id]!.pos }, ownerId: null };
  const now = veins(); expect(now).toHaveLength(2); expect(now[0]).not.toContain(id); expect(now[0]).not.toContain('beside it');
  for (const n of Object.values(s.nodes)) if (n.kind === 'ore_vein' && n.id !== id) n.amount = 0; expect(veins()).toEqual([expect.stringMatching(new RegExp(`${id}.*a ${species.replaceAll('_', ' ')} is beside it`))]);
});
test('what happens while building is remembered in words', () => {
  const { s, by } = town(), miner = by('miner'), carpenter = by('carpenter'); s.buildings.b900 = { id: 'b900', kind: 'house', pos: { x: 48, y: 47 }, ownerId: miner.id, condition: 100, site: { step: 0, has: {} } };
  const e = (type: string, a: string, b: string | undefined, data: object) => ({ tick: s.tick, type, actorId: a, ...(b ? { targetId: b } : {}), data }) as never;
  expect(retell(s, e('builder_invited', miner.id, carpenter.id, { kind: 'house' }), carpenter.id)).toBe(`${miner.name} asked you to come and build their house.`);
  expect(retell(s, { type: 'new_trade', tick: 1, actorId: miner.id, data: { from: 'miner', to: 'healer' } } as never, miner.id)).toBe('You gave up being a miner and took up the trade of a healer.'); expect(retell(s, { type: 'new_trade', tick: 1, actorId: miner.id, data: { from: 'miner', to: 'healer' } } as never, carpenter.id)).toBeNull();
  expect(retell(s, e('learned_building', miner.id, carpenter.id, {}), miner.id)).toBe(`You learned to build from ${carpenter.name}.`);
  expect(retell(s, e('site_marked', miner.id, 'b900', { kind: 'house', why: '3 bad nights in a hut' }), miner.id)).toBe('You marked out ground for a house: 3 bad nights in a hut.');
  expect(retell(s, e('site_worked', miner.id, 'b900', { kind: 'house', step: 1, brought: 5, stepped: 0 }), miner.id)).toBe('You brought 5 things for the house.');
  expect(retell(s, e('site_worked', miner.id, 'b900', { kind: 'house', step: 2, brought: 0, stepped: 1 }), miner.id)).toBe('You built on at the house: step 2 of 5.');
});
test('in a settled town a building goes up in steps too', () => {
  const { s, by } = town('settled'), c = by('carpenter'), rules = thoughtPrompt(s, c.id, { days: [], notes: [], recent: [] }, 'x')[0]!.content;
  expect(rules).toMatch(/5 steps/); expect(rules).toContain('"siteId"'); expect(rules).toContain('"inviteId"');
  expect(reply(s, c.id, { type: 'build', kind: 'house', at: placeFor(s, c, 'house')!, why: 'c1 needs room' })).toMatchObject({ ok: true });
});

test('somebody with a mind of their own hears of a place that stands empty, can bid for it, and the owner is told and can sell it', () => {
  const { s, by } = town(), miller = by('miller'), miner = by('miner'), baker = by('baker'); s.tick += 72_000 * 9; const at = { ...miller.pos }; miner.pos = { ...at, x: at.x + 1 };
  s.buildings.b900 = { id: 'b900', kind: 'house', pos: { x: 30, y: 30 }, ownerId: baker.id, condition: 100 }; baker.homeId = 'b900'; s.buildings.b901 = { id: 'b901', kind: 'bakery', pos: { x: 40, y: 30 }, ownerId: miller.id, condition: 50 };
  baker.late = { at: 0, for: 'bread' }; baker.pos = { ...at, x: at.x + 2 }; const bid = { type: 'trade', buildingId: 'b901', coins: 10 };
  expect(told(s, baker.id)).toContain(`${miller.name} no longer uses theirs (b901) and may sell it: ${JSON.stringify(bid)}`); expect(told(s, miner.id)).not.toContain('no longer uses'); expect(optionsFor(s, baker.id).map(o => o.label)).toContain(`Offer ${miller.name} 10 coins for the bakery they no longer use`);
  const r = reply(s, baker.id, bid); expect(r).toMatchObject({ ok: true, actions: [bid] }); expect(JSON.stringify(reply(s, baker.id, { ...bid, buildingId: 'b777' }))).toContain('b777');
  const before = baker.coins, heard = []; for (let i = 0; i < 200; i++) heard.push(...applyTick(s, i === 0 ? [{ kind: 'plan', characterId: baker.id, actions: [bid as never] }] : []));
  const [p] = Object.values(s.proposals); expect(told(s, miller.id)).toContain(`${baker.name} (${baker.id}) offers 10 coins for your bakery (b901). It would be theirs from then on. Accept: {"type":"trade","accept":"${p!.id}"}`); expect(told(s, baker.id)).toContain(`You offered ${miller.name} (${miller.id}) 10 coins for the bakery (b901).`);
  const sale = optionsFor(s, miller.id).find(o => 'accept' in o.action)!; expect(sale.label).toBe(`Sell ${baker.name} your bakery at ${s.buildings.b901!.pos.x}, ${s.buildings.b901!.pos.y} for 10 coins`); expect(sale.needs).toBe('sure');
  const free = s.rules; s.rules = { ...free, actions: { ...free.actions, trade: { ...free.actions.trade, coins: 13 } } }; expect(told(s, miller.id)).toContain('It would be theirs from then on. The town takes 13 for it, so you would lose 3. Accept:'); s.rules = free;
  for (let i = 0; i < 200; i++) heard.push(...applyTick(s, i === 0 ? [{ kind: 'plan', characterId: miller.id, actions: [{ type: 'trade', accept: p!.id }] }] : [])); expect(s.buildings.b901!.ownerId).toBe(baker.id); expect(baker.coins).toBe(before - 10);
  const words = heard.flatMap(e => (['trade_proposed', 'place_sold'].includes(e.type) ? [retell(s, e, miller.id), retell(s, e, baker.id)] : [])); expect(words).toEqual([`${baker.name} offered you 10 coins for your bakery.`, `You offered ${miller.name} 10 coins for their bakery.`, `You sold your bakery to ${baker.name} for 10 coins.`, `You bought the bakery of ${miller.name} for 10 coins.`]);
});
