import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { TICKS_PER_HOUR } from '@metaville/shared';
import { audit, createWorld, distance, fieldRect, flood, footprint, isWalkable, marketStock } from '@metaville/sim';
import { startServer, type RunningServer } from '../src/main';
import { Store } from '../src/store';

let game: RunningServer | undefined;
const save = () => join(mkdtempSync(join(tmpdir(), 'metaville-solo-')), 'world.db');
const options = () => ({ dbPath: save(), port: 0, solo: true as const, seed: 1, residents: 11 as const });
const at = () => 'http://127.0.0.1:' + game!.port;
const get = async () => (await fetch(at() + '/api/joining')).json();
const post = (path: string, body: object, origin = at()) =>
  fetch(at() + '/api/solo/' + path, {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
const person = { name: 'Cedar', job: 'baker', look: { shirt: '#92130a', hair: '#cda060' } };

afterEach(async () => {
  await game?.close();
  game = undefined;
});

test('the riverside layout keeps every door connected and fields out of the buildings', () => {
  for (const seed of [1, 2, 3, 4, 5, 11, 42, 68, 211, 612, 1710]) {
    const s = createWorld(seed, 11, 'settled', 'riverside');
    const reach = flood(s, Object.values(s.characters)[0]!.pos);
    const cells = new Set<number>();
    for (const b of Object.values(s.buildings)) {
      const rect = footprint(s.rules, b);
      const door = rect.x + Math.floor(rect.w / 2) + (rect.y + rect.h) * s.width;
      expect(reach[door], b.kind + ' in ' + seed).toBe(1);
      for (let y = rect.y; y < rect.y + rect.h; y++)
        for (let x = rect.x; x < rect.x + rect.w; x++) {
          const tile = x + y * s.width;
          expect(cells.has(tile)).toBe(false);
          cells.add(tile);
          expect(s.terrain[tile]).not.toBe('water');
        }
    }
    for (const c of Object.values(s.characters)) expect(isWalkable(s, c.pos)).toBe(true);
    for (const n of Object.values(s.nodes)) {
      expect(cells.has(n.pos.x + n.pos.y * s.width)).toBe(false);
      if (n.kind === 'field') {
        const area = fieldRect(n.pos);
        expect([...cells].some((i) => !distance({ x: i % s.width, y: Math.floor(i / s.width) }, area))).toBe(false);
      }
    }
    expect(audit(s)).toEqual([]);
  }
});

test('single player uses the town economy, validates admission, and reopens the same save and clock', async () => {
  const o = options();
  const lines: string[] = [];
  game = await startServer({ ...o, say: (line) => lines.push(line) });
  expect(lines.some((line) => /deepseek|api key/i.test(line))).toBe(false);
  expect(await get()).toMatchObject({ solo: true, open: false, characterId: null, speed: 1, paused: false });
  expect(game.tick()).toBeGreaterThanOrEqual(9.5 * TICKS_PER_HOUR);
  expect(Object.values(marketStock(game.inside.state)).flat().length).toBeGreaterThan(0);
  expect((await post('enter', person, 'https://elsewhere.invalid')).status).toBe(403);
  expect((await post('time', { speed: 0 })).status).toBe(400);
  expect((await post('time', { speed: 10 })).status).toBe(200);
  expect((await post('time', { paused: true })).status).toBe(200);
  expect(await get()).toMatchObject({ speed: 10, paused: true });
  expect((await post('enter', { ...person, name: 'Mira' })).status).toBe(409);
  expect((await post('enter', { ...person, job: '???' })).status).toBe(400);
  expect((await post('enter', person)).status).toBe(200);
  await vi.waitFor(async () => expect(await get()).toMatchObject({ characterId: 'j1', paused: false }), {
    timeout: 4000,
  });
  expect((await post('enter', { ...person, name: 'Someone' })).status).toBe(409);
  expect((await post('time', { paused: true })).status).toBe(200);
  const s = game.inside.state,
    tick = s.tick;
  expect(audit(s)).toEqual([]);
  expect(s.characters.j1).toMatchObject(person);
  const people = Object.keys(s.characters),
    stock = marketStock(s);
  await game.close();
  game = undefined;
  game = await startServer({ ...o, seed: 200 });
  expect(game.tick()).toBe(tick);
  expect(await get()).toMatchObject({ characterId: 'j1', paused: true });
  expect(game.inside.state.characters.j1).toMatchObject(person);
  expect(Object.keys(game.inside.state.characters)).toEqual(people);
  expect(marketStock(game.inside.state)).toEqual(stock);
  expect(audit(game.inside.state)).toEqual([]);
  expect((await post('time', { paused: false })).status).toBe(200);
  await vi.waitFor(() => expect(game!.tick()).toBeGreaterThan(tick));
});

test('local play refuses a public bind, a different land, and other servers’ saves', async () => {
  const o = options();
  await expect(startServer({ ...o, host: '0.0.0.0' })).rejects.toThrow(/local/);
  const db = new Store(o.dbPath);
  db.saveSnapshot(createWorld(1, 11));
  db.close();
  await expect(startServer(o)).rejects.toThrow(/not made/);
  const fresh = options();
  game = await startServer({ ...fresh, land: 'wild' });
  expect(game.inside.state.rules.buildings.hut).toBeDefined();
  expect(game.tick()).toBeLessThan(7 * TICKS_PER_HOUR);
  await game.close();
  game = undefined;
  await expect(startServer(fresh)).rejects.toThrow(/another run/);
});

test('the first visitor to a local wild game arrives at a hut and stays there after a restart', async () => {
  const o = { ...options(), land: 'wild' as const };
  const original = createWorld(o.seed, o.residents, 'wild');
  expect(original.terrain).not.toContain('path');
  game = await startServer(o);
  const s = game.inside.state;
  const hut = footprint(s.rules, Object.values(s.buildings)[0]!);
  const path = s.terrain.indexOf('path');
  const entry = { x: path % s.width, y: Math.floor(path / s.width) };
  expect(distance(entry, hut)).toEqual(1);
  expect(isWalkable(s, entry)).toBe(true);
  expect((await post('enter', person)).status).toBe(200);
  await vi.waitFor(async () => expect(await get()).toMatchObject({ characterId: 'j1' }), { timeout: 4000 });
  expect((await post('time', { paused: true })).status).toBe(200);
  const at = { ...s.characters.j1!.pos };
  expect(Math.abs(at.x - entry.x) + Math.abs(at.y - entry.y)).toBeLessThanOrEqual(1);
  await game.close();
  game = undefined;
  game = await startServer(o);
  expect(game.inside.state.characters.j1?.pos).toEqual(at);
  expect(game.inside.state.terrain).toEqual(s.terrain);
  expect(audit(game.inside.state)).toEqual([]);
});

test('a regular hosted world retains the original layout and has no single-player endpoints', async () => {
  game = await startServer({ ...options(), solo: undefined });
  expect((await post('time', { paused: true })).ok).toBe(false);
  expect((await post('enter', person)).ok).toBe(false);
  expect(await get()).not.toHaveProperty('solo');
  expect(Object.values(game.inside.state.buildings).find((b) => b.kind === 'market')?.pos).toEqual({ x: 50, y: 42 });
});
