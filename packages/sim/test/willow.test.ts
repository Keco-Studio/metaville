import { expect, test } from 'vitest';
import { FRAME, willowId, type WillowBatch, type WillowIntent, type WorldState } from '@metaville/shared';
import { meadow } from '../../shared/src/willow/grounds';
import { goods, Village } from '../../shared/src/willow/village';
import {
  applyTick,
  audit,
  countItem,
  createItem,
  createWorld,
  deserialize,
  destroyItem,
  foundWillowbrook,
  moveCoins,
  optionsFor,
  serialize,
  squareTick,
} from '../src';

function start() {
  const s = createWorld(1, 11, 'settled', 'riverside');
  foundWillowbrook(s);
  s.tick = squareTick(s);
  return s;
}
const robin = { kind: 'character', id: willowId(0) } as const;
const counter = { kind: 'counter', id: 'willowbrook' } as const;
const take: WillowIntent = { op: 'take', person: 0 };
const sell: WillowIntent = { op: 'order', order: { site: 'market', side: 'sell', item: 'bread', qty: 1 } };

function play(s: WorldState, frames: number, ...inputs: WillowIntent[]) {
  const actions = inputs.map((input) => ({ at: 0, input }));
  const batch: WillowBatch = { revision: s.willow!.revision, speed: 1, paused: false, frames, actions };
  applyTick(s, [{ kind: 'willow', batch }]);
}
function trip(s: WorldState, person: number | null) {
  applyTick(s, [{ kind: 'journey', trip: { revision: s.willow!.revision, person } }]);
}
function accounted(s: WorldState) {
  const { people, stock } = s.willow!.village;
  for (const p of people) {
    if (p.id === s.willow!.visitor) continue;
    const id = willowId(p.id);
    const c = s.characters[id]!;
    expect(c.lodged).toBe(true);
    expect(c.coins).toBe(p.coins);
    expect(c.needs.energy).toBe(p.energy);
    for (const k of goods) expect(countItem(s, { kind: 'character', id }, k)).toBe(p.bag[k]);
  }
  for (const k of goods) expect(countItem(s, counter, k)).toBe(stock[k]);
  expect(audit(s)).toEqual([]);
}

test('work, meals and the stall all settle against the inventories carried across the bridge', () => {
  const s = start(),
    c = s.characters[robin.id]!,
    initial = c.coins;
  const doJob = (input: WillowIntent) => {
    play(s, 1, take, input);
    expect(s.willow!.village.people[0].order).not.toBeNull();
    for (let i = 0; i < 18 && s.willow!.village.people[0].order; i++) play(s, 30);
    expect(s.willow!.village.people[0].order).toBeNull();
    accounted(s);
  };
  expect(countItem(s, robin, 'grain')).toBe(2);
  doJob({ op: 'order', order: { site: 'mill' } });
  expect(countItem(s, robin, 'grain')).toBe(0);
  expect(countItem(s, robin, 'flour')).toBe(1);
  doJob({ op: 'order', order: { site: 'bakery' } });
  expect(countItem(s, robin, 'flour')).toBe(0);
  expect(countItem(s, robin, 'bread')).toBe(2);
  doJob(sell);
  expect(c.coins).toBe(initial + 5);
  doJob({ op: 'order', order: { site: 'eat' } });
  expect(countItem(s, robin, 'bread')).toBe(0);
  play(s, 60, sell);
  expect(c.coins).toBe(initial + 5);
  accounted(s);
});

test('replay at different batch boundaries preserves paths, carts, neighbours, manual input and market stock', () => {
  let s = start();
  const view = new Village(meadow().paths);
  for (let n = 0; n < 154; n++) {
    const actions: WillowBatch['actions'] = [];
    if (n === 1) actions.push({ at: 2, input: take }, { at: 4, input: { op: 'walk', x: 0.6, z: 0.8 } });
    if (n === 2)
      actions.push(
        { at: 10, input: { op: 'walk', x: 0, z: 0 } },
        { at: 10, input: { op: 'order', order: { site: 'jetty' } } }
      );
    if (n === 21) actions.push({ at: 1, input: { op: 'take', person: null } });
    if (n === 102 || n === 132) actions.push({ at: 6, input: { op: 'skip' } });
    const batch: WillowBatch = { revision: n, frames: 15 + (n % 44), speed: 2, paused: false, actions };
    for (let i = 0; i < batch.frames; i++) {
      for (const a of actions) if (a.at === i) view.input(a.input);
      view.tick(FRAME);
    }
    applyTick(s, [{ kind: 'willow', batch }]);
    if (n % 13 === 2) s = deserialize(serialize(s));
    if (n % 17 === 0) accounted(s);
  }
  expect(s.willow!.village).toEqual(view.save());
  accounted(s);
});

test('journeys have a single owner, preserve non-stall items and stop home routines from spending twice', () => {
  const s = start(),
    c = s.characters[robin.id]!;
  play(s, 12, take, { op: 'order', order: { site: 'field' } });
  const purse = c.coins;
  trip(s, 0);
  expect(c.lodged).toBe(false);
  expect(c.driver).toBe('human');
  const revision = s.willow!.revision;
  trip(s, 1);
  play(s, 20, { op: 'take', person: 2 });
  expect(s.willow!.revision).toBe(revision);
  expect(s.willow!.visitor).toBe(0);
  const stayed = s.willow!.village.people[1].stride;
  const steps = s.willow!.village.people[0].stride;
  const through = squareTick(s) + 300;
  while (s.tick < through) applyTick(s, []);
  expect(s.willow!.village.people[1].stride).toBeGreaterThan(stayed);
  expect(s.willow!.village.people[0].stride).toBe(steps);
  expect(destroyItem(s, robin, 'grain', 2)).toBe(true);
  createItem(s, robin, 'wood', 3);
  expect(moveCoins(s, robin, counter, 2)).toBe(true);
  trip(s, null);
  expect(s.willow!.village.control).toBe(0);
  const p = s.willow!.village.people[0];
  expect(p.bag.grain).toBe(0);
  expect(p.coins).toBe(purse - 2);
  expect(p.carried).toEqual([{ name: s.rules.items.wood!.name, qty: 3 }]);
  accounted(s);
  trip(s, 0);
  expect(countItem(s, robin, 'wood')).toBe(3);
  expect(c.coins).toBe(purse - 2);
  expect(audit(s)).toEqual([]);
});

test('work cards lead to the real mill and bakery and never list neighbours left at home', () => {
  const s = start();
  trip(s, 0);
  const actions = () => optionsFor(s, robin.id);
  const make = (key: string) => {
    const card = actions().find((o) => o.action.type === 'craft' && o.product === key);
    expect(card?.why).toBeUndefined();
    if (card?.action.type !== 'craft') throw Error('Missing recipe ' + key);
    applyTick(s, [{ kind: 'plan', characterId: robin.id, actions: [card.action] }]);
    const c = s.characters[robin.id]!;
    for (let i = 0; i < 2000 && (c.current || c.plan.length); i++) applyTick(s, []);
    return countItem(s, robin, key);
  };
  expect(
    actions().filter(
      (o) =>
        o.group === 'people' && 'targetId' in o.action && o.action.targetId && s.characters[o.action.targetId]?.lodged
    )
  ).toEqual([]);
  expect(actions().find((o) => o.product === 'grain' && o.action.type === 'gather')?.action.type).toBe('gather');
  expect(actions().find((o) => o.product === 'bread' && o.action.type === 'craft')?.why).toContain('1 flour');
  expect(make('flour')).toBe(1);
  expect(make('bread')).toBe(2);
  trip(s, null);
  expect(s.willow!.village.people[0].bag.bread).toBe(2);
  expect(s.willow!.village.people[0].bag.grain).toBe(0);
  accounted(s);
});
