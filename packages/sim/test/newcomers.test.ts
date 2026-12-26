import { InputSchema, TICKS_PER_DAY, type Input, type WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { MOST_JOINED, applyTick, audit, cloneState, countItem, createWorld, deserialize, foldName, hashState, serialize } from '../src/index';
import { C, field, give, marketWorld, plan, run, runToDawn } from './helpers';

type Arrive = Extract<Input, { kind: 'arrive' }>;
const newcomer = (characterId: string, o: Partial<Arrive> = {}): Arrive => ({ kind: 'arrive', characterId, grant: { kit: true, coinLimit: 50 }, name: `Guest ${characterId.replace(/\d/g, d => 'abcdefghij'[Number(d)]!)}`, look: { hair: '#112233', shirt: '#445566' }, personality: 'Curious about everything in town', goals: ['Learn a trade'], job: 'farmer', ...o });
/** The market world with an inn and some coins in the treasury. */
function innWorld(treasury = 400): WorldState {
  const s = marketWorld(); s.buildings.b2 = { id: 'b2', kind: 'inn', pos: { x: 1, y: 6 }, ownerId: null, condition: 100 };
  s.treasury = treasury; s.ledger.coins += treasury; return s;
}
const nextTo = (s: WorldState, id: string, x: number, y: number, w: number, h: number): boolean => { const p = s.characters[id]!.pos; return Math.max(x - p.x, 0, p.x - (x + w - 1)) + Math.max(y - p.y, 0, p.y - (y + h - 1)) === 1; };

test('a newcomer gets what is promised, and the books still balance', () => {
  const s = innWorld(), events = applyTick(s, [newcomer('j246')]), j = s.characters.j246!;
  expect(events).toContainEqual({ tick: 1, type: 'arrived', actorId: 'j246', data: { name: j.name, coins: 40, kit: 1 } });
  expect(j).toMatchObject({ joined: true, lodged: false, homeId: 'b2', coins: 40, status: 'awake', driver: 'routine', job: 'farmer' }); expect([countItem(s, C('j246'), 'bread'), countItem(s, C('j246'), 'tool')]).toEqual([5, 1]); expect(nextTo(s, 'j246', 1, 6, 5, 3)).toBe(true);
  expect(s.treasury).toBe(360); expect(audit(s)).toEqual([]);
  applyTick(s, [newcomer('j247', { grant: { kit: true, coinLimit: 7 } })]); expect(s.characters.j247!.coins).toBe(7); applyTick(s, [newcomer('j248', { grant: { kit: false, coinLimit: 0 } })]); expect(s.characters.j248).toMatchObject({ coins: 0, items: [] });
  s.treasury += 9000; s.ledger.coins += 9000; applyTick(s, [newcomer('j249')]); expect(s.characters.j249!.coins).toBe(50); expect(audit(s)).toEqual([]); expect(InputSchema.safeParse(newcomer('j246')).success).toBe(true);
});
test('an empty treasury means no coins, and nothing else changes', () => {
  for (const t of [0, 9]) { const s = innWorld(t); applyTick(s, [newcomer('j1')]); expect(s.characters.j1!.coins).toBe(0); expect(countItem(s, C('j1'), 'bread')).toBe(5); expect(s.treasury).toBe(t); expect(audit(s)).toEqual([]); }
});
test('only what a server could have meant is let in', () => {
  const s = innWorld(), before = hashState(s), odd: Partial<Arrive>[] = [{ characterId: 'c9' }, { characterId: 'j0' }, { characterId: 'j01' }, { characterId: 'j99999999999999999' }, { characterId: '__proto__' }, { characterId: 'j5x' }, { grant: { kit: true, coinLimit: 51 } }, { grant: { kit: true, coinLimit: -1 } }, { grant: { kit: true, coinLimit: 1.5 } }, { grant: { kit: false, coinLimit: 5 } }];
  for (const o of odd) { const t = cloneState(s); expect(applyTick(t, [newcomer('j5', o)]).map(e => e.type), JSON.stringify(o)).toContain('arrival_refused'); expect(Object.keys(t.characters)).toHaveLength(3); expect(t.treasury).toBe(400); } expect(hashState(s)).toBe(before);
  applyTick(s, [newcomer('j5')]); expect(applyTick(s, [newcomer('j5', { name: 'Another' })]).map(e => e.type)).toContain('arrival_refused');
  for (let i = 10; i < 10 + MOST_JOINED; i++) applyTick(s, [newcomer(`j${i}`)]); expect(Object.values(s.characters).filter(c => c.joined)).toHaveLength(100); expect(audit(s)).toEqual([]);
  // Residents cannot be sent away, rewritten or put to bed from outside.
  applyTick(s, [{ kind: 'leave', characterId: 'c1' }, { kind: 'lodge', characterId: 'c1', on: true }, { kind: 'edit_character', characterId: 'c1', personality: 'x', goals: ['x'] }, { kind: 'leave', characterId: 'j999' }]); expect(s.characters.c1).toMatchObject({ lodged: false, personality: '' });
});
test('two people cannot have the same name, whatever the capitals or accents', () => {
  const s = innWorld(); s.characters.c1!.name = 'Mira'; const names = (name: string, id = 'j1') => applyTick(s, [newcomer(id, { name })]);
  for (const n of ['MIRA', 'Míra', 'm i r a', "Mi'ra", 'ＭＩＲＡ']) expect(names(n)).toContainEqual(expect.objectContaining({ type: 'arrival_refused', data: { reason: 'name' } })); names('Miranda'); expect(s.characters.j1!.name).toBe('Miranda'); expect(foldName('Zoë-Ann')).toBe('zoeann');
});
test('without an inn the healer is used, and without a healer the street', () => {
  const s = innWorld(); s.buildings.b2!.kind = 'healer'; applyTick(s, [newcomer('j1')]); expect(s.characters.j1!.homeId).toBe('b2');
  const t = innWorld(); delete t.buildings.b2; t.terrain[5 * 12 + 9] = 'path'; applyTick(t, [newcomer('j1')]); expect(t.characters.j1).toMatchObject({ homeId: null, pos: { x: 9, y: 5 } });
});
test('leaving in the middle of trades, hiring and work leaves nothing hanging', () => {
  const s = innWorld(), none = { item: null, qty: 0, coins: 0 }; applyTick(s, [newcomer('j1'), newcomer('j2')]); const j = s.characters.j1!, two = s.characters.j2!; for (const p of [j, two, ...['c1', 'c2', 'c3'].map(i => s.characters[i]!)]) { p.pos = { x: 6, y: 5 }; p.driver = 'human'; } j.homeId = 'b2';
  give(s, 'j1', 'fish', 10); give(s, 'c1', 'fish', 3); s.nodes.n1 = { ...field('n1', 7, 4, 9), ownerId: 'j1' }; s.nodes.n2 = { ...field('n2', 8, 4, 9), ownerId: 'c2' }; s.buildings.b3 = { id: 'b3', kind: 'well', pos: { x: 10, y: 10 }, ownerId: 'j1', condition: 100 };
  s.creatures.a1 = { id: 'a1', species: Object.keys(s.rules.species)[0]!, pos: { x: 5, y: 5 }, ownerId: 'j1' }; s.laws.l1 = { id: 'l1', title: 'T', reason: 'r', prediction: 'p', changes: [], announced: [], major: false, announcedTick: 0, effectTick: 1e9, petitions: [{ by: 'j1', stance: 'for', text: 'x', tick: 1 }], delayed: false };
  applyTick(s, [plan('j1', { type: 'post_offer', side: 'sell', item: 'fish', qty: 4, unitPrice: 2 }, { type: 'trade', targetId: 'c1', give: { item: 'fish', qty: 2, coins: 0 }, want: { ...none, coins: 5 } }), plan('c1', { type: 'trade', targetId: 'j1', give: { item: 'fish', qty: 1, coins: 0 }, want: { ...none, coins: 1 } }), plan('c2', { type: 'work_for', employerId: 'j1', wage: 6 }), plan('c3', { type: 'talk', targetId: 'j1', text: 'Hello' }, { type: 'give', targetId: 'j1', item: 'fish', qty: 1 })]);
  for (let i = 0; i < 80 && !Object.values(s.proposals).some(p => p.kind === 'work'); i++) applyTick(s, []); const ask = Object.values(s.proposals).find(p => p.kind === 'work')!; applyTick(s, [plan('j1', { type: 'trade', accept: ask.id })]); for (let i = 0; i < 40 && s.characters.c2!.current?.action.type !== 'work_for'; i++) applyTick(s, []);
  applyTick(s, [plan('c3', { type: 'talk', targetId: 'j1', text: 'Hello again' }, { type: 'give', targetId: 'j1', item: 'fish', qty: 1 }), plan('j1', { type: 'work_for', employerId: 'c2', wage: 3 })]); s.characters.c3!.avoid['talk j1'] = 1e6; s.characters.c1!.relationships.j1 = 9;
  expect(Object.keys(s.offers).length + Object.keys(s.proposals).length).toBeGreaterThan(2); expect(audit(s)).toEqual([]); const goods = 10 - 2 + 2 + 5 + 1, treasury = s.treasury, coins = j.coins + Object.values(s.proposals).filter(p => p.kind === 'work' && p.to === 'j1').reduce((n, p) => n + p.coins, 0);
  expect(applyTick(s, [{ kind: 'leave', characterId: 'j1' }])).toContainEqual({ tick: s.tick, type: 'left', actorId: 'j1', data: { name: j.name } }); expect(JSON.stringify(s)).not.toMatch(/\bj1\b/); expect(audit(s)).toEqual([]);
  const pile = Object.values(s.piles)[0]!; expect(pile.items.reduce((n, k) => n + k.qty, 0)).toBe(goods); expect(s.treasury).toBe(treasury + coins); expect(s.nodes.n1!.ownerId).toBeNull(); expect(s.buildings.b3!.ownerId).toBeNull(); expect(s.creatures.a1!.ownerId).toBeNull(); expect(countItem(s, C('c1'), 'fish')).toBe(3); expect(s.nodes.n2!.ownerId).toBe('c2');
  run(s, 4000); expect(audit(s)).toEqual([]); expect(s.characters.c2!.current).toBeNull(); expect(Object.keys(s.proposals)).toEqual([]);
});
test('a lodged character does not starve, act or answer, and can still be taxed', () => {
  const s = innWorld(); applyTick(s, [newcomer('j1')]); const j = s.characters.j1!; j.pos = { x: 10, y: 1 }; j.needs = { fed: 1, energy: 1, health: 5 }; j.plan = [{ type: 'wait', ticks: 3000 }]; give(s, 'j1', 'bread', 2);
  s.rules.triggers.push({ id: 'tax', on: 'character_day', when: true, effects: [{ do: 'transfer_coins', from: 'actor', to: 'treasury', amount: 1 }] } as never); applyTick(s, [plan('j1', { type: 'wait', ticks: 3000 })]);
  expect(applyTick(s, [{ kind: 'lodge', characterId: 'j1', on: true }]).map(e => e.type)).toContain('lodged'); expect(j).toMatchObject({ lodged: true, status: 'asleep', plan: [], current: null }); expect(nextTo(s, 'j1', 1, 6, 5, 3)).toBe(true); const { coins } = j, needs = { ...j.needs };
  applyTick(s, [plan('j1', { type: 'move', to: { x: 0, y: 0 } }), { kind: 'set_driver', characterId: 'j1', driver: 'routine' }, { kind: 'lodge', characterId: 'j1', on: true }]); s.characters.c1!.pos = { ...j.pos }; s.characters.c1!.plan = [{ type: 'talk', targetId: 'j1', text: 'Wake up' }]; const at = { ...j.pos };
  runToDawn(s); runToDawn(s); expect(j).toMatchObject({ status: 'asleep', plan: [], current: null, pos: at, needs }); expect(j.coins).toBe(coins - 2); expect(audit(s)).toEqual([]);
  expect(applyTick(s, [{ kind: 'lodge', characterId: 'j1', on: false }]).map(e => e.type)).toContain('woke_up'); expect(j).toMatchObject({ lodged: false, status: 'awake' });
});
test('going to bed at the inn is no cure for a collapse, and nobody can hire a sleeper', () => {
  const s = innWorld(); applyTick(s, [newcomer('j1')]); const j = s.characters.j1!; j.status = 'collapsed'; j.needs.health = 0; applyTick(s, [{ kind: 'lodge', characterId: 'j1', on: true }]); expect(j.status).toBe('asleep'); applyTick(s, [{ kind: 'lodge', characterId: 'j1', on: false }]); expect(j.status).toBe('collapsed'); runToDawn(s); expect(j.status).toBe('awake');
  s.nodes.n1 = { ...field('n1', 7, 4, 9), ownerId: 'c1' }; for (const id of ['j1', 'c1']) s.characters[id]!.pos = { x: 6, y: 5 }; j.driver = 'human'; applyTick(s, [plan('j1', { type: 'work_for', employerId: 'c1', wage: 3 })]); while (!Object.keys(s.proposals).length) applyTick(s, []);
  applyTick(s, [{ kind: 'lodge', characterId: 'j1', on: true }]); s.characters.c1!.pos = { ...j.pos }; applyTick(s, [plan('c1', { type: 'trade', accept: Object.keys(s.proposals)[0]! })]); run(s, 60); expect(j.plan).toEqual([]); expect(s.characters.c1!.coins).toBe(100);
});
test('changing who you are keeps everything else', () => { const s = innWorld(); applyTick(s, [newcomer('j1')]); applyTick(s, [{ kind: 'edit_character', characterId: 'j1', personality: 'Now rather shy and careful', goals: ['Own a boat', 'Sleep'] }]); expect(s.characters.j1).toMatchObject({ personality: 'Now rather shy and careful', goals: ['Own a boat', 'Sleep'], coins: 40 }); });
test('it all replays to the same world', () => {
  const a = createWorld(3, 10), log = new Map<number, Input[]>([[5, [newcomer('j1')]], [900, [newcomer('j2', { job: 'fisher' }), { kind: 'edit_character', characterId: 'j1', personality: 'Other than before, truly', goals: ['Rest'] }]], [4000, [{ kind: 'lodge', characterId: 'j2', on: true }]], [9000, [{ kind: 'leave', characterId: 'j1' }]], [12_000, [{ kind: 'lodge', characterId: 'j2', on: false }]]]);
  let b = cloneState(a); for (let i = 1; i <= TICKS_PER_DAY / 4; i++) { applyTick(a, log.get(i) ?? []); applyTick(b, JSON.parse(JSON.stringify(log.get(i) ?? []))); if (i === 6000) b = deserialize(serialize(b)); } expect(hashState(a)).toBe(hashState(b)); expect(audit(a)).toEqual([]); expect(Object.keys(a.characters)).toContain('j2');
});
test('worlds saved before anyone could join still open', () => { const s = createWorld(1, 10), old = JSON.parse(serialize(s)); for (const c of Object.values(old.characters) as Record<string, unknown>[]) { delete c.joined; delete c.lodged; } expect(hashState(deserialize(JSON.stringify(old)))).toBe(hashState(s)); });
