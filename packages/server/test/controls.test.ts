import { afterEach, expect, test } from 'vitest';
import type { Action, ServerMessage } from '@metaville/shared';
import { applyTick, audit, createItem, createWorld, distance, footprint, isWalkable, optionsFor } from '@metaville/sim';
import { MemoryBook, Store, WorldLoop } from '../src';
import { Controls } from '../src/controls';

const stores: Store[] = [];
afterEach(() => { for (const s of stores.splice(0)) s.close(); });

function setup() {
  const store = new Store(':memory:'); stores.push(store);
  const s = createWorld(1, 10);
  applyTick(s, [{ kind: 'arrive', characterId: 'j1', grant: { kit: true, coinLimit: 10 }, name: 'Anne', job: 'miner', personality: 'Gentle', goals: ['Save'], look: { shirt: '#000000', hair: '#ffffff' } }]);
  const c = s.characters.j1!, loop = new WorldLoop(s, store);
  const env = { now: 100, valid: true };
  const controls = new Controls(loop, () => env.valid ? 'j1' : null, () => false, () => env.now);
  const messages: ServerMessage[] = [];
  const connect = (session = 'same') => controls.connect(session, m => messages.push(m));
  const a = connect();
  return { store, s, loop, env, controls, connect, a, c, messages };
}

test('one window controls one joined character and only its session can reconnect', () => {
  const { loop, a, connect, c, messages, env } = setup();
  a.receive({ t: 'take' }); loop.step(); expect(c.driver).toBe('human');
  const b = connect(); b.receive({ t: 'take' }); expect(messages.at(-1)).toMatchObject({ state: 'elsewhere' });
  a.drop(); connect('other').receive({ t: 'take' }); expect(messages.at(-1)).toMatchObject({ state: 'elsewhere' });
  b.receive({ t: 'take' }); a.drop(); env.now += 16000; loop.step(); expect(c.driver).toBe('human');
  b.drop(); env.now += 15000; loop.step(); expect(c.driver).toBe('routine');
});
test('expiry, logout and idle time discard commands before the tick', () => {
  const { loop, a, c, env, controls } = setup();
  a.receive({ t: 'take' }); loop.step();
  a.receive({ t: 'act', action: { type: 'eat', item: 'bread' } });
  env.valid = false; loop.step(); expect(c.driver).toBe('routine'); expect(c.current).toBeNull();
  env.valid = true; a.receive({ t: 'take' }); loop.step();
  env.now += 299999; a.receive({ t: 'walk', dir: 'up' }); loop.step();
  env.now += 2000; loop.step(); expect(c.driver).toBe('human');
  env.now += 300000; loop.pause(); controls.expire(); loop.resume(); loop.step(); expect(c.driver).toBe('routine');
});
test('handover invalidates stale plans and remembers a promise exactly once', () => {
  const { s, loop, a, c, store } = setup();
  const friend = Object.values(s.characters)[0]!; friend.pos = { ...c.pos }; friend.driver = 'ai'; friend.current = null; friend.plan = [];
  const old = loop.generation(c.id);
  a.receive({ t: 'take' }); loop.step();
  a.receive({ t: 'act', action: { type: 'talk', targetId: friend.id, text: 'I promise you bread tomorrow.' } });
  for (let n = 0; n < 12; n++) loop.step();
  a.receive({ t: 'release' });
  loop.submitBatch(c.id, old, [{ kind: 'plan', characterId: c.id, thought: 'stale', actions: [] }]);
  loop.step(); loop.step();
  expect(c.thought).not.toBe('stale'); expect(audit(s)).toEqual([]);
  const all = store.db.prepare("SELECT text FROM memories WHERE kind='own'").pluck().all();
  expect(all).toHaveLength(1); expect(all[0]).toContain('I promise you bread tomorrow.');
});

test('revoking a disconnected lease clears its walk and bars automatic reconnection', () => {
  const { loop, a, c, connect, controls, messages } = setup();
  a.receive({ t: 'take' }); loop.step();
  a.receive({ t: 'walk', dir: 'right' }); loop.step();
  a.drop(); controls.revoke('same');
  const before = { ...c.pos };
  loop.step();
  expect(c.pos).toEqual(before);
  expect(c.driver).toBe('routine');
  connect().receive({ t: 'take', resume: 'an old one' });
  expect(messages.at(-1)).toMatchObject({ state: 'ended' });
});

test('a busy step finishes once through take and release', () => {
  const { loop, a, c, store } = setup();
  const before = c.items[0]!.qty;
  loop.submit({ kind: 'plan', characterId: c.id, actions: [{ type: 'eat', item: 'bread' }] });
  loop.step();
  expect(c.current?.phase).toBe('doing');
  a.receive({ t: 'take' }); loop.step();
  a.receive({ t: 'release' });
  for (let n = 0; n < 55; n++) loop.step();
  expect(c.items[0]!.qty).toBe(before - 1);
  expect(store.db.prepare("SELECT COUNT(*) FROM events WHERE type='item_eaten' AND json_extract(body,'$.actorId')='j1'").pluck().get()).toBe(1);
});

test('a saved human driver is restored to routine and gets one handover memory', () => {
  const { loop, a, c, store, s } = setup();
  a.receive({ t: 'take' }); loop.step();
  a.receive({ t: 'act', action: { type: 'eat', item: 'bread' } });
  for (let t = 0; t < 55; t++) loop.step();
  expect(c.driver).toBe('human');
  const past = store.restore()!, restarted = new WorldLoop(past, store);
  new Controls(restarted, () => null, () => false);
  restarted.step(); restarted.step();
  expect(past.characters.j1?.driver).toBe('routine');
  expect(store.db.prepare("SELECT text FROM memories WHERE kind='own'").pluck().all()).toEqual(['You decided for yourself. You ate bread.']);
  expect(audit(s)).toEqual([]);
});

test('repeated handovers keep the stock and the replay in sync', () => {
  const { s, loop, a, store, c, env } = setup();
  for (let n = 0; n < 100; n++) {
    env.now += 1000;
    a.receive({ t: 'take' }); loop.step();
    a.receive({ t: 'act', action: { type: 'wait', ticks: 2 } });
    loop.step();
    a.receive({ t: 'release' }); loop.step();
  }
  expect(c.driver).toBe('routine');
  expect(audit(s)).toEqual([]);
  expect(store.restore()).toEqual(s);
});
test('a quick tap is always one tile, wherever in the tick it falls', () => {
  // Ticks that pass between pressing and letting go.
  for (const held of [0, 1, 2]) {
    const { loop, a, c, s } = setup(); a.receive({ t: 'take' }); loop.step();
    const from = { ...c.pos }, dir = (['right', 'left', 'up', 'down'] as const).find(d => { const [x, y] = { right: [1, 0], left: [-1, 0], up: [0, -1], down: [0, 1] }[d] as [number, number]; return [1, 2, 3].every(n => isWalkable(s, { x: from.x + x * n, y: from.y + y * n })); })!;
    a.receive({ t: 'walk', dir }); for (let n = 0; n < held; n++) loop.step();
    a.receive({ t: 'walk', dir: null }); for (let n = 0; n < 12; n++) loop.step();
    expect(Math.abs(c.pos.x - from.x) + Math.abs(c.pos.y - from.y), `held for ${held} ticks`).toBe(1); expect(c.current).toBeNull();
  }
});

const yours = (m: ServerMessage[]) => m.findLast(x => x.t === 'control' && x.state === 'yours') as Extract<ServerMessage, { t: 'control' }>;
test('a line that died without a word is taken over by its own page, and its late close changes nothing', () => {
  const { loop, a, c, controls, env } = setup(), first: ServerMessage[] = [], second: ServerMessage[] = [], other: ServerMessage[] = [];
  const old = controls.connect('same', m => first.push(m)); old.receive({ t: 'take' }); loop.step(); old.receive({ t: 'walk', dir: 'right' }); const { lease } = yours(first); expect(lease).toMatch(/^.{20,}$/);
  // Nobody has told the server that the old line is dead.
  a.receive({ t: 'take' }); controls.connect('other', m => other.push(m)).receive({ t: 'take', resume: lease! }); expect(other.at(-1)).toMatchObject({ state: 'elsewhere' });
  const fresh = controls.connect('same', m => second.push(m)); fresh.receive({ t: 'take', resume: 'made up' }); expect(second.at(-1)).toMatchObject({ state: 'elsewhere' });
  fresh.receive({ t: 'take', resume: lease! }); expect(second.at(-1)).toMatchObject({ state: 'yours', id: 'j1', lease }); expect(first.at(-1)).toMatchObject({ state: 'elsewhere' });
  old.receive({ t: 'walk', dir: 'up' }); old.receive({ t: 'release' }); old.drop(); env.now += 16_000; for (let n = 0; n < 8; n++) loop.step(); expect(c.driver).toBe('human'); const at = { ...c.pos }; for (let n = 0; n < 6; n++) loop.step(); expect(c.pos).toEqual(at);
  fresh.receive({ t: 'act', action: { type: 'eat', item: 'bread' } }); loop.step(); loop.step(); expect(c.current?.action.type).toBe('eat');
});
test('a collapsed or lodged character says why it cannot be driven yet, before and during', () => {
  for (const [how, why] of [['collapsed', /collapsed.*dawn/i], ['lodged', /resting at the inn/i]] as const) {
    const { loop, a, c, messages } = setup(), hit = () => { if (how === 'lodged') c.lodged = true; else c.status = 'collapsed'; }; a.receive({ t: 'take' }); loop.step(); hit(); loop.step(); expect(messages.at(-1)).toMatchObject({ t: 'control', state: 'ended', message: expect.stringMatching(why) });
    a.receive({ t: 'take' }); expect(messages.at(-1)).toMatchObject({ state: 'ended', message: expect.stringMatching(why) });
  }
});
test('a held key stops within two seconds and three tiles once nothing more is heard, and a closed line at once', () => {
  const free = (s: ReturnType<typeof setup>['s'], c: ReturnType<typeof setup>['c']) => { for (let y = c.pos.y - 1; y <= c.pos.y + 1; y++) for (let x = c.pos.x; x < c.pos.x + 25; x++) { s.terrain[y * s.width + x] = 'grass'; } s.buildings = {}; s.nodes = {}; };
  { const { s, loop, a, c, env } = setup(); free(s, c); const from = c.pos.x; a.receive({ t: 'take' }); loop.step(); a.receive({ t: 'walk', dir: 'right' }); for (let n = 0; n < 10; n++) { env.now += 200; loop.step(); } const then = c.pos.x; expect(then).toBeGreaterThan(from + 3); for (let n = 0; n < 20; n++) { env.now += 200; loop.step(); } expect(c.pos.x - then).toBeLessThanOrEqual(3); expect(c.current).toBeNull(); }
  { const { s, loop, a, c } = setup(); free(s, c); a.receive({ t: 'take' }); loop.step(); a.receive({ t: 'walk', dir: 'right' }); for (let n = 0; n < 6; n++) loop.step(); const then = c.pos.x; a.drop(); for (let n = 0; n < 10; n++) loop.step(); expect(c.pos.x - then).toBeLessThanOrEqual(1); }
});
test('walking into a wall turns to it without a word', () => {
  const { s, loop, a, c, messages } = setup(); s.terrain[(c.pos.y - 1) * s.width + c.pos.x] = 'water'; a.receive({ t: 'take' }); loop.step(); const from = { ...c.pos }; a.receive({ t: 'walk', dir: 'up' }); for (let n = 0; n < 6; n++) loop.step(); expect(c.pos).toEqual(from); expect(c.facing).toBe('up'); expect(messages.filter(m => m.t === 'feedback')).toEqual([]);
});
test('taking over in the middle of a trade completes it once, and a sold-out offer is told in plain words', () => {
  const { s, loop, a, c, messages, store } = setup(), sellers = Object.values(s.characters).filter(x => x !== c), [one] = sellers; for (const x of Object.values(s.characters)) { x.driver = 'human'; x.plan = []; x.current = null; }
  const board = Object.values(s.buildings).find(b => b.kind === 'market')!, spot = (() => { for (let y = board.pos.y - 1; y < board.pos.y + 6; y++) for (let x = board.pos.x - 1; x < board.pos.x + 8; x++) if (isWalkable(s, { x, y }) && distance({ x, y }, footprint(s.rules, board)) === 1) return { x, y }; throw new Error('no place'); })(); c.pos = { ...spot }; one!.pos = { ...spot };
  createItem(s, { kind: 'character', id: one!.id }, 'berries', 3); loop.submit({ kind: 'plan', characterId: one!.id, actions: [{ type: 'post_offer', item: 'berries', side: 'sell', qty: 1, unitPrice: 2 }] }); for (let n = 0; n < 30 && Object.keys(s.offers).length === 0; n++) loop.step(); const offer = Object.values(s.offers).find(o => o.by === one!.id)!, coins = c.coins;
  // The mind has begun to buy it.
  loop.submit({ kind: 'plan', characterId: c.id, actions: [{ type: 'take_offer', offerId: offer.id, qty: 1 }] }); loop.submit({ kind: 'set_driver', characterId: c.id, driver: 'ai' }); loop.submit({ kind: 'plan', characterId: c.id, actions: [{ type: 'take_offer', offerId: offer.id, qty: 1 }] }); loop.step(); expect(c.current?.phase).toBe('doing');
  a.receive({ t: 'take' }); for (let n = 0; n < 40; n++) loop.step(); expect(c.driver).toBe('human'); expect(c.coins).toBe(coins - 2); expect(store.db.prepare("SELECT COUNT(*) FROM events WHERE type = 'item_sold'").pluck().get()).toBe(1);
  a.receive({ t: 'act', action: { type: 'take_offer', offerId: offer.id, qty: 1 } }); loop.step(); expect(messages.findLast(m => m.t === 'feedback')).toEqual({ t: 'feedback', message: 'That offer has sold out or expired.' }); expect(audit(s)).toEqual([]);
});
test('taking over in the middle of a job finishes the job and its pay once', () => {
  const { s, loop, a, c, store } = setup(); s.treasury += 500; s.ledger.coins += 500; const market = Object.values(s.buildings).find(b => b.kind === 'market')!; market.condition = 40; for (const x of Object.values(s.characters)) { x.driver = 'human'; x.plan = []; x.current = null; } c.driver = 'ai';
  loop.submit({ kind: 'plan', characterId: c.id, actions: [{ type: 'work_for', employerId: 'treasury', wage: 1 }] }); for (let n = 0; n < 400 && c.current?.phase !== 'doing'; n++) loop.step(); expect(c.current?.phase).toBe('doing'); const coins = c.coins; a.receive({ t: 'take' }); for (let n = 0; n < 1700 && c.current; n++) loop.step(); const paid = store.db.prepare("SELECT body FROM events WHERE type = 'public_work' AND json_extract(body, '$.actorId') = 'j1'").pluck().all() as string[]; expect(paid).toHaveLength(1); expect(c.coins).toBe(coins + JSON.parse(paid[0]!).data.wage); expect(audit(s)).toEqual([]);
});
test('what is typed by hand is tidied as what an AI says is', () => {
  const { s, loop, a, c, messages } = setup(), friend = Object.values(s.characters).find(x => x !== c)!; friend.pos = { ...c.pos }; friend.driver = 'human'; friend.plan = []; friend.current = null; a.receive({ t: 'take' }); loop.step(); const said: unknown[] = []; loop.onTick((_, es) => { for (const e of es) if (e.type === 'talked') said.push(e.data.text); });
  a.receive({ t: 'act', action: { type: 'talk', targetId: friend.id, text: ' \n\t ' } }); expect(messages.at(-1)).toMatchObject({ t: 'feedback', message: expect.stringMatching(/write/i) }); a.receive({ t: 'act', action: { type: 'talk', targetId: friend.id, text: 'Good\n\nday \u202Eto you' } }); for (let n = 0; n < 12; n++) loop.step(); expect(said).toEqual(['Good day to you']);
});
test('a promise is still known after a second short turn at the wheel and a lot of small things', () => {
  const { s, loop, a, c, store } = setup(), book = new MemoryBook(store), friend = Object.values(s.characters).find(x => x !== c)!; for (const x of Object.values(s.characters)) { x.driver = 'human'; x.plan = []; x.current = null; } const act = (action: Action, n = 14) => { friend.pos = { ...c.pos }; a.receive({ t: 'act', action }); for (let i = 0; i < n; i++) loop.step(); }; c.driver = 'routine';
  createItem(s, { kind: 'character', id: c.id }, 'berries', 40); a.receive({ t: 'take' }); loop.step(); act({ type: 'talk', targetId: friend.id, text: 'I promise to bring you three planks tomorrow.' }); act({ type: 'give', targetId: friend.id, item: 'berries', qty: 2 }); a.receive({ t: 'release' }); loop.step(); c.plan = [];
  a.receive({ t: 'take' }); loop.step(); for (let n = 0; n < 6; n++) act({ type: 'talk', targetId: friend.id, text: `Nice weather, number ${'abcdef'[n]}, and I went on about it at some length so that this line is a really long one, as people do when they have the time for it.` }); a.receive({ t: 'release' }); loop.step();
  const [m] = [book.handover(c.id)]; expect(m!.text).toContain('three planks tomorrow'); expect(m!.text).toContain('You gave 2 berries'); expect(m!.text.length).toBeLessThanOrEqual(600);
  // Once they have thought about it, it is not told as new again.
  loop.submit({ kind: 'plan', characterId: c.id, actions: [], thought: 'What a day.' }); loop.step(); expect(book.handover(c.id)).toBeUndefined();
  a.receive({ t: 'take' }); loop.step(); act({ type: 'eat', item: 'bread' }, 55); a.receive({ t: 'release' }); loop.step(); expect(book.handover(c.id)!.text).not.toContain('planks');
});
test('taking over for a moment and doing nothing leaves no memory', () => { const { loop, a, store } = setup(); a.receive({ t: 'take' }); loop.step(); loop.step(); a.receive({ t: 'release' }); loop.step(); expect(store.db.prepare("SELECT COUNT(*) FROM memories").pluck().get()).toBe(0); });
test('100 handovers at random moments lose nothing', () => {
  const { s, loop, a, c, env, store } = setup(); let r = 7, holds = false, handovers = 0; const rnd = (n: number) => { r = (r * 1103515245 + 12345) % 2147483648; return Math.floor(r / 65536) % n; };
  while (handovers < 100) {
    env.now += 200; const k = rnd(8); if (k === 0) { a.receive({ t: holds ? 'release' : 'take' }); holds = !holds; handovers++; } else if (k === 1) a.receive({ t: 'walk', dir: (['up', 'down', 'left', 'right', null] as const)[rnd(5)]! }); else if (k === 2) { const all = optionsFor(s, c.id).filter(o => !o.why && !o.needs); if (all.length > 0) a.receive({ t: 'act', action: all[rnd(all.length)]!.action }); }
    if (k === 3) loop.submitBatch(c.id, loop.generation(c.id) - 1, [{ kind: 'plan', characterId: c.id, actions: [], thought: 'stale' }]);
    loop.step(); expect(audit(s)).toEqual([]); if (c.status !== 'collapsed') expect(c.driver).toBe(holds ? 'human' : 'routine');
  }
  expect(c.thought).not.toBe('stale'); expect(store.restore()).toEqual(s);
});
test('the page hears how long is left, afresh after input, and nothing just because time goes by', () => {
  const { loop, a, env, messages } = setup(), panels = () => messages.filter(m => m.t === 'options');
  a.receive({ t: 'take' }); expect(messages.at(-1)).toMatchObject({ state: 'yours', idleIn: 300_000 }); for (let i = 0; i < 5; i++) loop.step(); expect(panels().at(-1)).toMatchObject({ idleIn: 300_000 });
  env.now += 200_000; a.receive({ t: 'take' }); expect(messages.at(-1)).toMatchObject({ state: 'yours', idleIn: 100_000 });
  a.receive({ t: 'act', action: { type: 'wait', ticks: 5 } as Action }); for (let i = 0; i < 5; i++) loop.step(); expect(panels().at(-1)).toMatchObject({ idleIn: 300_000 });
  // The same panel but for the clock is not sent again.
  for (let i = 0; i < 200; i++) loop.step(); const all = panels(), text = all.map(m => JSON.stringify({ ...m, idleIn: 0 })); env.now += 50_000; for (let i = 0; i < 5; i++) loop.step();
  const after = panels().slice(all.length); expect(after.map(m => JSON.stringify({ ...m, idleIn: 0 }))).not.toContain(text.at(-1));
});
test('where every step is paid for, a held key goes as far as the coins do, but a trip that is too dear is not begun', () => {
  for (const coins of [5, 2, 1, 0]) {
    const { loop, a, c, s } = setup(); a.receive({ t: 'take' }); loop.step(); s.sureTrips = true; s.rules.actions.move = { ...s.rules.actions.move, coins: 1 }; s.treasury += c.coins - coins; c.coins = coins;
    const ways = { right: [1, 0], left: [-1, 0], up: [0, -1], down: [0, 1] } as const, dirs = Object.keys(ways) as (keyof typeof ways)[]; let dir = dirs[0]!;
    search: for (let y = 1; y < s.height - 9; y++) for (let x = 1; x < s.width - 9; x++) for (const d of dirs) if (Array.from({ length: 8 }, (_, n) => ({ x: x + ways[d][0] * n, y: y + ways[d][1] * n })).every(p => isWalkable(s, p))) { c.pos = { x, y }; dir = d; break search; }
    const from = { ...c.pos }; for (let n = 0; n < 40; n++) { if (n % 4 === 0) a.receive({ t: 'walk', dir }); loop.step(); } expect([coins, Math.abs(c.pos.x - from.x) + Math.abs(c.pos.y - from.y), c.coins]).toEqual([coins, coins, 0]); expect(audit(s)).toEqual([]);
  }
  const { loop, a, c, s } = setup(); a.receive({ t: 'take' }); loop.step(); s.sureTrips = true; s.rules.actions.move = { ...s.rules.actions.move, coins: 1 }; s.treasury += c.coins - 1; c.coins = 1; const from = { ...c.pos }, to = [[3, 0], [-3, 0], [0, 3], [0, -3]].map(([x, y]) => ({ x: from.x + x!, y: from.y + y! })).find(p => isWalkable(s, p))!;
  a.receive({ t: 'act', action: { type: 'move', to } }); for (let n = 0; n < 20; n++) loop.step(); expect(c.pos).toEqual(from); expect(c.coins).toBe(1);
});
