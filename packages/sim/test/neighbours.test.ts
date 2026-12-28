import type { Character } from '@metaville/shared';
import { applyTick, createItem, createWorld, greet, routinePlan } from '../src/index';
import { expect, test } from 'vitest';

function town(land: 'wild' | 'settled' = 'wild') {
  const s = createWorld(7, 11, land), all = Object.values(s.characters), of = (job: string): Character => all.find(c => c.job === job)!, b = Object.values(s.buildings)[0]!; s.creatures = {}; s.nodes = {}; s.offers = {}; s.tick = 9 * 3000; s.weather = { kind: 'clear', untilTick: 9e9 };
  if (land === 'wild') s.buildings.b900 = { ...b, id: 'b900', kind: 'market', ownerId: null, pos: { x: 60, y: 60 }, condition: 100 };
  for (const c of all) { c.driver = 'human'; c.plan = []; c.current = null; c.items = []; c.needs = { fed: 100, energy: 100, health: 100 }; c.pos = { x: 40 + 2 * all.indexOf(c), y: 66 }; if (land === 'wild') createItem(s, { kind: 'character', id: c.id }, 'wood', 6); }
  const purse = (c: Character, n: number): void => { s.ledger.coins += n - c.coins; c.coins = n; }; return { s, of, purse };
}
// Oren had fifteen pies unsold, was told to make no more, and bought flour for six batches; then baked bread of it that sold for less than the flour.
test('a baker buys only for the pies there is still room for, and stops where he is told that he has enough', () => {
  const bakes = (pies: number, bread: number, asking = 1, flour = 0) => { const t = town(), c = t.of('baker'), m = t.of('miller'), f = t.of('forager'), sell = (by: Character, item: string, qty: number, unitPrice: number): void => { const id = `o${900 + t.s.nextId++}`; t.s.offers[id] = { id, by: by.id, side: 'sell', item, qty, unitPrice, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 }; createItem(t.s, { kind: 'offer', id }, item, qty); };
    t.s.buildings.b901 = { ...t.s.buildings.b900!, id: 'b901', kind: 'bakery', ownerId: c.id, pos: { x: 66, y: 60 } }; t.purse(c, 130); c.asking.bread = asking; if (pies) sell(c, 'pie', pies, 11); if (bread) sell(c, 'bread', bread, asking); if (flour) createItem(t.s, { kind: 'character', id: c.id }, 'flour', flour); createItem(t.s, { kind: 'character', id: c.id }, 'berries', 4); sell(m, 'flour', 9, 6); sell(f, 'berries', 20, 1); c.driver = 'routine'; const a = routinePlan(t.s, c.id)[0]!;
    return a.type === 'take_offer' ? [t.s.offers[a.offerId]!.item, a.qty] : a.type === 'craft' ? a.recipe : a.type; };
  expect(bakes(9, 12)).toEqual(['flour', 2]); expect(bakes(11, 12)).toEqual(['flour', 1]); expect(bakes(12, 12)).not.toEqual(expect.arrayContaining(['flour'])); expect(bakes(12, 9)).not.toEqual(expect.arrayContaining(['flour']));
  expect(bakes(9, 0, 1, 2)).toBe('pie'); expect(bakes(9, 0, 9, 2)).toBe('bread');
});
// A law made pies an ornament, and the town went on giving them to the hungry.
test('the town gives the poor something that feeds them, whatever the laws have made of it', () => {
  const given = (feeds: number, holds: boolean, bread = 30): string[] => { const t = town(), poor = t.of('miner'), c = t.of('baker'); t.s.tick = 72_000 + 9 * 3000 - 1; for (const x of Object.values(t.s.characters)) t.purse(x, 50); t.purse(poor, 0); t.s.ledger.coins += 400 - t.s.treasury; t.s.treasury = 400; t.s.rules = { ...t.s.rules, items: { ...t.s.rules.items, pie: { ...t.s.rules.items.pie!, feeds }, bread: { ...t.s.rules.items.bread!, feeds: bread } } };
    for (const [item, unitPrice] of [['pie', 5], ['bread', 8]] as const) { const id = `o${900 + t.s.nextId++}`; t.s.offers[id] = { id, by: c.id, side: 'sell', item, qty: 5, unitPrice, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 }; createItem(t.s, { kind: 'offer', id }, item, 5); } if (holds) createItem(t.s, { kind: 'character', id: poor.id }, 'pie', 1);
    return applyTick(t.s, []).filter(e => e.type === 'town_bought' && e.targetId === poor.id).map(e => String(e.data.item)); };
  expect(given(40, false)).toEqual(['pie']); expect(given(40, true)).toEqual([]); expect(given(0, false)).toEqual(['bread']); expect(given(0, true)).toEqual(['bread']); expect(given(0, false, 0)).toEqual([]);
});
// People walked over to each other in broad daylight and stood there in silence.
test('by day two people with nothing to do have a word when they meet, and are answered', () => {
  const all = [1, 2, 3, 4, 5, 6].map(k => pairs(({ s }) => { s.rng.s = k * 7919; }, 18_000).out.map(x => x.text)), words = all.flat(); for (const one of all) expect(one.length).toBeGreaterThan(0);
  expect(words.length).toBeGreaterThan(10); expect(words.join(' ')).not.toMatch(/tonight|evening|It was a fine day today|glad to be in here/); expect(all.some(one => one.some((w, i) => w.startsWith('How are things') && /well|Tired|coin|meal/i.test(one[i + 1] ?? '')))).toBe(true);
});
// With a word at every meeting all of them were the best of friends by day twelve, and whom they liked no longer decided any vote.
test('a passing word by day makes nobody a friend; an evening at the inn, or words of their own, do', () => {
  const after = (driver: 'routine' | 'human', inn: boolean): number => { const t = town(), a = t.of('miner'), b = t.of('fisher'); a.pos = { x: 50, y: 66 }; b.pos = { x: 51, y: 66 }; a.driver = driver; if (inn) t.s.tick = 18 * 3000; if (inn) t.s.buildings.b902 = { ...t.s.buildings.b900!, id: 'b902', kind: 'inn', pos: { x: 49, y: 63 } }; const had = b.relationships[a.id] ?? 0;
    a.current = null; a.plan = [{ type: 'talk', targetId: b.id, text: 'It is a fine day.' }]; let said = 0; for (let i = 0; i < 300 && !said; i++) said = applyTick(t.s, []).filter(e => e.type === 'talked').length; expect(said).toBe(1); return (b.relationships[a.id] ?? 0) - had; };
  expect([after('routine', false), after('routine', true), after('human', false)]).toEqual([0, 1, 1]);
});
// A law made a word cost a coin, and in eight days nine of eleven people had talked themselves out of their last one.
const pairs = (change: (t: ReturnType<typeof town>, a: Character, b: Character) => void, ticks = 20_000) => { const t = town(), a = t.of('miner'), b = t.of('fisher'), out: { by: string; text: string; tick: number }[] = []; for (const c of [a, b]) { c.driver = 'routine'; t.purse(c, 60); for (const i of ['fish', 'ore', 'stone', 'bread']) createItem(t.s, { kind: 'character', id: c.id }, i, 3); } a.pos = { x: 50, y: 66 }; b.pos = { x: 51, y: 66 }; for (const id in t.s.buildings) if (t.s.buildings[id]!.kind !== 'market') delete t.s.buildings[id]; change(t, a, b);
  const had = a.coins + b.coins; for (let i = 0; i < ticks; i++) { for (const c of [a, b]) c.needs = { fed: 100, energy: 100, health: 100 }; for (const e of applyTick(t.s, [])) if (e.type === 'talked') out.push({ by: e.actorId!, text: String(e.data.text), tick: e.tick }); } return { out, spent: had - a.coins - b.coins, a, b, s: t.s }; };
test('nobody pays only to pass the time of day, however the law takes the coin, and whoever has something to say may', () => {
  const takes = [{ do: 'transfer_coins', from: 'actor', to: 'treasury', amount: 1 }], free = pairs(() => {}); expect(free.out.length).toBeGreaterThan(1);
  const dear = pairs(({ s }) => { s.rules = { ...s.rules, actions: { ...s.rules.actions, talk: { ...s.rules.actions.talk, coins: 1 } } }; }); expect(dear.out).toEqual([]);
  const levied = pairs(({ s }) => { s.rules = { ...s.rules, actions: { ...s.rules.actions, talk: { ...s.rules.actions.talk, effects: takes } } } as never; }); expect(levied.out).toEqual([]);
  const caught = pairs(({ s }) => { s.rules = { ...s.rules, triggers: [...s.rules.triggers, { id: 'word', on: 'talked', when: true, effects: takes }] } as never; }); expect(caught.out).toEqual([]);
  // Asked how they are, whoever would have to pay for the answer keeps their peace, and goes on resting.
  const t = town(), a = t.of('miner'), b = t.of('fisher'); a.pos = { x: 50, y: 66 }; b.pos = { x: 51, y: 66 }; b.driver = 'routine'; a.driver = 'routine'; t.s.rules = { ...t.s.rules, actions: { ...t.s.rules.actions, talk: { ...t.s.rules.actions.talk, coins: 1 } } }; b.current = { action: { type: 'wait', ticks: 900 }, path: [], phase: 'doing', ticksLeft: 900, repaths: 0 }; a.plan = [{ type: 'talk', targetId: b.id, text: 'How are things with you, Sela?' }]; const coins = [a.coins, b.coins]; for (let i = 0, said = 0; i < 300 && !said; i++) said = applyTick(t.s, []).filter(e => e.type === 'talked').length;
  expect([a.coins, b.coins]).toEqual([coins[0]! - 1, coins[1]]); expect(b.current?.action.type).toBe('wait');
});
test('two people have one exchange when they meet, and not the same one over and over', () => {
  const { out } = pairs(() => {}); const own = (by: string) => out.filter(x => x.by === by); expect(out.length).toBeLessThan(16);
  for (const x of out) expect(out.filter(y => y.text === x.text && y.by === x.by && y !== x && Math.abs(y.tick - x.tick) < 3000), x.text).toEqual([]); void own;
});
test('nobody speaks of an oven, a mill or a sickbed that is not there, wishes a good day at night, or sells what is gone', () => {
  const texts = (job: string, kind: string | null, hour = 9): Set<string> => { const t = town(), a = t.of(job), b = t.of('fisher'); for (const id in t.s.buildings) if (t.s.buildings[id]!.kind !== 'market') delete t.s.buildings[id]; if (kind) t.s.buildings.b903 = { ...t.s.buildings.b900!, id: 'b903', kind, ownerId: a.id, pos: { x: 70, y: 60 } }; t.s.tick = hour * 3000; a.pos = { x: 50, y: 66 }; b.pos = { x: 51, y: 66 }; b.driver = 'routine'; b.current = { action: { type: 'wait', ticks: 900 }, path: [], phase: 'doing', ticksLeft: 900, repaths: 0 }; const out = new Set<string>(); for (let k = 0; k < 400; k++) { t.s.rng.s = k * 7919; const g = greet(t.s, a); if (g?.type === 'talk') out.add(g.text); } return out; };
  for (const [job, kind, word] of [['baker', 'bakery', 'oven'], ['miller', 'mill', 'millstones'], ['healer', 'healer', 'sickbed']] as const) { expect([...texts(job, null)].join(), job).not.toContain(word); expect([...texts(job, kind)].join(), job).toContain(word); }
  expect(texts('miner', null, 4).size).toBe(0); expect(texts('miner', null, 9).size).toBeGreaterThan(3);
  const t = town(), a = t.of('cook'), b = t.of('fisher'); a.driver = 'routine'; a.pos = { x: 50, y: 66 }; b.pos = { x: 51, y: 66 }; a.plan = [{ type: 'talk', targetId: b.id, text: 'I am selling hot meals at the market, 19 coins apiece.' }]; let said = ''; for (let i = 0; i < 300 && !said; i++) for (const e of applyTick(t.s, [])) if (e.type === 'talked') said = String(e.data.text); expect(said).toBe('Good day, Sela.');
});
// Nine of ten who were struck in a town of twenty-five had just fled from one beast, and gone to work near another.
test('nobody looks for work in sight of a beast', () => {
  const t = town(), c = t.of('miner'); createItem(t.s, { kind: 'character', id: c.id }, 'tool', 1); c.driver = 'routine'; t.s.terrain = t.s.terrain.map(() => 'grass'); c.pos = { x: 60, y: 40 }; t.s.nodes = { n1: { id: 'n1', kind: 'rock', pos: { x: 60, y: 30 }, amount: 9, ownerId: null }, n2: { id: 'n2', kind: 'rock', pos: { x: 60, y: 62 + 10 }, amount: 9, ownerId: null } } as never;
  const goes = (x: number): unknown => { t.s.creatures = { a1: { id: 'a1', species: 'cragcat', pos: { x, y: 30 }, ownerId: null } }; return (routinePlan(t.s, c.id)[0] as { targetId?: string }).targetId; }; expect(goes(5)).toBe('n1'); expect(goes(72)).toBe('n2'); delete t.s.nodes.n2; expect(goes(72)).toBe('n1'); expect(goes(63)).toBeUndefined();
});
