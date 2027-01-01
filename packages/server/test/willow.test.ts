import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { audit, countItem, squareTick } from '@metaville/sim';
import { MAX_FRAMES } from '@metaville/shared';
import { startServer, type RunningServer } from '../src/main';
import { Store } from '../src/store';

let town: RunningServer | undefined;
const save = () => join(mkdtempSync(join(tmpdir(), 'willowbrook-')), 'world.db');
async function start(dbPath: string) {
  town = await startServer({ dbPath, port: 0, solo: true, willow: true, land: 'settled', seed: 1, residents: 11 });
  return town.inside.state;
}
const origin = () => 'http://127.0.0.1:' + town!.port;
const send = (body: object, path = '/api/willow', from = origin(), writer?: string) =>
  fetch(origin() + path, {
    method: 'POST',
    headers: { origin: from, 'Content-Type': 'application/json', ...(writer ? { 'X-Willow-Writer': writer } : {}) },
    body: JSON.stringify(body),
  });
const road = (revision: number, person: number | null) => send({ revision, person }, '/api/willow/road');
const pick = { at: 0, input: { op: 'take', person: 0 } };
const batch = { revision: 0, frames: 6, speed: 1, paused: false, actions: [pick] };
afterEach(async () => {
  await town?.close();
  town = undefined;
});

test('only local, current, bounded controls can advance the square', async () => {
  const s = await start(save()),
    before = structuredClone(s.willow);
  expect((await send(batch, undefined, 'https://other.invalid')).status).toBe(403);
  for (const bad of [
    { ...batch, frames: MAX_FRAMES + 1 },
    { ...batch, coins: 200 },
    { ...batch, actions: [{ ...pick, at: 7 }] },
    { ...batch, actions: [{ ...pick, at: 3 }, pick] },
    { ...batch, actions: [{ at: 0, input: { op: 'walk', x: 1, z: 1 } }] },
    { ...batch, actions: [{ at: 0, input: { op: 'take', person: 5 } }] },
    {
      ...batch,
      actions: [
        pick,
        { at: 0, input: { op: 'order', order: { site: 'market', side: 'buy', item: 'bread', qty: -1 } } },
      ],
    },
    { ...batch, actions: [0, 1].map((at) => ({ at, input: { op: 'skip' } })) },
  ])
    expect((await send(bad)).status).toBe(400);
  expect((await road(0, null)).status).toBe(409);
  expect((await send({}, '/api/solo/enter')).status).toBe(409);
  expect(s.willow).toEqual(before);
  const results = await Promise.all([send(batch), send(batch)]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  expect(s.willow!.village.control).toBe(0);
  expect(s.willow!.village.frames).toBe(batch.frames);
  expect(s.willow!.revision).toBe(1);
});

test('receipts replay before shutdown and a return trip restores the same purse and stock exactly once', async () => {
  const path = save(),
    s = await start(path),
    robin = s.characters.j1!,
    purse = robin.coins;
  const buy = { at: 1, input: { op: 'order', order: { site: 'market', side: 'buy', item: 'bread', qty: 1 } } };
  for (let i = 0; i < 6; i++) {
    const order = { ...batch, revision: i, actions: i === 0 ? [pick, buy] : [], frames: 45, paused: i === 5 };
    const result = await send(order, undefined, undefined, 'window-a');
    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({ frames: 45 * (i + 1) });
    const tick = s.tick;
    const retried = await send(order, undefined, undefined, 'window-a');
    expect(retried.status).toBe(200);
    expect(await retried.json()).toMatchObject({ frames: 45 * (i + 1), revision: i + 1 });
    expect(s.tick).toBe(tick);
    expect((await send({ ...order, frames: 46 }, undefined, undefined, 'window-a')).status).toBe(409);
    expect((await send(order, undefined, undefined, 'window-b')).status).toBe(409);
    expect((await send(order)).status).toBe(409);
  }
  expect(robin.coins).toBe(purse - 5);
  expect(countItem(s, { kind: 'character', id: 'j1' }, 'bread')).toBe(1);
  expect(s.tick).toBe(squareTick(s));
  expect(audit(s)).toEqual([]);
  // Read the last checkpoint and the actual input log before close() can
  // write a fresh snapshot of the state being tested.
  const copy = new Store(path);
  try {
    const replay = copy.restore()!;
    expect(replay.tick).toBe(s.tick);
    expect(replay.willow).toEqual(s.willow);
    expect(replay.characters.j1).toEqual(robin);
    expect(audit(replay)).toEqual([]);
  } finally {
    copy.close();
  }
  const revision = s.willow!.revision;
  expect((await road(revision, 0)).status).toBe(200);
  expect((await send({ ...batch, revision: revision + 1 })).status).toBe(409);
  expect((await road(revision + 1, 1)).status).toBe(409);
  expect(town!.inside.loop.waitingForTraveller).toBe(true);
  const tick = s.tick;
  await town!.close();
  const back = await start(path);
  expect(back.tick).toBe(tick);
  expect(back.willow!.visitor).toBe(0);
  expect(back.characters.j1!.driver).toBe('human');
  expect(town!.inside.loop.waitingForTraveller).toBe(true);
  expect((await road(revision + 1, null)).status).toBe(200);
  expect((await road(revision + 1, null)).status).toBe(409);
  expect(back.willow!.village.people[0].bag.bread).toBe(1);
  expect(back.willow!.village.people[0].coins).toBe(purse - 5);
  expect(back.willow!.village.control).toBe(0);
  expect(audit(back)).toEqual([]);
});

test('evening and morning skips advance both neighbourhoods, and a paused square reopens paused', async () => {
  const path = save(),
    s = await start(path);
  const order = { ...batch, frames: 0, paused: true, actions: [{ at: 0, input: { op: 'skip' } }] };
  for (const [revision, clock] of [
    [0, 1250],
    [1, 1900],
  ]) {
    expect((await send({ ...order, revision })).status).toBe(200);
    expect(s.willow!.village.clock).toBe(clock);
    expect(s.tick).toBe(squareTick(s));
  }
  const saved = structuredClone(s.willow);
  await town!.close();
  const back = await start(path);
  expect(back.willow).toEqual(saved);
  expect(back.willow!.paused).toBe(true);
  expect(back.tick).toBe(s.tick);
  expect(audit(back)).toEqual([]);
});
