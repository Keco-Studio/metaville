import type { Character } from '@metaville/shared';
import { applyTick, createItem, createWorld, deserialize, greet, routinePlan, serialize, stillSo } from '../src/index';
import { expect, test } from 'vitest';
import { atStall } from './helpers';

function town(land: 'wild' | 'settled' = 'wild') {
  const s = createWorld(7, 11, land), all = Object.values(s.characters), of = (job: string): Character => all.find(c => c.job === job)!, b = Object.values(s.buildings)[0]!; s.creatures = {}; s.nodes = {}; s.offers = {}; s.tick = 9 * 3000; s.weather = { kind: 'clear', untilTick: 9e9 };
  if (land === 'wild') s.buildings.b900 = { ...b, id: 'b900', kind: 'market', ownerId: null, pos: { x: 60, y: 60 }, condition: 100 };
  for (const c of all) { c.driver = 'human'; c.plan = []; c.current = null; c.items = []; c.needs = { fed: 100, energy: 100, health: 100 }; c.pos = { x: 40 + 2 * all.indexOf(c), y: 66 }; if (land === 'wild') createItem(s, { kind: 'character', id: c.id }, 'wood', 6); }
  const purse = (c: Character, n: number): void => { s.ledger.coins += n - c.coins; c.coins = n; }; return { s, of, purse };
}
// Oren had fifteen pies unsold, was told to make no more, and bought flour for six batches; then baked bread of it that sold for less than the flour.
test('a baker buys only for the pies there is still room for, and stops where he is told that he has enough', () => {
  const bakes = (pies: number, bread: number, asking = 1, flour = 0) => { const t = town(), c = t.of('baker'), m = t.of('miller'), f = t.of('forager'), sell = (by: Character, item: string, qty: number, unitPrice: number): void => { const id = `o${900 + t.s.nextId++}`; t.s.offers[id] = { id, by: by.id, side: 'sell', item, qty, unitPrice, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 }; createItem(t.s, { kind: 'offer', id }, item, qty); };
    t.s.buildings.b901 = { ...t.s.buildings.b900!, id: 'b901', kind: 'bakery', ownerId: c.id, pos: { x: 66, y: 60 } }; t.purse(c, 130); c.asking.bread = asking; if (pies) sell(c, 'pie', pies, 11); if (bread) sell(c, 'bread', bread, asking); if (flour) createItem(t.s, { kind: 'character', id: c.id }, 'flour', flour); createItem(t.s, { kind: 'character', id: c.id }, 'berries', 4); sell(m, 'flour', 9, 6); sell(f, 'berries', 20, 1); atStall(t.s, m.id); c.driver = 'routine'; const a = routinePlan(t.s, c.id)[0]!;
    return a.type === 'take_offer' ? [t.s.offers[a.offerId]!.item, a.qty] : a.type === 'craft' ? a.recipe : a.type; };
  expect(bakes(9, 12)).toEqual(['flour', 2]); expect(bakes(11, 12)).toEqual(['flour', 1]); expect(bakes(12, 12)).not.toEqual(expect.arrayContaining(['flour'])); expect(bakes(12, 9)).not.toEqual(expect.arrayContaining(['flour']));
  expect(bakes(9, 0, 1, 2)).toBe('pie'); expect(bakes(9, 0, 9, 2)).toBe('bread');
});
// A law made pies an ornament, and the town went on giving them to the hungry.
test('the town gives the poor something that feeds them, whatever the laws have made of it', () => {
  const given = (feeds: number, holds: boolean, bread = 30): string[] => { const t = town(), poor = t.of('miner'), c = t.of('baker'); t.s.tick = 72_000 + 9 * 3000 - 1; for (const x of Object.values(t.s.characters)) t.purse(x, 50); t.purse(poor, 0); t.s.ledger.coins += 400 - t.s.treasury; t.s.treasury = 400; t.s.rules = { ...t.s.rules, items: { ...t.s.rules.items, pie: { ...t.s.rules.items.pie!, feeds }, bread: { ...t.s.rules.items.bread!, feeds: bread } } };
    for (const [item, unitPrice] of [['pie', 5], ['bread', 8]] as const) { const id = `o${900 + t.s.nextId++}`; t.s.offers[id] = { id, by: c.id, side: 'sell', item, qty: 5, unitPrice, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 }; createItem(t.s, { kind: 'offer', id }, item, 5); } if (holds) createItem(t.s, { kind: 'character', id: poor.id }, 'pie', 1);
    atStall(t.s, t.of('miller').id); return applyTick(t.s, []).filter(e => e.type === 'town_bought' && e.targetId === poor.id).map(e => String(e.data.item)); };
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
    a.current = null; a.plan = [{ type: 'talk', targetId: b.id, text: 'It is a fine day.', ...(driver === 'routine' ? { small: true } : {}) }]; let said = 0; for (let i = 0; i < 300 && !said; i++) said = applyTick(t.s, []).filter(e => e.type === 'talked').length; expect(said).toBe(1); return (b.relationships[a.id] ?? 0) - had; };
  expect([after('routine', false), after('routine', true), after('human', false)]).toEqual([0, 2, 1]);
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
  const t = town(), a = t.of('cook'), b = t.of('fisher'); a.driver = 'routine'; a.pos = { x: 50, y: 66 }; b.pos = { x: 51, y: 66 }; a.plan = [{ type: 'talk', targetId: b.id, text: 'I am selling hot meals at the market, 19 coins apiece.', small: true } as never]; let said = ''; for (let i = 0; i < 300 && !said; i++) for (const e of applyTick(t.s, [])) if (e.type === 'talked') said = String(e.data.text); expect(said).toBe(`Good day, ${b.name}.`);
});
// Nine of ten who were struck in a town of twenty-five had just fled from one beast, and gone to work near another.
test('nobody looks for work in sight of a beast', () => {
  const t = town(), c = t.of('miner'); createItem(t.s, { kind: 'character', id: c.id }, 'tool', 1); c.driver = 'routine'; t.s.terrain = t.s.terrain.map(() => 'grass'); c.pos = { x: 60, y: 40 }; t.s.nodes = { n1: { id: 'n1', kind: 'rock', pos: { x: 60, y: 30 }, amount: 9, ownerId: null }, n2: { id: 'n2', kind: 'rock', pos: { x: 60, y: 62 + 10 }, amount: 9, ownerId: null } } as never;
  const goes = (x: number): unknown => { t.s.creatures = { a1: { id: 'a1', species: 'cragcat', pos: { x, y: 30 }, ownerId: null } }; return (routinePlan(t.s, c.id)[0] as { targetId?: string }).targetId; }; expect(goes(5)).toBe('n1'); expect(goes(72)).toBe('n2'); delete t.s.nodes.n2; expect(goes(72)).toBe('n1'); expect(goes(63)).toBeUndefined();
});

// She stood beside a bush full of berries, among the houses, with a cragcat sixteen tiles off: she went fishing instead, and fell down with the fish in her hand.
test('whoever is starving takes the food at hand, and eats the first of it at once', () => {
  for (const health of [1.4, 1.5, 2.5]) { const s = createWorld(45, 11, 'wild'), m = s.characters.c2!; m.pos = { x: 74, y: 29 }; m.needs = { ...m.needs, fed: 0, health }; m.items = m.items.filter(i => !((s.rules.items[i.item]?.feeds ?? 0) > 0)); s.treasury += m.coins; m.coins = 0; const bush = Object.values(s.nodes).find(n => n.kind === 'berry_bush')!;
    bush.pos = { x: 73, y: 29 }; s.creatures = { a1: { id: 'a1', species: 'cragcat', pos: { x: 57, y: 29 }, ownerId: null } };
    const did: string[] = []; for (let i = 0; i < 2500 && m.status !== 'collapsed' && did.at(-1) !== 'item_eaten'; i++) for (const e of applyTick(s, [])) if (e.actorId === m.id && e.type.startsWith('item_')) did.push(e.type); expect(did, String(health)).toEqual(['item_gathered', 'item_eaten']); expect(m.status).toBe('awake'); }
});
const ruled = (talk: object, a: { coins?: number } = {}) => pairs(({ s }, x, y) => { s.rules = { ...s.rules, actions: { ...s.rules.actions, talk: { ...s.rules.actions.talk, ...talk } } } as never; if (a.coins !== undefined) for (const c of [x, y]) { s.treasury += c.coins - a.coins; c.coins = a.coins; } });
test('small talk keeps to the law: nobody tries what they may not, half a coin is no price, and nobody is woken from their rest to be refused', () => {
  const rich = { cmp: '>=', a: { stat: 'coins', of: 'actor' }, b: 90 }, no = ruled({ requires: rich }, { coins: 40 }); expect(no.out).toEqual([]); expect(no.a.lastError).toBeNull(); expect(no.b.lastError).toBeNull();
  expect(ruled({ requires: rich }, { coins: 95 }).out.length).toBeGreaterThan(0); const half = ruled({ coins: 0.5 }); expect(half.out.length).toBeGreaterThan(0); expect(half.spent).toBe(pairs(() => {}).spent); expect(ruled({ coins: { op: '-', a: 0, b: 1 } }).out.length).toBeGreaterThan(0);
});
test('a price on talking that comes in the middle of a word is paid by whoever meant to speak, and not for small talk', () => {
  const during = (own: boolean) => { const t = town(), a = t.of('miner'), b = t.of('fisher'); for (const c of [a, b]) { c.driver = 'routine'; t.purse(c, 60); } a.pos = { x: 50, y: 66 }; b.pos = { x: 51, y: 66 }; b.current = { action: { type: 'wait', ticks: 900 }, path: [], phase: 'doing', ticksLeft: 900, repaths: 0 };
    let word: ReturnType<typeof greet> = null; for (let k = 0; !word; k++) { t.s.rng.s = k * 7919; word = greet(t.s, a); } if (own) delete (word as { small?: true }).small; a.plan = [word]; for (let i = 0; i < 50 && a.current?.phase !== 'doing'; i++) applyTick(t.s, []); expect(a.current?.action.type).toBe('talk');
    t.s.rules = { ...t.s.rules, actions: { ...t.s.rules.actions, talk: { ...t.s.rules.actions.talk, coins: 1 } } }; const all: string[] = []; for (let i = 0; i < 60 && a.current?.action.type === 'talk'; i++) for (const e of applyTick(t.s, [])) if (e.actorId === a.id) all.push(e.type); return { coins: a.coins, all }; };
  expect(during(false)).toEqual({ coins: 60, all: [] }); expect(during(true)).toMatchObject({ coins: 59, all: ['talked'] });
});
test('an offer that ends this very moment is no longer cried out', () => {
  const says = (left: number): string => { const t = town(), a = t.of('cook'), b = t.of('fisher'), id = `o${t.s.nextId++}`; a.driver = 'routine'; t.s.offers = { [id]: { id, by: a.id, side: 'sell', item: 'meal', qty: 2, unitPrice: 19, items: [], coins: 0, postedTick: t.s.tick, expiresTick: t.s.tick + left } }; createItem(t.s, { kind: 'offer', id }, 'meal', 2); return stillSo(t.s, a, b, 'I am selling hot meals at the market, 19 coins apiece.'); };
  expect(says(1)).toContain('19 coins'); const greeting = `Good day, ${town().of('fisher').name}.`; expect(says(0)).toBe(greeting); expect(says(-1)).toBe(greeting);
});

// She went for the berries among the houses, seventeen tiles off, and fell down with one in her hand. There was a bush beside her, and no beast anywhere near.
test('whoever is starving takes the nearest food that is safe, among the houses or not', () => {
  const s = createWorld(1, 11, 'wild'), m = s.characters.c2!; m.pos = { x: 16, y: 69 }; m.needs = { ...m.needs, fed: 0, health: 0.55 }; m.items = m.items.filter(i => !((s.rules.items[i.item]?.feeds ?? 0) > 0)); s.treasury += m.coins; m.coins = 0; const bush = Object.values(s.nodes).find(n => n.kind === 'berry_bush')!; bush.pos = { x: 17, y: 69 }; s.creatures = {};
  const did: string[] = []; for (let i = 0; i < 1000 && m.status !== 'collapsed' && !did.includes('item_eaten'); i++) for (const e of applyTick(s, [])) if (e.actorId === m.id && e.type.startsWith('item_')) did.push(`${e.type} ${e.targetId ?? ''}`.trim()); expect(did[0]).toBe('item_gathered ' + bush.id); expect(m.status).toBe('awake');
  // With a beast right beside it, that bush is not safe.
  const t = createWorld(1, 11, 'wild'), k = t.characters.c2!; k.pos = { x: 16, y: 69 }; k.needs = { ...k.needs, fed: 0 }; k.items = []; t.treasury += k.coins; k.coins = 0; t.nodes[bush.id]!.pos = bush.pos; t.creatures = { a1: { id: 'a1', species: 'cragcat', pos: { x: 19, y: 69 }, ownerId: null } }; expect(routinePlan(t, 'c2')[0]).not.toMatchObject({ targetId: bush.id });
});
test('an answer given by habit costs nothing when a person takes over in the middle of it, and what they say themselves is paid for, in the very same words too', () => {
  const after = (types: boolean, reload = false) => { const t = town(), a = t.of('miner'), b = t.of('fisher'); for (const c of [a, b]) c.driver = 'routine'; t.purse(a, 1); a.pos = { x: 50, y: 66 }; b.pos = { x: 51, y: 66 }; let word: ReturnType<typeof greet> = null; for (let k = 0; !word; k++) { t.s.rng.s = k * 7919; b.current = { action: { type: 'wait', ticks: 900 }, path: [], phase: 'doing', ticksLeft: 900, repaths: 0 }; word = greet(t.s, a); }
    a.plan = [word]; for (let i = 0; i < 50 && a.current?.phase !== 'doing'; i++) applyTick(t.s, []); expect(a.current?.action.type).toBe('talk'); const s = reload ? deserialize(serialize(t.s)) : t.s, me = s.characters[a.id]!, text = (word as { text: string }).text;
    applyTick(s, [{ kind: 'set_driver', characterId: me.id, driver: 'human' }]); expect(me.current?.action.type).toBe('talk'); s.rules = { ...s.rules, actions: { ...s.rules.actions, talk: { ...s.rules.actions.talk, coins: 1 } } }; const said: unknown[] = [];
    for (let i = 0; i < 90; i++) for (const e of applyTick(s, types && i === 0 ? [{ kind: 'plan', characterId: me.id, actions: [{ type: 'talk', targetId: b.id, text }] }] : [])) if (e.actorId === me.id && (e.type === 'talked' || e.type === 'action_failed')) said.push([e.type, e.data.smalltalk ?? 0]); return { coins: me.coins, said }; };
  for (const reload of [false, true]) { expect(after(false, reload)).toEqual({ coins: 1, said: [] }); expect(after(true, reload)).toEqual({ coins: 0, said: [['talked', 0]] }); }
});
test('small talk makes acquaintances: it takes more than evenings at the inn to be friends', () => {
  const t = town(), a = t.of('miner'), b = t.of('fisher'); t.s.tick = 18 * 3000; t.s.buildings.b904 = { ...t.s.buildings.b900!, id: 'b904', kind: 'inn', ownerId: null, pos: { x: 52, y: 66 } }; for (const c of [a, b]) { c.driver = 'routine'; c.pos = { x: 51, y: 66 }; }
  const next = (had: number): number => { const s = structuredClone(t.s), x = s.characters[a.id]!, y = s.characters[b.id]!; x.relationships[y.id] = had; y.relationships[x.id] = had; y.current = { action: { type: 'wait', ticks: 900 }, path: [], phase: 'doing', ticksLeft: 900, repaths: 0 }; x.plan = [{ type: 'talk', targetId: y.id, text: 'Good evening.', small: true } as never]; for (let i = 0, said = 0; i < 60 && !said; i++) said = applyTick(s, []).filter(e => e.type === 'talked').length; return x.relationships[y.id]! - had; };
  expect([next(0), next(10), next(19), next(20), next(40)]).toEqual([2, 2, 1, 0, 0]);
});

test('whoever deals with somebody day after day gets to like them, once a day and not for every berry, and both do', () => {
  const t = town(), a = t.of('miner'), b = t.of('fisher'); for (const c of [a, b]) { c.driver = 'human'; t.purse(c, 60); c.pos = { x: 50, y: 66 }; }
  atStall(t.s, a.id); const buy = (n: number): number[] => { for (let k = 0; k < n; k++) { const id = `o${t.s.nextId++}`; t.s.offers[id] = { id, by: a.id, side: 'sell', item: 'stone', qty: 1, unitPrice: 1, items: [], coins: 0, postedTick: t.s.tick, expiresTick: t.s.tick + 9000 }; createItem(t.s, { kind: 'offer', id }, 'stone', 1); b.plan.push({ type: 'take_offer', offerId: id, qty: 1 }); } let sold = 0; for (let i = 0; i < 3000 && sold < n; i++) sold += applyTick(t.s, []).filter(e => e.type === 'item_sold' && e.targetId === b.id).length; expect(sold).toBe(n); return [a.relationships[b.id] ?? 0, b.relationships[a.id] ?? 0]; };
  expect(buy(3)).toEqual([1, 1]); t.s.tick += 72_000; expect(buy(2)).toEqual([2, 2]);
});

// "I am selling my old tools tomorrow." A player typed it, gave the reins back, and paid a coin for "Good day, Mira."
test('what a person or an AI began to say is said in their own words, whoever has the reins when it is out', () => {
  for (const [from, to] of [['human', 'routine'], ['ai', 'routine'], ['human', 'ai'], ['human', 'human']] as const) for (const text of ['I am selling my old tools tomorrow.', 'I hope we can meet tomorrow.', 'How are things with you, Sela?']) {
    const t = town(), a = t.of('miner'), b = t.of('fisher'); t.purse(a, 5); a.driver = from; b.driver = 'human'; a.pos = { x: 50, y: 66 }; b.pos = { x: 51, y: 66 }; t.s.rules = { ...t.s.rules, actions: { ...t.s.rules.actions, talk: { ...t.s.rules.actions.talk, coins: 1 } } }; const had = a.relationships[b.id] ?? 0;
    applyTick(t.s, [{ kind: 'plan', characterId: a.id, actions: [{ type: 'talk', targetId: b.id, text }] }]); for (let i = 0; i < 50 && a.current?.phase !== 'doing'; i++) applyTick(t.s, []); if (to !== from) applyTick(t.s, [{ kind: 'set_driver', characterId: a.id, driver: to }]);
    const said: unknown[] = []; for (let i = 0; i < 60 && !said.length; i++) for (const e of applyTick(t.s, [])) if (e.type === 'talked' && e.actorId === a.id) said.push([e.data.text, e.data.smalltalk]); expect(said, `${from} ${to}`).toEqual([[text, undefined]]); expect(a.coins).toBe(4); expect((a.relationships[b.id] ?? 0) - had).toBe(1);
  }
});
test('small talk under way in a town saved by the version before is still small talk', () => {
  const load = (driver: 'routine' | 'human', chat: string) => { const t = town(), a = t.of('miner'), b = t.of('fisher'); a.driver = driver; Object.assign(a, { chat }); a.current = { action: { type: 'talk', targetId: b.id, text: 'It is a fine day.' }, path: [], phase: 'doing', ticksLeft: 5, repaths: 0 }; const c = deserialize(serialize(t.s)).characters[a.id]!; expect(c).not.toHaveProperty('chat'); return (c.current!.action as { small?: true }).small; };
  expect(load('routine', 'It is a fine day.')).toBe(true); expect(load('routine', 'Something else.')).toBeUndefined(); expect(load('human', 'It is a fine day.')).toBeUndefined();
});
test('a loaf passed back and forth makes no friends: what two people trade counts once a day, at the market or from hand to hand', () => {
  for (const goods of [false, true]) { const t = town(), a = t.of('miner'), b = t.of('fisher'); for (const c of [a, b]) { c.driver = 'human'; t.purse(c, 20); c.pos = { x: 50, y: 66 }; createItem(t.s, { kind: 'character', id: c.id }, 'bread', 5); createItem(t.s, { kind: 'character', id: c.id }, 'stone', 5); }
    const swap = (x: Character, y: Character): void => { x.plan = [{ type: 'trade', targetId: y.id, give: { item: 'bread', qty: 1, coins: 0 }, want: goods ? { item: 'stone', qty: 1, coins: 0 } : { item: null, qty: 0, coins: 1 } }]; let id: string | undefined; for (let i = 0; i < 300 && !id; i++) { applyTick(t.s, []); id = Object.values(t.s.proposals).find(p => p.from === x.id)?.id; } y.plan = [{ type: 'trade', accept: id! }]; for (let i = 0; i < 300 && t.s.proposals[id!]; i++) applyTick(t.s, []); expect(t.s.proposals[id!]).toBeUndefined(); };
    const had = [a.relationships[b.id] ?? 0, b.relationships[a.id] ?? 0]; for (let k = 0; k < 6; k++) swap(k % 2 ? a : b, k % 2 ? b : a); const by = goods ? 2 : 1; expect([a.relationships[b.id], b.relationships[a.id]]).toEqual([had[0]! + by, had[1]! + by]); }
});
// She had bread and berries in her bag, went for a remedy thirty-seven steps away, and fell down on the way.
test('whoever is starving eats what they carry before they go for anything better', () => {
  const t = town(), c = t.of('miner'), b = t.of('cook'); c.driver = 'routine'; t.purse(c, 90); c.pos = { x: 10, y: 10 }; c.needs = { fed: 0, energy: 90, health: 0.15 }; c.items = []; const me = { kind: 'character' as const, id: c.id };
  for (const [item, unitPrice] of [['medicine', 10], ['meal', 12]] as const) { const id = `o${t.s.nextId++}`; t.s.offers[id] = { id, by: b.id, side: 'sell', item, qty: 3, unitPrice, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 }; createItem(t.s, { kind: 'offer', id }, item, 3); }
  atStall(t.s, b.id); createItem(t.s, me, 'bread', 1); c.ate = 'bread'; expect(routinePlan(t.s, c.id)).toEqual([{ type: 'eat', item: 'bread' }]); createItem(t.s, me, 'medicine', 1); expect(routinePlan(t.s, c.id)[0]!.type).toBe('eat');
  c.items = c.items.filter(i => i.item === 'bread'); c.needs = { fed: 45, energy: 90, health: 30 }; expect(routinePlan(t.s, c.id)[0]!.type).toBe('take_offer');
});
// The town's only cook had not a coin, so he bought no fish, and waited; the lake was full of them.
test('whoever makes things and cannot pay for what goes into them fetches it', () => {
  const t = town(), c = t.of('cook'); c.driver = 'routine'; c.items = []; t.s.buildings.b905 = { ...t.s.buildings.b900!, id: 'b905', kind: 'inn', ownerId: c.id, pos: { x: 70, y: 66 } }; t.s.offers = {}; t.s.creatures = {}; c.needs = { fed: 90, energy: 90, health: 100 }; for (const [id, kind, x] of [['n901', 'fishing_spot', 74], ['n902', 'berry_bush', 78]] as const) t.s.nodes[id] = { id, kind, pos: { x, y: 70 }, amount: 10 } as never;
  const kind = (coins: number, has: string[]): string | undefined => { t.purse(c, coins); c.items = []; for (const i of has) createItem(t.s, { kind: 'character', id: c.id }, i, 4); const a = routinePlan(t.s, c.id)[0]!; return a.type === 'gather' ? t.s.nodes[a.targetId]!.kind : a.type; };
  expect(kind(0, ['berries'])).toBe('fishing_spot'); expect(kind(0, ['fish'])).toBe('berry_bush'); expect(kind(0, ['fish', 'berries'])).toBe('craft'); expect(kind(300, ['berries'])).not.toBe('fishing_spot');
});
