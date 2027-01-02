import type { CharacterView, Place } from '@metaville/shared';
import { Box3, Group, Mesh, Raycaster, Scene, Triangle, Vector3, Vector4 } from 'three';
import { afterEach, expect, test, vi } from 'vitest';
import * as canopy from '../src/three/canopy';
import { Cast } from '../src/three/cast';
import { Effects } from '../src/three/effects';
import { handy } from '../src/three/handover';
import { HOME_ANGLE } from '../src/three/lens';
import type { Resources } from '../src/three/nature';
import { Streets } from '../src/three/paths';
import { Places } from '../src/three/places';
import { Plan } from '../src/three/plan';
import { customerSpot, gaps, keeperPitches, pitches } from '../src/three/shopfront';
import { counterLayout, display } from '../src/three/sites';
import { cell, dist, tile, type World } from '../src/three/space';
import { Together } from '../src/three/together';
import type { Stage } from '../src/three/stage';
import { fieldTask } from '../src/three/tasks';

afterEach(() => vi.unstubAllGlobals());

function town(pond = false) {
  vi.stubGlobal('document', { body: { dataset: {} } });
  const clock = {
    scene: new Scene(),
    now: 0,
    time: 0,
    rooms: [],
    lens: { whole: true, center: { x: 18, z: 17 }, buildings: () => {} },
  };
  const stage = clock as unknown as Stage;
  const world: World = {
    t: 'world',
    world: 'counter',
    tick: 0,
    season: 'spring',
    looks: { nodes: {}, species: {} },
    width: 30,
    height: 30,
    terrain: Array(900).fill('grass'),
    scars: [],
    buildings: [],
    nodes: [],
    characters: [],
    creatures: [],
    piles: [],
    events: [],
    sizes: { bakery: { name: 'Bakery', w: 7, h: 5 }, market: { name: 'Market', w: 8, h: 4 } },
  };
  if (pond) for (let y = 11; y < 13; y++) for (let x = 5; x <= 16; x++) world.terrain[y * 30 + x] = 'water';
  const places = new Places(stage, world);
  const people = new Cast(stage, world, places, { models: new Map() } as Resources);
  return { clock, stage, world, places, people };
}

function resident(id: string, x: number, y: number): CharacterView {
  return {
    id,
    name: id,
    pos: { x, y },
    look: { hair: '#986637', shirt: '#67232e' },
    driver: 'routine',
    facing: 'up',
    status: 'awake',
    job: 'miner',
    doing: 'pausing',
    thought: '',
  };
}

// Nico and Quinn share a simulation tile behind the bakery when the sale goes through.
function bakery() {
  const { clock, places, people } = town();
  const shop: Place = {
    id: 'b555',
    pos: { x: 7, y: 7 },
    kind: 'bakery',
    ownerId: 'owner',
    condition: 95,
    goods: [{ item: 'pie', qty: 3 }],
    sale: { wares: 'pie', open: true },
  };
  const customer = resident('Quinn', 13, 6);
  const helper = { ...customer, id: 'Nico', name: 'Nico', doing: 'selling for Bryn', serves: shop.id };
  people.sync([helper, customer], []);
  places.sync([shop], people.views);
  const house = places.all.get(shop.id)!;
  people.streets.update([house.plan]);
  house.settle(people.streets, []);
  const buyer = people.residents.get(customer.id)!.travel;
  const seller = people.residents.get(helper.id)!.travel;
  const frame = () => {
    clock.now += 1000 / 30;
    people.advance(clock.now, 1 / 30, null);
  };
  frame();
  const buy = () => people.sync([{ ...customer, doing: 'buying pies', buys: shop.id }], []);
  const stop = () => people.sync([customer], []);
  return { people, buyer, seller, shop, helper, customer, frame, buy, stop };
}

test('an offer that vanishes after one frame leaves the buyer free to walk away', () => {
  const { buy, stop, frame, buyer, customer } = bakery();
  buy();
  frame();
  stop();
  for (let i = 0; i < 180; i++) frame();
  expect(buyer.settled).toBe(true);
  expect(dist(buyer.pos, tile(customer.pos))).toBeLessThan(0.1);
});

test.each(['front', 'front and sides'])('a market with water along the %s has a dry place to trade', (wet) => {
  for (const [w, h] of [
    [1, 1],
    [1, 4],
    [2, 1],
    [3, 2],
    [4, 3],
    [7, 5],
    [8, 8],
  ]) {
    const terrain = Array(30 * 30).fill('grass');
    for (let x = 5; x < 9 + w; x++) terrain[(7 + h) * 30 + x] = 'water';
    if (wet === 'front and sides') {
      for (let y = 7; y < 7 + h; y++) {
        terrain[y * 30 + 6] = 'water';
        terrain[y * 30 + 7 + w] = 'water';
      }
    }
    const streets = new Streets({ width: 30, height: 30, terrain } as World);
    const market = new Plan(
      { market: { w, h, name: 'Market' } },
      {
        id: 'market',
        pos: { x: 7, y: 7 },
        kind: 'market',
        ownerId: null,
        condition: 100,
        size: { w, h },
      }
    );
    streets.update([market]);
    const [pitch] = keeperPitches(market, 1, streets);
    const from = tile({ x: 7, y: 6 });
    const to = customerSpot(pitch, (p) => streets.open(p, 0.25) && !!streets.path(from, p));
    expect(to, `${w} by ${h}`).toBeDefined();
    const { x, y } = cell(to!);
    expect(streets.dry(x, y)).toBe(true);
    expect(handy(dist(pitch.spot, to!), pitch.scale, 1)).toBe(true);
    expect(streets.path(from, pitch.spot)).not.toBeNull();
  }
});

test('an outdoor keeper stays the same height as the customer at a narrow or shallow counter', () => {
  for (const [w, h] of [
    [1, 1],
    [1, 4],
    [2, 1],
    [4, 1],
    [3, 2],
    [4, 2],
    [8, 4],
  ]) {
    const { clock, world, places, people } = town();
    const market: Place = {
      id: 'stall',
      kind: 'market',
      ownerId: null,
      condition: 100,
      pos: { x: 7, y: 7 },
      size: { w, h },
      sale: { wares: 'meat', open: true },
      stock: [{ item: 'ore', qty: 8 }],
    };
    world.sizes.market = { name: 'Market', w, h };
    const keeper = { ...resident('Jo', 7, 7 + h), serves: market.id };
    const customer = { ...resident('Quinn', 7, 7 + h), buys: market.id };
    people.sync([keeper, customer], []);
    places.sync([market], people.views);
    const shop = places.all.get(market.id)!;
    people.streets.update([shop.plan]);
    for (let i = 0; i < 75; i++) {
      clock.now += 1000 / 30;
      people.advance(clock.now, 1 / 30, null);
      people.draw(clock.now, 1 / 30);
    }
    const a = people.residents.get(keeper.id)!,
      b = people.residents.get(customer.id)!;
    const label = w + ' × ' + h;
    expect.soft(a.rig.root.scale.y, label).toBeCloseTo(1, 2);
    expect.soft(b.rig.root.scale.y, label).toBeCloseTo(1, 2);
    const apart = dist(a.travel.pos, b.travel.pos);
    expect.soft(apart, label).toBeGreaterThan(0.6);
    expect.soft(handy(apart, a.travel.scale, b.travel.scale), label).toBe(true);
    // Where the coin can be left if the keeper steps away.
    const till = shop.till(b.travel.pos, true);
    expect.soft(till?.y ?? 0, label).toBeGreaterThan(0.79);
    expect.soft(till?.y ?? Infinity, label).toBeLessThan(1.34);
    // The market has a projecting sign as well as a counter. At the smallest
    // stalls its board used to cut right through the customer's back.
    shop.root.updateWorldMatrix(true, true);
    const furniture = shop.root.getObjectsByProperty('isMesh', true);
    for (const person of [a, b]) {
      const { x, z } = person.travel.pos;
      const chest = new Vector3(x, 1.21, z);
      const hits = [1, -1].some((side) => {
        const ray = new Raycaster(chest, new Vector3(0, 0, side), 0, 0.16);
        return ray.intersectObjects(furniture, false).length > 0;
      });
      expect.soft(hits, label + ' ' + person.id).toBe(false);
    }
    people.dispose();
    places.dispose();
  }
});

test('the frame of a market fits its finished awning even on a long narrow plot', () => {
  for (const [w, h] of [
    [1, 4],
    [4, 2],
    [6, 3],
  ]) {
    const { places, people } = town();
    const market: Place = {
      id: 'stall',
      kind: 'market',
      ownerId: null,
      condition: 100,
      pos: { x: 7, y: 7 },
      size: { w, h },
    };
    const shape = (b: Place) => {
      places.sync([b], people.views);
      const { root, outside } = places.all.get(b.id)!;
      root.updateWorldMatrix(true, true);
      return new Box3().setFromObject(outside, true);
    };
    const finished = shape(market);
    // A carpenter should not put up a cottage roof which disappears on opening day.
    for (const step of [2, 4]) {
      const frame = shape({ ...market, site: { step, has: { plank: 10, stone: 4 } } });
      const label = w + ' × ' + h + ' step ' + step;
      expect.soft(frame.max.y, label).toBeGreaterThan(1);
      expect.soft(frame.max.y, label).toBeLessThan(finished.max.y + 0.25);
    }
    people.dispose();
    places.dispose();
  }
});

test('a carpenter mending a market reaches the stall from the dry edges of its plot', () => {
  for (const [w, h] of [
    [1, 4],
    [4, 2],
    [6, 3],
    [8, 4],
  ]) {
    for (const pond of ['dry', 'front', 'three sides']) {
      const { world, places, people } = town();
      const market: Place = {
        id: 'stall',
        kind: 'market',
        ownerId: null,
        condition: 32,
        pos: { x: 7, y: 7 },
        size: { w, h },
      };
      if (pond !== 'dry') for (let x = 6; x <= 7 + w; x++) world.terrain[(7 + h) * world.width + x] = 'water';
      if (pond === 'three sides') {
        for (let y = 7; y < 7 + h; y++) {
          for (const x of [6, 7 + w]) world.terrain[y * world.width + x] = 'water';
        }
      }
      const worker = {
        ...resident('Zuri', 7, pond === 'dry' ? 7 + h : 6),
        job: 'carpenter',
        doing: 'repairing the market',
        works: { building: market.id },
      };
      places.sync([market], people.views);
      const shop = places.all.get(market.id)!;
      const { streets } = people;
      streets.update([shop.plan]);
      shop.settle(streets, []);
      const task = fieldTask(worker, streets, places, { models: new Map() }, 0, 0);
      expect(task.tool).toBe('hammer');
      // Both boots must fit on the bank, including at the back of a one-tile-wide stall.
      expect(streets.open(task.spot, 0.2), [w, h, pond].join(' ')).toBe(true);
      expect(streets.path(tile(worker.pos), task.spot)).not.toBeNull();
      expect(dist(task.spot, task.aim!)).toBeLessThan(1.3);
      // The target must be against a real surface. On a long plot the far
      // edge can be several metres away from any part of the stall.
      shop.root.updateWorldMatrix(true, true);
      const target = new Vector3().copy(task.aim!);
      const triangle = new Triangle(),
        nearest = new Vector3();
      let gap = Infinity;
      shop.outside.traverseVisible((o) => {
        if (!(o instanceof Mesh)) return;
        const { index, attributes } = o.geometry;
        const vertex = (i: number) => index?.getX(i) ?? i;
        const local = o.worldToLocal(target.clone());
        for (let i = 0; i < (index?.count ?? attributes.position.count); i += 3) {
          triangle.setFromAttributeAndIndices(attributes.position, vertex(i), vertex(i + 1), vertex(i + 2));
          triangle.closestPointToPoint(local, nearest);
          gap = Math.min(gap, nearest.applyMatrix4(o.matrixWorld).distanceTo(target));
        }
      });
      expect.soft(gap, [w, h, pond].join(' ')).toBeLessThan(0.2);
      people.dispose();
      places.dispose();
    }
  }
});

test('the first of three keepers can come from the side without walking through the rear post', () => {
  const { places, people } = town();
  const market: Place = {
    id: 'stall',
    kind: 'market',
    ownerId: null,
    condition: 100,
    pos: { x: 11, y: 11 },
    size: { w: 4, h: 8 },
  };
  places.sync([market], people.views);
  const shop = places.all.get(market.id)!;
  const { streets } = people;
  streets.update([shop.plan]);
  shop.settle(streets, []);
  const [keeper] = keeperPitches(shop.plan, 3, streets);
  const start = tile({ x: 10, y: 11 });
  const path = streets.path(start, keeper.spot);
  expect(path).not.toBeNull();
  shop.root.updateWorldMatrix(true, true);
  const frame = shop.outside.getObjectsByProperty('isMesh', true);
  const waist = new Vector3(start.x, 0.88, start.z);
  for (const p of path!) {
    const end = new Vector3(p.x, waist.y, p.z);
    const ray = new Raycaster(waist, end.clone().sub(waist).normalize(), 0, waist.distanceTo(end));
    expect(ray.intersectObjects(frame, false).length).toBe(0);
    waist.copy(end);
  }
  expect(dist(waist, keeper.spot)).toBeLessThan(0.01);
  people.dispose();
  places.dispose();
});

test('a distant wage appears only in the recipient’s hand, one payment at a time', () => {
  const { clock, stage, world, places, people } = town();
  const effects = new Effects(stage, people, world);
  const owner = resident('Bryn', 6, 7);
  const seller = resident('Nico', 12, 7);
  people.sync([owner, seller], []);
  places.sync([], people.views);
  people.streets.update([]);
  const receiver = people.residents.get(seller.id)!;
  const payer = people.residents.get(owner.id)!;
  let receipts = 0;
  for (let f = 0; f < 90; f++) {
    clock.now = (f * 1000) / 30;
    clock.time = f / 30;
    if (f === 8 || f === 15) effects.pass([{ from: owner.id, to: seller.id, what: 'coin' }]);
    people.advance(clock.now, 1 / 30, null);
    people.draw(clock.now, 1 / 30);
    effects.update(clock.now, f);
    const shown = effects.root.children.filter((o) => o.visible && o.scale.x > 0.05);
    expect(shown.length).toBeLessThanOrEqual(1);
    if (shown.length) {
      expect(receiver.pose.held).toBeDefined();
      expect(payer.pose.held).toBeUndefined();
      expect(shown[0].position.distanceTo(receiver.pose.held!)).toBeLessThan(0.05);
      expect(shown[0].position.y).toBeLessThan(1.5);
      receipts++;
    }
  }
  expect(receipts).toBeGreaterThan(10);
  expect(receiver.pose.held).toBeUndefined();
  expect(effects.root.children).toHaveLength(0);
});

test.each(['gift', 'swap'] as const)('both people have time to get up before a %s changes hands', (what) => {
  const { clock, stage, world, places, people } = town();
  const effects = new Effects(stage, people, world);
  const giver = resident('Malik', 8, 7),
    receiver = resident('Tala', 9, 7);
  giver.facing = 'right';
  receiver.facing = 'left';
  receiver.doing = 'resting in the grass';
  if (what === 'swap') giver.doing = receiver.doing;
  people.sync([giver, receiver], []);
  places.sync([], people.views);
  people.streets.update([]);
  const a = people.residents.get(giver.id)!,
    b = people.residents.get(receiver.id)!;
  const deal = [{ from: giver.id, to: receiver.id, what: 'berries' }];
  if (what === 'swap') deal.push({ from: receiver.id, to: giver.id, what: 'bread' });
  const seen = new Map<Group, Vector3>();
  const held = new Map<Group, number>();
  let jump = 0;
  try {
    for (let f = 0; f < 275; f++) {
      clock.time = f / 30;
      clock.now = clock.time * 1000;
      if (f === 110) {
        expect(b.pose.seated).toBe(true);
        effects.pass(deal);
      }
      people.advance(clock.now, 1 / 30, null);
      people.draw(clock.now, 1 / 30);
      effects.update(clock.now, f);
      for (const item of effects.root.children) {
        if (!(item instanceof Group) || !item.visible || item.scale.x < 0.05) continue;
        const prev = seen.get(item);
        if (prev) jump = Math.max(jump, prev.distanceTo(item.position));
        seen.set(item, item.position.clone());
        if (a.pose.held && b.pose.held) held.set(item, (held.get(item) ?? 0) + 1);
      }
    }
    expect(seen.size).toBe(deal.length);
    expect(jump).toBeLessThan(0.24);
    for (const item of seen.keys()) expect(held.get(item) ?? 0).toBeGreaterThan(20);
    expect(effects.root.children).toHaveLength(0);
  } finally {
    effects.dispose();
    people.dispose();
    places.dispose();
  }
});

test.each(['giver', 'receiver'] as const)('a passer crossing the %s’s tile cannot cut a gift short', (side) => {
  const { clock, stage, world, places, people } = town();
  const effects = new Effects(stage, people, world);
  const giver = resident('Malik', 8, 7);
  const receiver = resident('Tala', 9, 7);
  const crossing = side === 'giver' ? giver : receiver;
  const passer = resident('Cleo', crossing.pos.x, 5);
  giver.facing = 'right';
  receiver.facing = 'left';
  giver.doing = receiver.doing = passer.doing = 'resting in the grass';
  people.sync([giver, receiver, passer], []);
  places.sync([], people.views);
  people.streets.update([]);
  const partner = people.residents.get(crossing.id)!;
  const other = people.residents.get(side === 'giver' ? receiver.id : giver.id)!;
  let held = 0,
    drift = 0;
  try {
    for (let f = 0; f < 256; f++) {
      clock.now = (f * 1000) / 30;
      clock.time = f / 30;
      if (f === 110) effects.pass([{ from: giver.id, to: receiver.id, what: 'berries' }]);
      // At 4× the walking order crosses their tile while the person is still getting up two tiles away.
      if (f >= 150 && f <= 156 && f % 2 === 0) {
        people.sync([{ ...passer, doing: 'out for a walk', pos: { x: passer.pos.x, y: 6 + (f - 150) / 2 } }], []);
      }
      people.advance(clock.now, 1 / 30, null);
      people.draw(clock.now, 1 / 30);
      effects.update(clock.now, f);
      if (f >= 110 && f <= 184) drift = Math.max(drift, dist(partner.travel.pos, tile(crossing.pos)));
      if (partner.pose.held && other.pose.held) held++;
    }
    expect(drift).toBeLessThan(0.03);
    expect(held).toBeGreaterThan(25);
    expect(effects.root.children).toHaveLength(0);
    expect(dist(people.residents.get(passer.id)!.travel.pos, tile({ x: passer.pos.x, y: 9 }))).toBeLessThan(0.05);
  } finally {
    effects.dispose();
    people.dispose();
    places.dispose();
  }
});

test('at 4× a late shopper reaching a busy counter does not jump across town', () => {
  const { clock, stage, places, people } = town();
  const market: Place = {
    id: 'stall',
    kind: 'market',
    pos: { x: 23, y: 7 },
    size: { w: 4, h: 2 },
    ownerId: null,
    condition: 100,
    stock: [{ item: 'wood', qty: 6 }],
  };
  const buyer = resident('Tala', 3, 24);
  buyer.doing = 'resting outside a home';
  const first = { ...resident('Hal', 24, 9), buys: market.id, doing: 'buying fish' };
  people.sync([first, buyer], []);
  places.sync([market], people.views);
  people.streets.update([places.all.get(market.id)!.plan]);
  const { travel } = people.residents.get(buyer.id)!;
  let worst = 0;
  try {
    // Riverside, seed 37. Tala gets up for a long walk. There is already a buyer at the counter
    // when the shop becomes known. The old fallback stranded her 32 m away until the order ended.
    const path = [
      ...Array.from({ length: 19 }, (_, i) => ({ x: i + 4, y: 24 })),
      ...Array.from({ length: 10 }, (_, i) => ({ x: 22, y: 23 - i })),
      ...Array.from({ length: 6 }, (_, i) => ({ x: 23, y: 14 - i })),
    ];
    for (let f = 0; f < 420; f++) {
      clock.now = (f * 1000) / 30;
      clock.time = f / 30;
      const i = (f - 150) / 3;
      if (f === 147) people.sync([{ ...buyer, doing: 'on the way to buy wood' }], []);
      if (Number.isInteger(i) && path[i])
        people.sync(
          [{ ...buyer, pos: path[i], doing: 'on the way to buy wood', buys: i >= 22 ? market.id : undefined }],
          []
        );
      if (f === 267) people.sync([{ ...buyer, doing: 'pausing', pos: { x: 23, y: 9 } }], []);
      const before = { ...travel.pos };
      people.advance(clock.now, 1 / 30, null);
      people.draw(clock.now, 1 / 30);
      if (f === 144) expect(people.residents.get(buyer.id)!.pose.seated).toBe(true);
      if (f >= 147) worst = Math.max(worst, dist(before, travel.pos));
    }
    expect(worst).toBeLessThan(1);
    expect(dist(travel.pos, tile({ x: 23, y: 9 }))).toBeLessThan(0.05);
  } finally {
    people.dispose();
    places.dispose();
  }
});

test('every kind on sale fits beside the spaces for the keepers to pass it over', () => {
  const stock = ['fish', 'berries', 'ore', 'bread', 'grain', 'pie', 'wood', 'plank', 'apple'].map((item, i) => ({
    item,
    qty: i + 1,
  }));
  for (const [w, h] of [
    [1, 1],
    [3, 2],
    [8, 4],
  ]) {
    const plan = new Plan(
      { market: { w, h, name: 'Market' } },
      {
        id: 'shop',
        pos: { x: 5, y: 5 },
        kind: 'market',
        ownerId: null,
        condition: 100,
        stock,
      }
    );
    const streets = new Streets({ width: 30, height: 30, terrain: Array(900).fill('grass') } as World);
    streets.update([plan]);
    for (const n of [1, 2, 3]) {
      const gapsInStock = gaps(plan, keeperPitches(plan, n, streets));
      const { cells, rows, size, stacks } = counterLayout(plan.counter!.w - 0.413, stock, gapsInStock);
      expect(stacks).toEqual(stock);
      expect(cells.length * rows).toBeGreaterThanOrEqual(stock.length);
      expect(size).toBeGreaterThan(0);
      for (const cell of cells)
        for (const gap of gapsInStock)
          expect(Math.abs(cell.x - gap.x)).toBeGreaterThanOrEqual((cell.w + gap.w) / 2 - 1e-6);
    }
  }
});

test('a table beside the bakery leaves the door and the approach to the seller clear', () => {
  const streets = new Streets({ width: 30, height: 30, terrain: Array(900).fill('grass') } as World);
  const plan = new Plan(
    { bakery: { name: 'Bakery', w: 7, h: 5 } },
    {
      id: 'bakery',
      kind: 'bakery',
      pos: { x: 7, y: 7 },
      ownerId: 'Bryn',
      condition: 100,
    }
  );
  streets.update([plan]);
  const pitch = pitches(plan, streets, [], true)[0];
  expect(pitch.table).toBeDefined();
  streets.insert(pitch.table!);
  const from = tile({ x: 13, y: 6 });
  expect(streets.open(pitch.table!, 0.05)).toBe(false);
  expect(streets.path(from, plan.door)).not.toBeNull();
  expect(streets.open(pitch.spot, 0.25)).toBe(true);
  expect(customerSpot(pitch, (p) => streets.open(p, 0.25) && !!streets.path(from, p))).toBeDefined();
});

test('the pies wait for the buyer to walk round the bakery and change hands before the buyer leaves', () => {
  const { buy, stop, frame, buyer, seller, customer, helper, people, shop } = bakery();
  buy();
  frame();
  stop();
  people.deal(shop.ownerId!, customer.id, shop.id, helper.id);
  people.served(helper.id, customer.id);
  const waiting = () => people.awaited(helper.id, customer.id);
  expect(waiting()).toBe(true);
  let steps = 0;
  while (waiting() && steps++ < 180) {
    const last = { ...buyer.pos };
    frame();
    expect(dist(buyer.pos, last)).toBeLessThan(0.45);
    expect(people.streets.open(buyer.pos, 0.08)).toBe(true);
  }
  expect(waiting()).toBe(false);
  expect(dist(buyer.pos, seller.pos)).toBeGreaterThan(0.65);
  expect(dist(buyer.pos, seller.pos)).toBeLessThan(1.65);
  for (let i = 0; i < 300; i++) frame();
  expect(dist(buyer.pos, tile(customer.pos))).toBeLessThan(0.1);
});

test('stock counts stay in view between three keepers at a narrow market', () => {
  const { world, people } = town();
  // Ten totals from a saved town, in the order the market receives them.
  const names = ['ore', 'grain', 'wood', 'herbs', 'fish', 'berries', 'plank', 'stone', 'meat', 'tool'];
  const stock = [62, 57, 54, 48, 46, 40, 10, 3, 2, 2].map((qty, i) => ({ item: names[i], qty }));
  const plan = new Plan(world.sizes, {
    id: 'k',
    pos: { x: 7, y: 7 },
    size: { w: 4, h: 2 },
    kind: 'market',
    condition: 100,
    ownerId: null,
    stock,
  });
  people.streets.update([plan]);
  const openings = gaps(plan, keeperPitches(plan, 3, people.streets)),
    counter = plan.counter!;
  const displayGroup = new Group();
  const tags = vi.spyOn(canopy, 'stockTag');
  try {
    display(displayGroup, counter, stock, openings, plan.small);
    expect(tags.mock.calls.map((call) => call[4])).toEqual(stock.map((o) => o.qty));
    displayGroup.updateMatrixWorld(true);
    // Sight lines to the centre and either side of each number in the default view.
    // Stop just before the label so that only the produce and trays in front count.
    const pitch = 0.717,
      dir = new Vector3(
        Math.sin(HOME_ANGLE) * Math.cos(pitch),
        Math.sin(pitch),
        Math.cos(HOME_ANGLE) * Math.cos(pitch)
      );
    const ray = new Raycaster();
    ray.far = 3 - 0.058;
    for (const [i, [, x, y, z, , width, depth]] of tags.mock.calls.entries()) {
      const dx = 0.075 * Math.min(1, width / 0.485, depth / 0.495);
      const clear = [-dx, 0, dx].filter((u) => {
        ray.set(new Vector3(x + u, y, z).addScaledVector(dir, 3), dir.clone().negate());
        return ray.intersectObject(displayGroup).length === 0;
      });
      expect.soft(clear.length, stock[i].item).toBeGreaterThanOrEqual(2);
    }
  } finally {
    tags.mockRestore();
  }
});

test('a third keeper can lean over a stocked 4×2 counter without putting an arm through it', () => {
  const { clock, stage, world, places, people } = town();
  const market: Place = {
    id: 'stall',
    kind: 'market',
    pos: { x: 7, y: 7 },
    size: { w: 4, h: 2 },
    ownerId: null,
    condition: 100,
    stock: ['ore', 'berries', 'fish', 'pie', 'wood', 'bread', 'stone'].map((item, i) => ({ item, qty: 1 + 5 * i })),
  };
  const effects = new Effects(stage, people, world);
  const sellers = ['Jo', 'Lin', 'Uma'].map((id, i) => ({ ...resident(id, 7 + i, 9), serves: market.id }));
  const buyer = resident('Pax', 7, 9);
  const seller = sellers[2];
  people.sync([...sellers, { ...buyer, buys: market.id }], []);
  places.sync([market], people.views);
  const house = places.all.get(market.id)!;
  people.streets.update([house.plan]);
  const arm = new Raycaster();
  const solid: Mesh[] = [];
  const sellerFigure = people.residents.get(seller.id)!;
  const buyerFigure = people.residents.get(buyer.id)!;
  let reaching = 0,
    blocked = 0;
  for (let f = 0; f < 200; f++) {
    clock.now = (f * 1000) / 30;
    clock.time = f / 30;
    if (f === 78) {
      people.sync([buyer], []);
      effects.pass([
        { from: seller.id, to: buyer.id, what: 'ore' },
        { from: buyer.id, to: seller.id, what: 'coin' },
      ]);
      people.deal('owner', buyer.id, market.id, seller.id);
    }
    people.advance(clock.now, 1 / 30, null);
    people.draw(clock.now, 1 / 30);
    effects.update(clock.now, f);
    if (f % 6 || !sellerFigure.pose.held || !buyerFigure.pose.held) continue;
    if (!solid.length) {
      house.root.updateWorldMatrix(true, true);
      house.root.traverseVisible((o) => {
        if (o instanceof Mesh) solid.push(o);
      });
    }
    for (const a of [sellerFigure, buyerFigure]) {
      reaching++;
      // Trace the forearm through the actual display while handing over ore and payment.
      for (const { elbow, palm } of a.rig.arms) {
        const start = elbow.getWorldPosition(new Vector3()),
          toward = palm.getWorldPosition(new Vector3()).sub(start);
        arm.far = toward.length();
        arm.set(start, toward.normalize());
        if (arm.intersectObjects(solid, false).length) blocked++;
      }
    }
  }
  expect(reaching).toBeGreaterThan(10);
  expect(blocked).toBe(0);
});

test.each([
  { w: 3, h: 2, onDuty: 1, arriving: 1, pond: false },
  { w: 2, h: 1, onDuty: 1, arriving: 1, pond: false },
  { w: 3, h: 2, onDuty: 2, arriving: 1, pond: false },
  { w: 3, h: 2, onDuty: 1, arriving: 2, pond: true },
  { w: 8, h: 4, onDuty: 1, arriving: 2, pond: false },
])(
  'at a $w×$h stall $arriving more keepers join $onDuty without crossing each other or interrupting a sale',
  ({ w, h, onDuty, arriving, pond }) => {
    const { clock, stage, world, places, people } = town();
    const effects = new Effects(stage, people, world);
    const market: Place = {
      id: 'stall',
      kind: 'market',
      pos: { x: 11, y: 11 },
      size: { w, h },
      condition: 100,
      ownerId: null,
      stock: [
        { item: 'ore', qty: 8 },
        { item: 'grain', qty: 20 },
      ],
    };
    const front = market.pos.y + h;
    if (pond) {
      for (let x = 10; x < 12 + w; x++) world.terrain[front * world.width + x] = 'water';
    }
    const row = pond ? 10 : front;
    const sellers = Array.from({ length: onDuty + arriving }, (_, i) => ({
      ...resident('keeper' + i, 11 + i, row),
      serves: market.id,
    }));
    const late = sellers.slice(onDuty);
    const buyer = resident('Quinn', 11, row);
    people.sync(
      [
        ...sellers.slice(0, onDuty),
        ...late.map((v, i) => resident(v.id, 11 + i, pond ? 8 : front + 2)),
        { ...buyer, buys: market.id },
      ],
      []
    );
    places.sync([market], people.views);
    const house = places.all.get(market.id)!;
    people.streets.update([house.plan]);
    house.settle(people.streets, []);
    const keepers = sellers.map(({ id }) => people.residents.get(id)!);
    const jo = keepers[0];
    const guest = people.residents.get(buyer.id)!;
    let gap = Infinity,
      drift = 0,
      together = 0;
    let start = { x: 0, z: 0 };
    for (let f = 1; f <= 240; f++) {
      clock.now = (f * 1000) / 30;
      clock.time = f / 30;
      if (f === 78) {
        start = { ...jo.travel.pos };
        people.sync([buyer], []);
        effects.pass([
          { from: jo.id, to: buyer.id, what: 'ore' },
          { from: buyer.id, to: jo.id, what: 'coin' },
        ]);
        people.deal('owner', buyer.id, market.id, jo.id);
      }
      if (f === 96) people.sync(late, []);
      people.advance(clock.now, 1 / 30, null);
      people.draw(clock.now, 1 / 30);
      effects.update(clock.now, f);
      if (f < 96) continue;
      if (guest.pose.held && jo.pose.held) {
        together++;
        drift = Math.max(drift, dist(start, jo.travel.pos));
      }
      for (const [j, a] of keepers.entries()) {
        for (const b of keepers.slice(j + 1)) gap = Math.min(gap, dist(a.travel.pos, b.travel.pos));
      }
    }
    expect(together).toBeGreaterThan(20);
    expect(drift).toBeLessThan(0.02);
    expect(keepers.every((a) => a.travel.settled)).toBe(true);
    expect(gap).toBeGreaterThan(0.45);
  }
);

test.each(['one keeper', 'two keepers', 'water in front'])(
  'three customers take turns at the actual seller with %s',
  (layout) => {
    const pond = layout === 'water in front';
    const { clock, stage, world, places, people } = town(pond);
    const market: Place = {
      id: 'b401',
      kind: 'market',
      pos: { x: 7, y: 7 },
      condition: 100,
      ownerId: null,
      stock: [
        { item: 'fish', qty: 16 },
        { item: 'berries', qty: 13 },
        { item: 'ore', qty: 14 },
      ],
    };
    const effects = new Effects(stage, people, world);
    // The customers line up and their sales arrive in a different order.
    const row = pond ? 6 : 11;
    const seller = { ...resident('Jo', 7, row), serves: market.id };
    const buyers = [resident('Malik', 11, row), resident('Tala', 12, row), resident('Quinn', 10, row)];
    // The second keeper can draw a customer to the wrong part of the counter.
    // The sale event names Jo as the one who actually receives the money.
    const other = { ...resident('Rune', 11, 11), serves: market.id };
    people.sync(
      [seller, ...(layout === 'two keepers' ? [other] : []), ...buyers.map((b) => ({ ...b, buys: market.id }))],
      []
    );
    places.sync([market], people.views);
    people.streets.update([places.all.get(market.id)!.plan]);
    const sales = [
      [buyers[2], 'fish'],
      [buyers[0], 'berries'],
      [buyers[1], 'ore'],
    ] as const;
    const served = new Set<string>();
    let simultaneous = 0,
      signs = 0,
      seated = 0,
      wet = 0;
    for (let f = 0; f < 540; f++) {
      clock.now = (f * 1000) / 30;
      clock.time = f / 30;
      const index = (f - 78) / 6;
      if (sales[index]) {
        const [buyer, what] = sales[index];
        // The simulation can have moved on to chatting before the queue clears.
        people.sync([{ ...buyer, doing: 'keeping Jo company' }], []);
        effects.pass([
          { from: seller.id, to: buyer.id, what },
          { from: buyer.id, to: seller.id, what: 'coin' },
        ]);
        people.deal('owner', buyer.id, market.id, seller.id);
      }
      people.advance(clock.now, 1 / 30, null);
      people.draw(clock.now, 1 / 30);
      effects.update(clock.now, f);
      const shown = effects.root.children.filter((o) => o.visible && o.scale.x > 0.05);
      simultaneous = Math.max(simultaneous, shown.length);
      const here = buyers.map((b) => people.residents.get(b.id)!);
      for (const guest of here) {
        if (guest.errand && guest.rig.body.position.y < -0.5) seated++;
        const { x, y } = cell(guest.travel.pos);
        if (!people.streets.dry(x, y)) wet++;
      }
      signs = Math.max(signs, here.filter((a) => a.shown === 'trade').length);
      if (shown.length) {
        const hands = here.filter((guest) => guest.pose.held);
        expect(hands).toHaveLength(1);
        expect(hands[0].shown).toBe('trade');
        expect(people.residents.get(seller.id)!.shown).toBe('trade');
        served.add(hands[0].id);
      }
    }
    expect.soft(simultaneous).toBe(1);
    expect.soft(seated).toBe(0);
    expect.soft(wet).toBe(0);
    expect(served).toEqual(new Set(buyers.map((b) => b.id)));
    expect(signs).toBe(1);
    for (const b of buyers) expect(people.residents.get(b.id)!.errand).toBeUndefined();
  }
);

test.each(['Malik', 'Tala'])('follow view keeps both people visible through the gift when following %s', (watch) => {
  const { clock, stage, world, places, people } = town();
  const effects = new Effects(stage, people, world),
    together = new Together(stage);
  const giver = resident('Malik', 8, 7),
    receiver = resident('Tala', 9, 7);
  giver.facing = 'right';
  receiver.facing = 'left';
  giver.doing = receiver.doing = 'resting beside the road';
  const partner = new Vector4(0, 0, 0, 0);
  Object.assign(stage, { partner });
  const sync = () => people.sync([giver, receiver], []);
  sync();
  places.sync([], people.views);
  people.streets.update([]);
  const followed = people.residents.get(watch)!;
  const other = people.residents.get(watch === giver.id ? receiver.id : giver.id)!;
  const draw = (n: number, focus = true) => {
    for (let i = 0; i < n; i++) {
      clock.time += 1 / 30;
      clock.now = clock.time * 1000;
      people.advance(clock.now, 1 / 30, watch);
      together.update(1 / 30, people, effects, watch, focus ? followed.travel.pos : undefined);
      people.draw(clock.now, 1 / 30);
      effects.update(clock.now, Math.round(clock.time * 5));
    }
  };
  try {
    draw(95);
    expect(partner.w).toBe(0);
    giver.doing = 'keeping Tala company';
    sync();
    draw(4);
    expect(partner.w).toBeGreaterThan(0);
    expect(partner.w).toBeLessThan(1);
    draw(9);
    expect(partner.w).toBe(1);
    giver.doing = 'pausing';
    sync();
    effects.pass([{ from: giver.id, to: receiver.id, what: 'berries' }]);
    let visible = 0;
    for (let f = 0; f < 127; f++) {
      draw(1);
      if (!effects.root.children.some((c) => c instanceof Group && c.visible && c.scale.x > 0.05)) continue;
      visible++;
      expect(partner.w).toBe(1);
      expect(dist(partner, other.travel.pos)).toBeLessThan(0.001);
    }
    expect(visible).toBeGreaterThan(20);
    expect(partner.w).toBe(0);
    Object.assign(stage, { still: true });
    receiver.doing = 'listening to Malik play';
    sync();
    draw(1);
    expect(partner.w).toBe(1);
    draw(1, false);
    expect(partner.w).toBe(0);
    receiver.pos = { x: 12, y: 7 };
    sync();
    draw(2);
    expect(partner.w).toBe(0);
  } finally {
    effects.dispose();
    people.dispose();
    places.dispose();
  }
});
