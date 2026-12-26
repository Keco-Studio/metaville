import { afterEach, expect, test } from 'vitest';
import type { ServerMessage } from '@metaville/shared';
import { applyTick, audit, createWorld } from '@metaville/sim';
import { Store, WorldLoop } from '../src';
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
  connect().receive({ t: 'take', resume: true });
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
  for (let n = 0; n < 28; n++) loop.step();
  expect(c.items[0]!.qty).toBe(before - 1);
  expect(store.db.prepare("SELECT COUNT(*) FROM events WHERE type='item_eaten' AND json_extract(body,'$.actorId')='j1'").pluck().get()).toBe(1);
});

test('a saved human driver is restored to routine and gets one handover memory', () => {
  const { loop, a, c, store, s } = setup();
  a.receive({ t: 'take' }); loop.step();
  a.receive({ t: 'act', action: { type: 'eat', item: 'bread' } });
  for (let t = 0; t < 30; t++) loop.step();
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
