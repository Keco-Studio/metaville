import { createItem, createWorld, footprint, makingTicks } from '@metaville/sim';
import { expect, test } from 'vitest';
import { doing, placesOf, characterView, seen } from '../src/view';

test('the page is told who sleeps indoors, and who has a cold', () => {
  const s = createWorld(1, 10), c = Object.values(s.characters)[0]!, home = s.buildings[c.homeId!]!, r = footprint(s.rules, home);
  c.pos = { x: r.x, y: r.y + r.h }; expect(characterView(s, c)).not.toHaveProperty('indoors'); expect(characterView(s, c)).not.toHaveProperty('ill');
  c.status = 'asleep'; c.illUntil = s.tick + 10; expect(characterView(s, c)).toMatchObject({ indoors: home.id, ill: true });
  c.pos = { x: r.x, y: r.y + r.h + 5 }; expect(characterView(s, c)).not.toHaveProperty('indoors');
});

test('the outdoor saw and stack of boards follow the duration of handwork in a wild town', () => {
  const s = createWorld(1, 11, 'wild'), c = Object.values(s.characters).find(x => x.job === 'woodcutter')!;
  const recipe = 'plank_by_hand', duration = makingTicks(s, c, recipe);
  expect(duration).toBeGreaterThan(s.rules.recipes[recipe]!.ticks);
  for (const [remaining, part] of [[.91, 0], [.5, 1], [.25, 2]] as const) {
    c.current = { action: { type: 'craft', recipe, targetId: null }, path: [], phase: 'doing', ticksLeft: Math.ceil(duration * remaining), repaths: 0 };
    expect(characterView(s, c).making).toEqual({ item: 'plank', part });
  }
});

test('the page is told who works indoors, on what, and how far along it is', () => {
  const s = createWorld(1, 10), c = Object.values(s.characters).find(x => x.job === 'cook')!, inn = Object.values(s.buildings).find(b => b.kind === 'inn')!, r = footprint(s.rules, inn), all = s.rules.recipes.meal!.ticks;
  c.pos = { x: r.x, y: r.y + r.h };
  const at = (left: number, phase: 'doing' | 'walking' = 'doing') => { c.current = { action: { type: 'craft', recipe: 'meal', targetId: inn.id }, path: [], phase, ticksLeft: left, repaths: 0 }; return characterView(s, c); };
  expect(at(all, 'walking')).not.toHaveProperty('indoors'); expect(at(all, 'walking')).not.toHaveProperty('making');
  expect(at(all)).toMatchObject({ indoors: inn.id, making: { item: 'meal', part: 0 } });
  expect(at(all / 2).making?.part).toBe(1); expect(at(1).making?.part).toBe(2);
  s.rules.recipes.meal!.building = null; const open = at(1); expect(open).not.toHaveProperty('indoors'); expect(open.making).toMatchObject({ item: 'meal', part: 2 });
});

test('the page is told what a workplace really holds: what its owner has of the things made there and of what they are made of, for sale or not', () => {
  const s = createWorld(1, 10), c = Object.values(s.characters).find(x => x.job === 'cook')!, inn = Object.values(s.buildings).find(b => b.kind === 'inn')!, r = footprint(s.rules, inn);
  c.pos = { x: r.x, y: r.y + r.h }; c.current = { action: { type: 'craft', recipe: 'meal', targetId: inn.id }, path: [], phase: 'doing', ticksLeft: 5, repaths: 0 };
  inn.ownerId = c.id; c.items = []; s.offers = {}; const held = () => placesOf(s).find(b => b.id === inn.id)!.stock; expect(held()).toEqual([]);
  createItem(s, { kind: 'character', id: c.id }, 'meal', 4); createItem(s, { kind: 'character', id: c.id }, 'fish', 2); createItem(s, { kind: 'character', id: c.id }, 'tool', 1); expect(held()).toEqual([{ item: 'fish', qty: 2 }, { item: 'meal', qty: 4 }]);
  s.offers.o1 = { id: 'o1', by: c.id, side: 'sell', item: 'meal', qty: 50, unitPrice: 9 } as never; expect(held()).toContainEqual({ item: 'meal', qty: 54 });
  // Nobody has to be at work for it, and a home shows nothing of the kind.
  c.current = null; expect(held()).toHaveLength(2); expect(placesOf(s).filter(b => b.kind === 'house').every(b => b.stock === undefined)).toBe(true);
});

test('whoever waits at home or at the inn while it rains is shown inside', () => {
  const s = createWorld(1, 10), c = Object.values(s.characters)[0]!, at = (b: { id: string }) => { const r = footprint(s.rules, s.buildings[b.id]!); c.pos = { x: r.x, y: r.y + r.h }; return characterView(s, c); };
  const home = s.buildings[c.homeId!]!, inn = Object.values(s.buildings).find(b => b.kind === 'inn')!, other = Object.values(s.buildings).find(b => b.kind === 'house' && b.id !== home.id)!;
  c.current = { action: { type: 'wait', ticks: 50 }, path: [], phase: 'doing', ticksLeft: 5, repaths: 0 };
  expect(at(home)).not.toHaveProperty('indoors'); expect(at(home).doing).toBe('resting outside their home');
  s.weather = { kind: 'rain', untilTick: 9e6 }; expect(at(home)).toMatchObject({ indoors: home.id, doing: 'waiting for the rain to stop' }); expect(at(inn)).toMatchObject({ indoors: inn.id }); expect(at(other)).not.toHaveProperty('indoors');
  // Whoever thinks for a moment, or has a bite there, stays in for it.
  const was = c.current; c.current = null; c.plan = []; expect(at(home)).toMatchObject({ indoors: home.id, doing: 'pausing' }); c.driver = 'ai'; expect(at(home).doing).toBe('thinking'); c.driver = 'routine'; c.current = was;
  c.current.action = { type: 'eat', item: 'bread' }; expect(at(home)).toMatchObject({ indoors: home.id, doing: 'eating bread' }); c.current.action = { type: 'wait', ticks: 50 };
  s.weather.kind = 'snow'; expect(at(home).doing).toBe('waiting for the snow to stop');
});

test('whoever rests at the inn of an evening is shown inside, though it is dry', () => {
  const s = createWorld(1, 10), c = Object.values(s.characters)[0]!, inn = Object.values(s.buildings).find(b => b.kind === 'inn')!, r = footprint(s.rules, inn); c.pos = { x: r.x, y: r.y + r.h };
  c.current = { action: { type: 'wait', ticks: 50 }, path: [], phase: 'doing', ticksLeft: 5, repaths: 0 };
  s.tick = 12 * 3000; expect(characterView(s, c)).not.toHaveProperty('indoors'); s.tick = 18 * 3000; expect(characterView(s, c)).toMatchObject({ indoors: inn.id, doing: 'spending the evening at the inn' });
});

test('whoever eats at the inn is shown inside it', () => {
  const s = createWorld(1, 10), c = Object.values(s.characters)[0]!, inn = Object.values(s.buildings).find(b => b.kind === 'inn')!, r = footprint(s.rules, inn);
  c.current = { action: { type: 'eat', item: 'meal' }, path: [], phase: 'doing', ticksLeft: 5, repaths: 0 };
  c.pos = { x: r.x, y: r.y + r.h }; expect(characterView(s, c)).toMatchObject({ indoors: inn.id }); expect(characterView(s, c)).not.toHaveProperty('making');
  c.pos = { x: r.x, y: r.y + r.h + 4 }; expect(characterView(s, c)).not.toHaveProperty('indoors');
});
test('a hired hand is shown at the work itself, and asking for work is not yet work', () => {
  const s = createWorld(1, 10), by = (j: string) => Object.values(s.characters).find(x => x.job === j)!, farmer = by('farmer'), baker = by('baker'), hand = by('miner');
  const go = (boss: typeof hand) => { hand.current = { action: { type: 'work_for', employerId: boss.id, wage: 5 }, path: [], phase: 'doing', ticksLeft: 700, repaths: 0 }; return characterView(s, hand); };
  const hire = (boss: typeof hand) => { s.proposals = { p1: { id: 'p1', kind: 'work', from: hand.id, to: boss.id, give: { item: null, qty: 0, coins: 0 }, want: { item: null, qty: 0, coins: 5 }, items: [], coins: 5, expiresTick: s.tick + 9000 } } as never; };
  expect(go(farmer).doing).toBe(`asking ${farmer.name} for work`);
  const field = Object.values(s.nodes).find(n => n.ownerId === farmer.id && n.amount > 0)!; hand.pos = { ...field.pos }; hand.facing = 'up'; hire(farmer);
  expect(go(farmer)).toMatchObject({ doing: `gathering grain for ${farmer.name}`, facing: 'down' });
  for (const n of Object.values(s.nodes)) if (n.ownerId === baker.id) n.ownerId = null;
  const bakery = Object.values(s.buildings).find(b => b.kind === 'bakery')!, r = footprint(s.rules, bakery); bakery.ownerId = baker.id; createItem(s, { kind: 'character', id: baker.id }, 'flour', 4); hand.pos = { x: r.x, y: r.y + r.h }; hire(baker);
  expect(go(baker)).toMatchObject({ doing: `making bread for ${baker.name}`, indoors: bakery.id, making: { item: 'bread', part: 1 } });
});
test('the page is told who lies in the bed at the healing house', () => {
  const s = createWorld(1, 11), c = Object.values(s.characters).find(x => x.job === 'woodcutter')!, b = Object.values(s.buildings).find(x => x.kind === 'healer')!, r = footprint(s.rules, b);
  c.pos = { x: r.x, y: r.y + r.h }; c.status = 'asleep'; c.hurtUntil = s.tick + 9000; expect(characterView(s, c)).toMatchObject({ indoors: b.id, doing: "sleeping in the healer's bed" });
});
test('taking back an offer is not called buying', () => {
  const s = createWorld(1, 11), c = Object.values(s.characters)[0]!; s.offers.o1 = { id: 'o1', by: c.id, side: 'sell', item: 'grain', qty: 3, unitPrice: 5, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 };
  c.current = { action: { type: 'take_offer', offerId: 'o1', qty: 3 }, path: [], phase: 'doing', ticksLeft: 5, repaths: 0 }; expect(characterView(s, c).doing).toBe('taking back grain');
});

test('only a mind is said to think between two things: whoever goes by habit pauses, and whoever is played looks around', () => {
  const s = createWorld(1, 10), c = Object.values(s.characters)[0]!; c.current = null; c.plan = []; expect(characterView(s, c).doing).toBe('pausing'); c.driver = 'ai'; expect(characterView(s, c).doing).toBe('thinking');
  c.driver = 'human'; expect(characterView(s, c).doing).toBe('looking around');
});
test('whoever rests goes on resting: the moment between two rests, or between arriving and sitting down, has no words of its own', () => {
  const s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0]!; s.creatures = {}; s.weather = { kind: 'clear', untilTick: 9e6 }; s.tick = 72000 + 9 * 3000; for (const o of Object.values(s.characters)) { o.driver = 'human'; o.pos = { x: 5, y: 5 }; o.plan = []; o.current = null; } c.driver = 'routine'; c.pos = { ...s.buildings[c.homeId!]!.pos, y: s.buildings[c.homeId!]!.pos.y + 3 };
  c.current = { action: { type: 'wait', ticks: 100 }, path: [], phase: 'doing', ticksLeft: 50, repaths: 0 }; const rest = characterView(s, c).doing; expect(rest).toBe('resting outside their home');
  c.current = null; expect(characterView(s, c).doing).toBe('pausing'); c.plan = [{ type: 'wait', ticks: 100 }]; expect(characterView(s, c).doing).toBe(rest); c.plan = []; c.idle = true; expect(characterView(s, c).doing).toBe(rest);
});
test('a building shows what is for sale in it and whether anybody is there to sell it', () => {
  const s = createWorld(7, 11, 'wild'), a = Object.values(s.characters)[0]!, hut = Object.values(s.buildings)[0]!; s.buildings.b900 = { ...hut, id: 'b900', kind: 'market', ownerId: null, pos: { x: 50, y: 50 } }; const sale = () => placesOf(s).find(b => b.id === 'b900')!.sale;
  expect(sale()).toBeUndefined(); s.offers.o900 = { id: 'o900', by: a.id, side: 'sell', item: 'fish', qty: 2, unitPrice: 3, items: [], coins: 0, postedTick: 0, expiresTick: 9e9, shop: 'b900' }; a.pos = { x: 10, y: 10 }; expect(sale()).toEqual({ wares: 'fish', open: false });
  a.pos = { x: 49, y: 50 }; a.current = { action: { type: 'wait', ticks: 900, shopId: 'b900' }, path: [], phase: 'doing', ticksLeft: 900, repaths: 0 }; expect(sale()).toEqual({ wares: 'fish', open: true }); expect(doing(s, a)).toBe('keeping the market stall');
});
test('two are talking only while both are there and awake', () => {
  const s = createWorld(7, 11, 'wild'), [a, b] = Object.values(s.characters) as [typeof s.characters[string], typeof s.characters[string]]; a.driver = b.driver = 'human'; a.pos = { x: 18, y: 15 }; b.pos = { x: 19, y: 15 }; b.current = null;
  a.current = { action: { type: 'talk', targetId: b.id, text: 'Hi' }, path: [], phase: 'doing', ticksLeft: 9, repaths: 0 }; expect([doing(s, a), characterView(s, a).talks]).toEqual([`talking to ${b.name}`, b.id]);
  b.pos = { x: 25, y: 15 }; expect([doing(s, a), characterView(s, a).talks]).toEqual([`looking for ${b.name}`, undefined]); b.pos = { x: 19, y: 15 }; b.status = 'asleep'; expect(characterView(s, a).talks).toBeUndefined();
});
test('at the inn, too, the moment between two rests has no words of its own, on the card or for the camera', () => {
  const s = createWorld(1, 10), c = Object.values(s.characters)[0]!; s.tick = 18 * 3000; s.weather = { ...s.weather, kind: 'clear' }; s.buildings.inn = { id: 'inn', kind: 'inn', pos: { x: 4, y: 4 }, ownerId: null, condition: 100 }; const r = footprint(s.rules, s.buildings.inn); c.homeId = null; c.pos = { x: r.x, y: r.y + r.h }; c.driver = 'routine'; c.plan = [];
  c.current = { action: { type: 'wait', ticks: 90 }, path: [], phase: 'doing', ticksLeft: 50, repaths: 0 }; expect(characterView(s, c).doing).toBe('spending the evening at the inn');
  c.current = null; expect(characterView(s, c).doing).toBe('pausing'); c.idle = true; expect(characterView(s, c).doing).toBe('spending the evening at the inn'); expect(seen(s, c)).toBe('spending the evening at the inn'); s.weather.kind = 'rain'; expect(characterView(s, c).doing).toBe('waiting for the rain to stop');
  c.driver = 'ai'; expect(characterView(s, c).doing).toBe('thinking'); c.driver = 'human'; expect(characterView(s, c).doing).toBe('looking around'); c.driver = 'routine'; s.weather.kind = 'clear'; c.pos = { x: r.x + 12, y: r.y + 12 }; expect(seen(s, c)).toMatch(/^(resting|keeping|watching)/); expect(seen(s, c)).not.toContain('inn');
});

test('a guest sleeps where they were put to bed, though another inn opens, and nobody sleeps in a ruin', () => {
  const s = createWorld(1, 10), c = Object.values(s.characters)[0]!, inn = Object.values(s.buildings).find(b => b.kind === 'inn')!, healer = { ...inn, id: 'b900', kind: 'healer', pos: { x: 2, y: 2 } }, r = footprint(s.rules, healer); s.buildings = { b900: healer };
  Object.assign(c, { joined: true, lodged: true, status: 'asleep', pos: { x: r.x, y: r.y + r.h } }); expect(characterView(s, c)).toMatchObject({ indoors: 'b900' }); s.buildings = { [inn.id]: inn, b900: healer }; expect(characterView(s, c)).toMatchObject({ indoors: 'b900' });
  healer.condition = 0; expect(characterView(s, c)).not.toHaveProperty('indoors');
});
