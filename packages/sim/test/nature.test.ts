import { TICKS_PER_DAY, TICKS_PER_HOUR, type Input, type Pos, type WorldEvent, type WorldState } from '@metaville/shared';
import { InputSchema } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, createWorld, deserialize, footprint, hashState, isWalkable, pathTo, serialize } from '../src/index';
import { field, plan, run, runToDawn, testWorld } from './helpers';

const send = (s: WorldState, ...inputs: object[]): WorldEvent[] => applyTick(s, inputs as Input[]);
const refused = (ev: WorldEvent[]): string => String(ev.find(e => e.type === 'nature_refused')?.data.reason ?? '');
const market = (s: WorldState) => footprint(s.rules, Object.values(s.buildings).find(b => b.kind === 'market')!);
const open = (side: 'east' | 'south', region = 'forest') => ({ kind: 'open_region', side, region });
/** A tile someone can stand on, reached from the market. */
const reaches = (s: WorldState, p: Pos): boolean => isWalkable(s, p) && pathTo(s, p, market(s), 1) !== null;

test('drought slows regrowth and rain speeds it, and so do the seasons', () => {
  const grown = (weather: string, season = 'summer'): number => {
    const s = testWorld(); s.nodes.n1 = field('n1', 6, 6, 0); s.rules.nodes.field!.max = 100; s.rules.nodes.field!.regrowPerDay = 40;
    send(s, { kind: 'set_weather', weather, hours: 24 }, { kind: 'set_season', season }); runToDawn(s); return s.nodes.n1.amount;
  };
  expect([grown('clear'), grown('rain'), grown('storm'), grown('drought'), grown('snow')]).toEqual([40, 60, 40, 10, 20]);
  expect([grown('clear', 'spring'), grown('clear', 'autumn'), grown('clear', 'winter')]).toEqual([50, 40, 20]);
});
test('weather ends by itself', () => {
  const s = testWorld(), ev = send(s, { kind: 'set_weather', weather: 'storm', hours: 2 });
  expect(ev[0]).toMatchObject({ type: 'weather_changed', data: { weather: 'storm', hours: 2 } });
  run(s, 2 * TICKS_PER_HOUR - 1); expect(s.weather.kind).toBe('storm');
  expect(run(s, 1).map(e => e.type)).toContain('weather_changed'); expect(s.weather.kind).toBe('clear');
});
test('nobody is trapped by weather', () => {
  for (const weather of ['rain', 'storm', 'snow', 'drought']) {
    const s = testWorld(); applyTick(s, [plan('c1', { type: 'move', to: { x: 2, y: 10 } })]); run(s, 5);
    send(s, { kind: 'set_weather', weather, hours: 1 }); let n = 0; while (s.characters.c1!.pos.y !== 10 && n < 100) { run(s, 1); n++; }
    expect(n).toBeLessThan(40);
  }
});
test('a disaster is announced a day before it strikes', () => {
  const s = createWorld(1, 10), ev = send(s, { kind: 'warn_disaster', disaster: 'quake', reason: 'The ground hums.' }), from = s.tick;
  expect(ev.find(e => e.type === 'disaster_warned')!.data).toMatchObject({ disaster: 'quake', reason: 'The ground hums.' });
  expect(Object.values(s.disasters)[0]!.strikesTick).toBe(from + TICKS_PER_DAY);
  expect(refused(send(s, { kind: 'warn_disaster', disaster: 'flood', reason: 'x' }))).toContain('already');
  const day = run(s, TICKS_PER_DAY - 1), struck = day.filter(e => e.type === 'disaster_struck');
  expect(struck).toHaveLength(1); expect(struck[0]!.tick).toBe(from + TICKS_PER_DAY); expect(s.disasters).toEqual({});
  expect(refused(send(s, { kind: 'warn_disaster', disaster: 'flood', reason: 'x' }))).toContain('six days');
});
test('each disaster does what it says, and none destroys goods or coins behind the ledger', () => {
  for (const disaster of ['blight', 'flood', 'wildfire', 'quake']) {
    const s = createWorld(1, 10); send(s, { kind: 'warn_disaster', disaster, reason: 'x' }); const d = Object.values(s.disasters)[0]!;
    s.tick = d.strikesTick - 2; run(s, 1); const was = structuredClone(s); run(s, 1);
    const sum = (x: WorldState, kind: string) => Object.values(x.nodes).filter(n => n.kind === kind).reduce((a, n) => a + n.amount, 0);
    const worn = Object.values(s.buildings).filter(b => b.condition < was.buildings[b.id]!.condition);
    if (disaster === 'blight') expect(sum(s, 'field')).toBeLessThanOrEqual(sum(was, 'field') / 2);
    if (disaster === 'wildfire') { const trees = Object.values(s.nodes).filter(n => n.kind === 'tree'); expect(trees.filter(n => n.amount === 0)).toHaveLength(Math.floor(trees.length / 3)); }
    if (disaster === 'quake') { expect(worn).toHaveLength(Object.keys(s.buildings).length); expect(worn[0]!.condition).toBeCloseTo(was.buildings[worn[0]!.id]!.condition - 25); }
    if (disaster === 'flood') for (const b of worn) expect(b.condition).toBeCloseTo(was.buildings[b.id]!.condition - 40);
    run(s, 3000); expect(audit(s), disaster).toEqual([]);
  }
});
test('a flood reaches only what stands near water', () => {
  const s = testWorld(); s.terrain[0] = 'water';
  s.buildings.b1 = { id: 'b1', kind: 'well', pos: { x: 6, y: 0 }, ownerId: null, condition: 100 }; s.buildings.b2 = { ...s.buildings.b1, id: 'b2', pos: { x: 7, y: 0 } };
  send(s, { kind: 'warn_disaster', disaster: 'flood', reason: 'x' }); s.tick = TICKS_PER_DAY; run(s, 1);
  expect([s.buildings.b1!.condition, s.buildings.b2!.condition]).toEqual([60, 100]);
});
test('new land joins on without moving anything', () => {
  const s = createWorld(1, 10);
  for (const [side, region] of [['east', 'forest'], ['south', 'lake'], ['east', 'hills'], ['south', 'meadow']] as const) {
    const was = structuredClone(s), ev = send(s, open(side, region));
    expect(ev.find(e => e.type === 'region_opened')!.data).toEqual({ side, region });
    expect([s.width - was.width, s.height - was.height]).toEqual(side === 'east' ? [48, 0] : [0, 48]);
    expect(s.terrain).toHaveLength(s.width * s.height);
    const gates: Pos[] = [];
    for (let y = 0; y < was.height; y++) for (let x = 0; x < was.width; x++) if (s.terrain[y * s.width + x] !== was.terrain[y * was.width + x]) gates.push({ x, y });
    // Only the way through the two layers of old wall has changed.
    expect(gates.length).toBeGreaterThanOrEqual(2); expect(gates.length).toBeLessThanOrEqual(6);
    for (const g of gates) { expect(was.terrain[g.y * was.width + g.x]).toBe('wall'); expect(side === 'east' ? g.x : g.y).toBeGreaterThanOrEqual((side === 'east' ? was.width : was.height) - 2); }
    for (const [id, b] of Object.entries(was.buildings)) expect(s.buildings[id]!.pos).toEqual(b.pos);
    for (const [id, n] of Object.entries(was.nodes)) expect(s.nodes[id]!.pos).toEqual(n.pos);
    const added = Object.values(s.nodes).filter(n => !was.nodes[n.id]); expect(added.length).toBeGreaterThan(3);
    for (const n of added) { expect(side === 'east' ? n.pos.x >= was.width : n.pos.y >= was.height).toBe(true); expect(pathTo(s, n.pos, market(s), 1), `${n.kind} in ${region}`).not.toBeNull(); }
    for (let i = 0; i < s.height; i++) for (const e of [0, 1, s.width - 2, s.width - 1]) expect(s.terrain[i * s.width + e]).toBe('wall');
    for (let i = 0; i < s.width; i++) for (const e of [0, 1, s.height - 2, s.height - 1]) expect(s.terrain[e * s.width + i]).toBe('wall');
  }
  expect([s.width, s.height]).toEqual([192, 192]); run(s, 3000); expect(audit(s)).toEqual([]);
});
test('the map stops at 192 by 192', () => {
  const s = createWorld(1, 10); send(s, open('east')); send(s, open('east'));
  expect(refused(send(s, open('east')))).toContain('192'); expect(s.width).toBe(192);
});
test('land that nobody could reach is refused, and nothing changes', () => {
  const s = createWorld(1, 10); for (let y = 0; y < 96; y++) s.terrain[y * 96 + 93] = 'wall'; const was = JSON.stringify(s.terrain);
  expect(refused(send(s, open('east')))).toContain('reach'); expect(s.width).toBe(96); expect(JSON.stringify(s.terrain)).toBe(was);
});
test('creatures and plants are only put on ground that suits them, and nobody is walled in', () => {
  const s = createWorld(1, 10), before = new Set([...Object.keys(s.nodes), ...Object.keys(s.creatures)]), at = (p: Pos) => s.terrain[p.y * s.width + p.x];
  for (let i = 0; i < 10; i++) send(s, { kind: 'place', what: { node: 'tree' }, count: 8 }, { kind: 'place', what: { species: 'pebblit' }, count: 1 }, { kind: 'place', what: { node: 'fishing_spot' }, count: 2 });
  const trees = Object.values(s.nodes).filter(n => n.kind === 'tree' && !before.has(n.id)), spots = Object.values(s.nodes).filter(n => n.kind === 'fishing_spot' && !before.has(n.id));
  expect(trees.length).toBeGreaterThan(20); expect(spots.length).toBeGreaterThan(5);
  for (const n of trees) { expect(at(n.pos)).toBe('forest'); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]] as const) expect(isWalkable(s, { x: n.pos.x + dx, y: n.pos.y + dy })).toBe(true); }
  for (const n of spots) { expect(at(n.pos)).toBe('water'); expect([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => reaches(s, { x: n.pos.x + dx!, y: n.pos.y + dy! }))).toBe(true); }
  for (const a of Object.values(s.creatures).filter(a => !before.has(a.id))) expect(at(a.pos)).toBe('hill');
  for (const c of Object.values(s.characters)) expect(reaches(s, c.pos)).toBe(true);
});
test('what does not exist cannot be placed, and a plant nobody knew finds open ground', () => {
  const s = createWorld(1, 10);
  expect(refused(send(s, { kind: 'place', what: { node: 'constructor' }, count: 1 }))).toContain('constructor');
  expect(refused(send(s, { kind: 'place', what: { species: 'dragon' }, count: 1 }))).toContain('dragon');
  s.rules.nodes.moonflower = { item: 'herbs', max: 4, regrowPerDay: 1, ticks: 60, skill: 'foraging', tool: null };
  const ev = send(s, { kind: 'place', what: { node: 'moonflower' }, count: 3 }); expect(ev[0]).toMatchObject({ type: 'placed', data: { what: 'moonflower', count: 3 } });
  for (const n of Object.values(s.nodes).filter(n => n.kind === 'moonflower')) expect(reaches(s, n.pos)).toBe(true);
  for (const bad of [{ kind: 'place', what: { node: 'tree' }, count: 9 }, { kind: 'set_weather', weather: 'rain', hours: 25 }, { kind: 'open_region', side: 'north', region: 'lake' }]) expect(InputSchema.safeParse(bad).success).toBe(false);
});
test('there is an end to how many creatures there can be', () => {
  const s = createWorld(1, 10); for (let i = 0; i < 12; i++) send(s, { kind: 'place', what: { species: 'mossling' }, count: 8 });
  expect(Object.keys(s.creatures)).toHaveLength(60); expect(refused(send(s, { kind: 'place', what: { species: 'mossling' }, count: 1 }))).toContain('60');
});
test('all of it replays to the same world, also from a save in between', () => {
  const go = (save: boolean): string => {
    let s = createWorld(3, 10);
    send(s, open('south', 'lake'), { kind: 'set_weather', weather: 'snow', hours: 5 }, { kind: 'warn_disaster', disaster: 'wildfire', reason: 'x' }); run(s, 1000);
    if (save) s = deserialize(serialize(s));
    send(s, open('east', 'hills'), { kind: 'place', what: { species: 'reedfin' }, count: 3 }, { kind: 'set_season', season: 'winter' }); run(s, TICKS_PER_DAY); return hashState(s);
  };
  expect(go(true)).toBe(go(false));
});
test('an old saved world gets calm weather', () => {
  const s = createWorld(1, 10) as Partial<WorldState>; delete s.weather; delete s.season; delete s.disasters; delete s.lastDisaster;
  expect(deserialize(serialize(s as WorldState))).toMatchObject({ weather: { kind: 'clear' }, season: 'summer', disasters: {}, lastDisaster: null });
});
