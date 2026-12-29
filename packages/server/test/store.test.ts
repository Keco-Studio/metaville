import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyTick, audit, countItem, createItem, createWorld, hashState, optionsFor, useOwnParts } from '@metaville/sim';
import { expect, test } from 'vitest';
import { MemoryBook, Store, WorldLoop } from '../src/index';
import { startServer } from '../src/main';

const file = (): string => join(mkdtempSync(join(tmpdir(), 'metaville-')), 'world.db');

test('a killed server resumes from the last logged second', () => {
  const path = file(), s = createWorld(1, 10), loop = new WorldLoop(s, new Store(path)), start = s.tick;
  for (let i = 0; i < 3100; i++) {
    if (i === 3050) loop.submit({ kind: 'set_driver', characterId: Object.keys(s.characters)[0]!, driver: 'human' });
    loop.step();
  }
  // Nothing is closed, as if the process had been killed.
  const back = new Store(path).restore()!;
  expect(back.tick).toBe(start + 3100);
  expect(hashState(back)).toBe(hashState(s));
});
test('a new world is saved before its first tick', () => {
  const path = file(), s = createWorld(1, 10); new WorldLoop(s, new Store(path));
  expect(hashState(new Store(path).restore()!)).toBe(hashState(s));
  expect(new Store(file()).restore()).toBeNull();
});
test('a rule change is saved first, then replayed', () => {
  const path = file(), s = createWorld(1, 10), loop = new WorldLoop(s, new Store(path));
  for (let i = 0; i < 7; i++) loop.step();
  const rules = structuredClone(s.rules); rules.values['nature.growth'] = 3;
  loop.submit({ kind: 'set_rules', rules });
  for (let i = 0; i < 8; i++) loop.step();
  const back = new Store(path).restore()!;
  expect(back.rules.values['nature.growth']).toBe(3);
  expect(hashState(back)).toBe(hashState(s));
});
test('a broken world stops the loop and is not saved', () => {
  const path = file(), s = createWorld(1, 10), loop = new WorldLoop(s, new Store(path)), start = s.tick;
  const failures: unknown[] = []; loop.onFail(e => failures.push(e));
  for (let i = 0; i < 10; i++) loop.step();
  s.characters[Object.keys(s.characters)[0]!]!.coins += 5;
  for (let i = 0; i < 3100; i++) loop.step();
  expect(failures).toHaveLength(1);
  expect(String(failures[0])).toContain('coins');
  const back = new Store(path).restore()!, clean = createWorld(1, 10);
  while (clean.tick < back.tick) applyTick(clean, []);
  expect(back.tick).toBeGreaterThan(start);
  expect(hashState(back)).toBe(hashState(clean));
});
test('events are kept, but failures are not', () => {
  const store = new Store(file());
  store.logEvents([
    { tick: 1, type: 'talked', actorId: 'c1', data: { text: 'hi' } }, { tick: 2, type: 'action_failed', actorId: 'c1', data: { error: 'empty' } },
    { tick: 3, type: 'gave', actorId: 'c1', data: {} },
  ]);
  expect(store.recentEvents(10).map(e => e.type)).toEqual(['talked', 'gave']);
  expect(store.recentEvents(1).map(e => e.type)).toEqual(['gave']);
});
test('a world broken by a law can be taken back to before it', () => {
  const path = file(), s = createWorld(1, 10), store = new Store(path), loop = new WorldLoop(s, store);
  for (let i = 0; i < 20; i++) loop.step();
  const good = s.tick, rules = structuredClone(s.rules); rules.values['nature.growth'] = 7;
  loop.submit({ kind: 'set_rules', rules });
  for (let i = 0; i < 3100; i++) loop.step();
  store.logEvents([{ tick: s.tick, type: 'announcement', data: { text: 'late' } }]);
  const out = store.recover(`${path}.backup`);
  expect(out).toBe(good);
  const back = store.restore()!;
  expect([back.tick, back.rules.values['nature.growth']]).toEqual([good, 1]);
  expect(store.recentEvents(500).every(e => e.tick <= good)).toBe(true);
  expect(new Store(`${path}.backup`).restore()!.tick).toBe(s.tick);
  expect(store.recover(`${path}.backup2`)).toBeNull();
});
test('a world saved before residents remembered failures still runs', () => {
  const path = file(), old = createWorld(1, 10);
  for (const c of Object.values(old.characters)) delete (c as { avoid?: unknown }).avoid;
  new Store(path).saveSnapshot(old);
  const back = new Store(path).restore()!;
  expect(Object.values(back.characters).every(c => c.avoid)).toBe(true);
  for (let i = 0; i < 500; i++) applyTick(back, []);
});
test('the live world and the replayed one see the same input', () => {
  const path = file(), s = createWorld(1, 10), loop = new WorldLoop(s, new Store(path)), id = Object.keys(s.characters)[0]!;
  // Saving drops a field that is undefined. The strict action format refuses one that is there.
  loop.submit({ kind: 'plan', characterId: id, actions: [{ type: 'wait', ticks: 40, extra: undefined } as never] });
  for (let i = 0; i < 50; i++) loop.step();
  expect(s.characters[id]!.lastError).toBeNull();
  expect(hashState(new Store(path).restore()!)).toBe(hashState(s));
});
test('thoughts are saved but do not crowd out the news', () => {
  const path = file(), store = new Store(path);
  store.logEvents([{ tick: 1, type: 'item_sold', actorId: 'c1', targetId: 'c2', data: { qty: 1 } }]);
  store.logEvents(Array.from({ length: 60 }, (_, i) => ({ tick: 2 + i, type: 'thought', actorId: 'c1', data: { text: `t${i}` } })));
  expect(store.recentEvents(50).map(e => e.type)).toEqual(['item_sold']);
});
test('a world saved before residents had thoughts gets empty ones', () => {
  const path = file(), old = createWorld(1, 10);
  for (const c of Object.values(old.characters)) delete (c as { thought?: unknown }).thought;
  new Store(path).saveSnapshot(old);
  expect(Object.values(new Store(path).restore()!.characters).map(c => c.thought)).toEqual(Array(10).fill(''));
});
test('a town saved before anyone had a personality gets them on loading', () => {
  const path = file(), old = createWorld(1, 10), [mira, tobin] = Object.values(old.characters);
  for (const c of Object.values(old.characters)) { c.personality = ''; c.goals = []; }
  tobin!.personality = 'His own man'; tobin!.goals = ['Leave'];
  new Store(path).saveSnapshot(old);
  const back = new Store(path).restore()!.characters;
  expect(back[mira!.id]!.personality).toContain('Warm, stubborn');
  expect(back[mira!.id]!.goals).toHaveLength(2);
  expect(back[tobin!.id]).toMatchObject({ personality: 'His own man', goals: ['Leave'] });
});
test('going back to before a law also forgets later memories', () => {
  const path = file(), s = createWorld(1, 10), store = new Store(path), loop = new WorldLoop(s, store), book = new MemoryBook(store);
  loop.step(); book.remember({ characterId: 'c1', tick: s.tick, kind: 'day', about: null, text: 'before' });
  loop.submit({ kind: 'set_rules', rules: structuredClone(s.rules) }); loop.step(); loop.step();
  book.remember({ characterId: 'c1', tick: s.tick, kind: 'day', about: null, text: 'after' });
  store.recover(`${path}.backup`);
  expect(book.days('c1', 9).map(m => m.text)).toEqual(['before']);
});
test('a world recovered from before a law does not show again what was hidden', () => {
  const path = file(), s = createWorld(1, 10), store = new Store(path), c = s.characters.c11!; c.driver = 'human'; c.thought = 'Something mean.'; store.saveSnapshot(s); const loop = new WorldLoop(s, store), tick = s.tick;
  store.db.exec('CREATE TABLE reports (event INTEGER PRIMARY KEY, character TEXT NOT NULL, tick INTEGER NOT NULL, text TEXT NOT NULL, state TEXT NOT NULL)'); store.db.prepare("INSERT INTO reports VALUES (1, 'c11', ?, 'Something mean.', 'hidden')").run(tick);
  loop.submit({ kind: 'set_rules', rules: structuredClone(s.rules) }); loop.step(); expect(store.recover(`${path}.backup`)).toBe(tick); expect(store.restore()!.characters.c11!.thought).toBe(''); expect(store.restore()!.tick).toBe(tick);
});
test('a tick is saved whole or not at all, and what the owner asked for is not lost with it', () => {
  const path = file(), s = createWorld(1, 10), store = new Store(path), loop = new WorldLoop(s, store), failures: unknown[] = []; loop.onFail(e => failures.push(e));
  for (let i = 0; i < 5; i++) loop.step();
  const was = hashState(s), tick = s.tick, id = Object.keys(s.characters)[0]!;
  // The program dies after the world has moved and before its news is written down.
  store.logEvents = () => { throw new Error('the power went'); };
  loop.submit({ kind: 'set_driver', characterId: id, driver: 'human' }); loop.command({ kind: 'set_weather', weather: 'rain', hours: 3 } as never); loop.step();
  expect(failures).toHaveLength(1);
  const again = new Store(path), back = again.restore()!;
  expect([back.tick, hashState(back)]).toEqual([tick, was]);
  expect(again.waiting()).toEqual([{ kind: 'set_weather', weather: 'rain', hours: 3 }]);
  const next = new WorldLoop(back, again); next.step(); expect(back.weather.kind).toBe('rain'); expect(again.waiting()).toEqual([]);
});
test('a command that breaks the world is let go, and the owner is told', () => {
  const path = file(), s = createWorld(1, 10), store = new Store(path), loop = new WorldLoop(s, store), failures: unknown[] = []; loop.onFail(e => failures.push(e));
  loop.step(); loop.command({ kind: 'announce_law', title: 'T', reason: 'R', prediction: 'P', changes: null } as never); loop.step();
  expect(failures).toHaveLength(1); expect(String(failures[0])).toContain('announce_law');
  const again = new Store(path); expect(again.waiting()).toEqual([]);
  const back = again.restore()!, next = new WorldLoop(back, again), more: unknown[] = []; next.onFail(e => more.push(e)); for (let i = 0; i < 5; i++) next.step(); expect(more).toEqual([]);
});
test('a world that went wrong without any rule change goes back to the last sound moment', () => {
  const path = file(), s = createWorld(1, 10), store = new Store(path), loop = new WorldLoop(s, store);
  for (let i = 0; i < 3005; i++) loop.step();
  const good = 21_000; expect(store.oldest()).toBeLessThan(good);
  // It starts again a moment before the audit stops it, and saves itself as it is.
  s.characters.c11!.coins += 5; store.saveSnapshot(s);
  expect(audit(store.restore()!)).not.toEqual([]);
  expect(store.recover(`${path}.backup`)).toBe(good);
  expect(store.restore()!.tick).toBe(good); expect(audit(store.restore()!)).toEqual([]);
  expect(store.recover(`${path}.backup2`)).toBeNull();
});
test('a copy of the world holds nothing about accounts, not even in its empty space', () => {
  const path = file(), store = new Store(path); new WorldLoop(createWorld(1, 10), store);
  const put = store.db.prepare('INSERT INTO requests VALUES (?, ?, 1)'); for (let i = 0; i < 2000; i++) put.run(`r${i}`, `someone-private-${i}`);
  store.copyTo(`${path}.copy`);
  expect(readFileSync(`${path}.copy`).includes('someone-private')).toBe(false); expect(new Store(`${path}.copy`).restore()!.tick).toBe(18_000);
});

test('what was made for planks before the prices changed stays made for planks, and work still under way takes nothing new', async () => {
  for (const [ticks, planks, pieces] of [[900, 0, 4], [300, 8, 3]] as const) {
    const path = file(), s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0]!, b = Object.values(s.buildings)[0]!, bag = { kind: 'character' as const, id: c.id }; delete s.ownParts; s.creatures = {};
    s.buildings.b900 = { ...b, id: 'b900', kind: 'house', ownerId: c.id, pos: { x: 60, y: 60 }, condition: 100, comfort: 3 }; delete s.buildings.b900.site; c.homeId = 'b900'; c.pos = { x: 60, y: 63 }; c.driver = 'human'; createItem(s, bag, 'plank', 8 - countItem(s, bag, 'plank')); createItem(s, bag, 'berries', 9);
    const berries = countItem(s, bag, 'berries'), store = new Store(path), loop = new WorldLoop(s, store); loop.submit({ kind: 'plan', characterId: c.id, actions: [{ type: 'build', furnishId: 'b900' }] }); for (let i = 0; i < ticks; i++) loop.step(); expect(hashState(store.restore()!)).toBe(hashState(s)); store.close();
    const again = await startServer({ port: 0, dbPath: path, residents: 11, seed: 7, land: 'wild' });
    try { again.inside.loop.pause(); const w = again.inside.loop.state; expect(w.ownParts).toBe(true); for (let i = 0; i < 700; i++) applyTick(w, []); expect([countItem(w, bag, 'plank'), countItem(w, bag, 'berries'), w.buildings.b900!.comfort]).toEqual([planks, berries, pieces]); } finally { await again.close(); }
  }
});

test('a world taken back to before the prices changed goes on with those of now, and no price is agreed to that later changes', () => {
  const path = file(), s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0]!, b = Object.values(s.buildings)[0]!; delete s.ownParts;
  s.buildings.b900 = { ...b, id: 'b900', kind: 'house', ownerId: c.id, pos: { x: 60, y: 60 }, condition: 100, comfort: 4 }; delete s.buildings.b900.site; c.homeId = 'b900'; c.pos = { x: 60, y: 63 };
  const offer = (w: typeof s) => optionsFor(w, c.id).find(o => o.label.startsWith('Furnish'))!; expect(offer(s).label).toContain('8 planks'); expect(offer(s).action).toEqual({ type: 'build', furnishId: 'b900' });
  const store = new Store(path), start = s.tick, loop = new WorldLoop(s, store); for (let i = 0; i < 50; i++) loop.step(); useOwnParts(s); store.saveSnapshot(s);
  const back = store.rewind(start, `${path}.copy`); expect(back.tick).toBe(start); expect(offer(back)).toMatchObject({ label: 'Furnish your home with a tall clock · 4 planks and 3 ore', action: { piece: 4 } }); expect(hashState(store.restore()!)).toBe(hashState(back)); store.close();
});
test('going back to before bread was made at home lets the planned loaf go, and leaves the one in hand where it is', () => {
  const path = file(), s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0]!; delete s.homeFires; for (const o of Object.values(s.characters)) { o.driver = 'human'; o.plan = []; o.current = null; } s.creatures = {}; c.pos = { x: 48, y: 44 }; createItem(s, { kind: 'character', id: c.id }, 'grain', 6);
  s.rules.actions.move = { ...s.rules.actions.move, coins: 1 }; const bake = { type: 'craft' as const, recipe: 'bread_by_hand', targetId: null }; const store = new Store(path), loop = new WorldLoop(s, store); store.saveSnapshot(s); loop.submit({ kind: 'plan', characterId: c.id, actions: [bake, bake] }); for (let i = 0; i < 400; i++) loop.step(); const at = s.tick; for (let i = 0; i < 800; i++) loop.step(); store.saveSnapshot(s);
  let back = store.rewind(at, `${path}.copy`); store.close(); for (let i = 0; i < 2; i++) {
    const me = back.characters[c.id]!; expect(back.homeFires).toBe(true); expect(me.plan).toEqual([]); expect(me.current).toMatchObject({ action: bake, phase: 'doing', anywhere: true }); expect(me.pos).toEqual({ x: 48, y: 44 }); if (i) break; const again = new Store(path); back = again.restore()!; again.close();
  }
  const coins = back.characters[c.id]!.coins; for (let i = 0; i < 1500; i++) applyTick(back, []); expect(back.characters[c.id]!.coins).toBe(coins); expect(back.characters[c.id]!.pos).toEqual({ x: 48, y: 44 }); expect(audit(back)).toEqual([]);
});
