import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyTick, createWorld, hashState } from '@metaville/sim';
import { expect, test } from 'vitest';
import { Store, WorldLoop } from '../src/index';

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
