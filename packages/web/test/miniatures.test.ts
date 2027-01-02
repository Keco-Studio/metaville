import { describe, expect, test } from 'vitest';
import { drawBow, Pose } from '../src/three/pose';
import type { CharacterView } from '@metaville/shared';
import { Travel } from '../src/three/travel';
import type { Stage } from '../src/three/stage';
import type { Streets } from '../src/three/paths';
import { toolModel } from '../src/three/implements';
import { Box3, Group, Line3, Mesh, Raycaster, Vector3, type Object3D } from 'three';
import { hen, henPose, kitten } from '../src/three/yardpets';
import { kingfisher } from '../src/three/wings';
import { Beast } from '../src/three/beasts';
import { bag, duration, price, speed, trade, Village } from '../../shared/src/willow/village';
import { FRAME } from '../../shared/src/willow/orders';
import { nature } from '../src/willow/nature';
import { at, benches, dist, ground, sites } from '../../shared/src/willow/landmarks';
import { WillowInn } from '../src/willow/inn';
import { houses } from '../src/willow/houses';
import { Actors } from '../src/willow/people';
import { VillageSet } from '../src/willow/set';
import { millstone, hopper } from '../src/three/stations';
import { Art, group, tau } from '../src/three/art';
import { figure, detail, type Model } from '../src/three/figure';
import { good } from '../src/three/goods';
import { blink } from '../src/three/visage';
import { reach, relax } from '../src/three/grip';
import { eyeLine, upperArm, lowerArm } from '../src/three/anatomy';
import { step } from '../src/three/limbs';

function guests() {
  const set = new VillageSet();
  const sim = new Village(set.paths);
  const shell = set.place('inn', 0.049);
  const people = new Actors(set, sim);
  const inn = new WillowInn(set, people);
  const pose = (focus = sim.people[0], still = false) => {
    people.update(1 / 30, sim.seconds, still);
    inn.update(-0.205, focus, false, still);
  };
  return { sim, people, shell, inn, pose };
}

describe('the inn is a view of the same guests and clock', () => {
  test('a whole night includes the stairs in both directions and five separate beds', () => {
    const { sim, people, shell, inn, pose } = guests();
    sim.skip();
    const heights: number[] = [];
    const record = () => {
      sim.tick(1 / 30);
      pose();
      if (inn.open) {
        const feet = inn.root.worldToLocal(people.actors[0].g.position.clone());
        heights.push(feet.y);
      }
    };
    for (let i = 0; i < 1350; i++) record();
    expect(heights.filter((y) => y > 0.25 && y < 2.55).length).toBeGreaterThan(10);
    expect(shell.visible).toBe(false);
    expect(inn.upstairs).toBe(true);
    const beds = people.actors.map((a) => a.g.position.x);
    for (const [i, a] of people.actors.entries()) {
      expect(sim.people[i].asleep).toBe(true);
      expect(a.hat.visible).toBe(false);
      expect(a.g.visible).toBe(true);
      expect(a.body.rotation.x).toBeCloseTo(-Math.PI / 2);
      // In particular, people who brought a basket must release its
      // grip before lying down. The head should come to rest on a pillow.
      const head = a.g.worldToLocal(a.face.model.getWorldPosition(new Vector3()));
      expect(head.z).toBeCloseTo(-0.778, 2);
      expect(head.y).toBeGreaterThan(0.26);
      expect(head.y).toBeLessThan(0.31);
      expect(a.tunic.visible).toBe(true);
      for (const arm of a.arms) {
        expect(arm.wrist.visible).toBe(false);
        const hand = a.g.worldToLocal(arm.palm.getWorldPosition(new Vector3()));
        expect(hand.y).toBeLessThan(0.34);
      }
      if (i > 0) expect(beds[i] - beds[i - 1]).toBeGreaterThan(0.85);
    }
    // Inspecting the taproom, turning the camera, then refollowing must
    // leave the same guests upstairs and the saved model untouched.
    const save = JSON.stringify(sim.save());
    inn.floor = false;
    inn.update(1.4, null, true, false);
    expect(people.actors.every((a) => !a.g.visible)).toBe(true);
    pose();
    expect(people.actors.every((a) => a.g.visible)).toBe(true);
    expect(JSON.stringify(sim.save())).toEqual(save);
    heights.length = 0;
    while (sim.night && (sim.minute > 720 || sim.minute < 331)) sim.tick(1 / 30);
    for (let j = 0; j < 262; j++) record();
    expect(heights.filter((y) => y > 0.25 && y < 2.55).length).toBeGreaterThan(10);
    expect(shell.visible).toBe(true);
    expect(inn.open).toBe(false);
    expect(people.actors.every((a) => a.hat.visible && a.g.visible && a.sh.visible)).toBe(true);
  });
  test('the five guests walk out at dawn without dodging people still in the inn', () => {
    const { sim, people, inn } = guests();
    sim.skip();
    while (sim.minute > 720 || sim.minute < 340) sim.tick(1 / 30);
    expect(sim.people.every((c) => c.asleep)).toBe(true);
    const outside = new Set<number>();
    let longest = 0;
    for (let frame = 0; frame < 205; frame++) {
      const previous = people.actors.map((a) => (a.g.visible && !a.inside ? a.g.position.clone() : null));
      sim.tick(1 / 30);
      people.update(1 / 30, sim.seconds, false);
      inn.update(-0.205, null, frame % 60 < 30, false);
      for (const [id, actor] of people.actors.entries()) {
        const from = previous[id];
        if (actor.inside || !from || !sim.people[id].moving) continue;
        outside.add(id);
        longest = Math.max(longest, from.distanceTo(actor.g.position));
      }
    }
    expect(outside.size).toBe(5);
    // A normal step here covers about 7 cm. Allow room to turn and pass.
    expect(longest).toBeLessThan(0.16);
  });
  test('guests who reach the inn between the same two frames enter one at a time', () => {
    const { sim, people, inn } = guests();
    sim.skip();
    const p = sites.inn.goal;
    const pair = [sim.people[1], sim.people[3]];
    for (const [index, c] of pair.entries()) {
      c.at = at(p.x, p.z + 2.3 + index * 0.14);
      expect(sim.assign(c, { site: 'sleep' })).toBeNull();
    }
    const [a, b] = pair.map((c) => people.actors[c.id]);
    // 4× play on a device producing 15 frames a second.
    for (let i = 0; i < 10; i++) {
      for (let j = 0; j < 8; j++) sim.tick(1 / 30);
      people.update(8 / 30, sim.seconds, false);
      inn.update(-0.205, null, true, false);
      if (a.inside || b.inside) expect(a.g.position.distanceTo(b.g.position)).toBeGreaterThan(0.4);
    }
    expect(a.inside && b.inside).toBe(true);
  });
  test('a visitor can reach the seat by the hearth and return past an occupied stool', () => {
    const { sim, people, inn, pose } = guests();
    const ivy = sim.people[3],
      finn = sim.people[4];
    for (const c of [ivy, finn])
      Object.assign(c, { at: { ...sites.inn.goal }, order: { site: 'inn' }, walk: [], moving: false, left: 6 });
    pose(ivy);
    // Seat Finn first and check all positions on Ivy's route both ways.
    const other = people.actors[finn.id],
      visitor = people.actors[ivy.id];
    other.arrival = -4;
    visitor.arrival = 0;
    const minimum = [Infinity, Infinity];
    for (let i = 0; i < 179; i++) {
      sim.seconds = i / 30;
      ivy.left = 6 - sim.seconds;
      pose(ivy);
      const phase = Number(i > 90);
      minimum[phase] = Math.min(minimum[phase], other.g.position.distanceTo(visitor.g.position));
      if (i === 80) {
        expect(inn.motion.has(ivy)).toBe(false);
        expect(visitor.legs[0].rotation.x).toBeLessThan(-1);
      }
    }
    expect(Math.min(...minimum)).toBeGreaterThan(0.88);
    expect(inn.motion.get(ivy)).toBe('Leaving the inn');
  });
  test('a loaded sleeper, a reduced-motion guest and a cancelled rest have stable poses', () => {
    const { sim, people, inn, pose } = guests();
    const c = sim.people[1],
      actor = people.actors[c.id];
    Object.assign(c, { asleep: true, at: { ...sites.inn.goal }, walk: [], moving: false, order: null });
    pose(c);
    const inBed = actor.g.position.clone();
    expect(inn.upstairs).toBe(true);
    pose(c, true);
    expect(actor.g.position.distanceTo(inBed)).toBeLessThan(0.001);
    sim.take(c);
    pose(c, true);
    expect(actor.body.position.toArray()).toEqual([0, 0, 0]);
    expect(actor.g.scale.x).toBe(1);
    expect(actor.tunic.visible).toBe(true);
    expect(inn.open).toBe(false);
    Object.assign(c, { order: { site: 'inn' }, left: 5 });
    pose(c, true);
    expect(inn.open).toBe(true);
    expect(inn.upstairs).toBe(false);
    expect(actor.legs[0].rotation.x).toBeLessThan(-1);
    sim.take(null);
    pose(c, true);
    expect(actor.g.rotation.x).toBe(0);
    expect(actor.legs[0].rotation.x).toBeCloseTo(0);
    expect(inn.open).toBe(false);
  });
});

test('walkers stay on the path and pass without displacing someone still buying at the stall', () => {
  const set = new VillageSet();
  const sim = new Village(set.paths);
  const cast = new Actors(set, sim);
  const bram = sim.people[1],
    ivy = sim.people[3];
  for (const z of [-2.1, -2.8, -1.46, null]) {
    const before = bram.bag.grain;
    for (const c of sim.people) Object.assign(c, { walk: [], moving: false, order: null, rest: 10 });
    if (z !== null) {
      bram.at = at(7.62, z);
      ivy.at = at(12.31, z);
      expect(sim.assign(bram, { site: 'walk', point: { ...ivy.at } })).toBeNull();
      expect(sim.assign(ivy, { site: 'walk', point: { ...bram.at } })).toBeNull();
    } else {
      // Ivy passes the first customer on her way to the far end of the stall.
      const buy = trade('buy', 'grain');
      bram.at = sim.destination(bram, buy);
      expect(sim.assign(bram, buy)).toBeNull();
      ivy.at = at(0.32, 1.6);
      expect(sim.assign(ivy, trade('sell', 'apple'))).toBeNull();
    }
    let closest = Infinity,
      step = 0,
      drift = 0;
    const a = cast.actors[bram.id].g.position,
      b = cast.actors[ivy.id].g.position,
      fromA = a.clone(),
      fromB = b.clone();
    for (let f = 0; f < 62; f++) {
      sim.tick(1 / 30);
      cast.update(1 / 30, sim.seconds, z === -1.46);
      if (f) step = Math.max(step, dist(fromA, a), dist(fromB, b));
      fromA.copy(a);
      fromB.copy(b);
      closest = Math.min(closest, dist(a, b));
      if (z === null) {
        if (bram.bag.grain === before) drift = Math.max(drift, dist(a, bram.at));
        else {
          // After paying, Bram may take a step back to free the counter for Ivy.
          const dx = a.x - bram.at.x,
            dz = a.z - bram.at.z;
          expect(Math.abs(dx * Math.cos(bram.heading) - dz * Math.sin(bram.heading))).toBeLessThan(0.02);
          const back = -dx * Math.sin(bram.heading) - dz * Math.cos(bram.heading);
          expect(back).toBeGreaterThan(-0.02);
          expect(back).toBeLessThan(0.85);
        }
      }
      for (const p of [a, b]) expect(set.paths.clear(p.x, p.z, 0.225)).toBe(true);
    }
    expect(z === null ? b.x > a.x : a.x > b.x).toBe(true);
    expect(closest, z === null ? 'market' : 'bridge at ' + z).toBeGreaterThan(0.48);
    expect(step).toBeLessThan(0.16);
    expect(drift).toBeLessThan(0.02);
    if (z === null) expect(bram.bag.grain).toBe(before + 1);
  }
});

test('Robin and Bram leave the market together at dusk without crossing through each other', () => {
  const set = new VillageSet();
  houses(set);
  const sim = new Village(set.paths);
  // Join before the last flour and grain sales. The order in which they leave
  // their crates differs from the order in which they approach the well.
  for (let f = 0; f < 8220; f++) sim.tick(1 / 30);
  const cast = new Actors(set, sim);
  const pair = sim.people.slice(0, 2);
  const feet = pair.map((c) => cast.actors[c.id].g.position);
  const last = feet.map((p) => p.clone());
  let together = 0,
    closest = Infinity,
    step = 0;
  for (let f = 0; f < 200; f++) {
    sim.tick(1 / 30);
    cast.update(1 / 30, sim.seconds, false);
    if (pair.every((c) => c.moving && c.order?.site === 'sleep')) {
      together++;
      closest = Math.min(closest, dist(feet[0], feet[1]));
      for (const [i, p] of feet.entries()) {
        expect(set.paths.clear(p.x, p.z, 0.21)).toBe(true);
        step = Math.max(step, dist(p, last[i]));
      }
    }
    feet.forEach((p, i) => last[i].copy(p));
  }
  expect(together).toBeGreaterThan(40);
  expect(closest).toBeGreaterThan(0.45);
  expect(step).toBeLessThan(0.18);
});

test('stopping on a miller keeps the miller at the handle and the player beside them, including after reload', () => {
  const set = new VillageSet();
  const sim = new Village(set.paths);
  const cast = new Actors(set, sim);
  const [robin, bram] = sim.people;
  sim.take(robin);
  const p = sites.mill.goal;
  bram.at = { ...p };
  expect(sim.assign(bram, { site: 'mill' })).toBeNull();
  robin.at = at(p.x, p.z + (24 * speed) / 30);
  sim.input({ op: 'walk', x: 0, z: -1 });
  let closest = Infinity;
  for (let i = 0; i < 58; i++) {
    if (i === 24) sim.input({ op: 'walk', x: 0, z: 0 });
    sim.tick(1 / 30);
    cast.update(1 / 30, sim.seconds, false);
    const [player, worker] = cast.actors;
    closest = Math.min(closest, dist(player.g.position, worker.g.position));
    expect(dist(worker.g.position, p)).toBeLessThan(0.01);
  }
  expect(dist(robin.at, bram.at)).toBeLessThan(0.001);
  expect(closest).toBeGreaterThan(0.45);

  const copy = new Village(set.paths, structuredClone(sim.save()));
  const restored = new Actors(set, copy);
  restored.update(0, copy.seconds, false);
  const [player, worker] = restored.actors;
  expect(dist(worker.g.position, p)).toBeLessThan(0.01);
  expect(dist(player.g.position, p)).toBeGreaterThan(0.45);
  expect(set.paths.clear(player.g.position.x, player.g.position.z, 0.225)).toBe(true);
  expect(copy.save()).toEqual(sim.save());
});

test('changing control between frames never sends the new villager to the previous waiting spot', () => {
  const set = new VillageSet();
  const sim = new Village(set.paths);
  const cast = new Actors(set, sim);
  const [robin, bram] = sim.people;
  function run(frames: number) {
    for (let i = 0; i < frames; i++) {
      sim.tick(1 / 30);
      cast.update(1 / 30, sim.seconds, false);
    }
  }
  sim.take(robin);
  run(35);
  sim.take(null);
  sim.take(bram);
  const here = { ...bram.at };
  run(100);
  expect(bram.at).toEqual(here);
  expect(dist(cast.actors[bram.id].g.position, here)).toBeLessThan(0.01);
});

test('steering Finn along the counter leaves room for Bram to step up to the flour', () => {
  const set = new VillageSet();
  const sim = new Village(set.paths);
  const cast = new Actors(set, sim);
  const finn = sim.people[4],
    bram = sim.people[1];
  for (const c of sim.people) Object.assign(c, { walk: [], moving: false, order: null, rest: 60 });
  sim.take(finn);
  finn.at = sim.destination(finn, trade('sell', 'fish'));
  bram.at = at(-0.721, 1.964);
  bram.bag.flour = 1;
  expect(sim.assign(bram, trade('sell', 'flour'))).toBeNull();
  // Recorded steering, first towards the counter, then left along it.
  const toward = at(-0.0436, -0.999),
    left = at(-0.8102, -0.5862);
  let nearest = Infinity,
    stride = 0;
  const a = cast.actors[finn.id].g.position,
    b = cast.actors[bram.id].g.position;
  const previous = new Vector3();
  for (let f = 0; f < 96; f++) {
    sim.direction = f < 12 || f >= 61 ? at(0, 0) : f < 29 ? toward : left;
    sim.tick(1 / 30);
    cast.update(1 / 30, sim.seconds, false);
    nearest = Math.min(nearest, dist(a, b));
    if (f) stride = Math.max(stride, dist(previous, a));
    previous.copy(a);
    expect(set.paths.clear(a.x, a.z, 0.22)).toBe(true);
  }
  expect.soft(nearest).toBeGreaterThan(0.44);
  expect(stride).toBeLessThan(0.21);
  expect(finn.at.x).toBeLessThan(2.1);
  expect(bram.bag.flour).toBe(0);
});

test('ordering fish mid-stride keeps Finn clear of Ada as she leaves for the bakery', () => {
  const set = new VillageSet();
  const sim = new Village(set.paths);
  const cast = new Actors(set, sim);
  for (const c of sim.people) Object.assign(c, { walk: [], moving: false, order: null, rest: 60 });
  const finn = sim.people[4],
    ada = sim.people[2],
    fish = trade('buy', 'fish');
  sim.take(finn);
  finn.at = sim.destination(finn, fish);
  finn.coins = 30;
  ada.at = sim.destination(ada, trade('sell', 'bread'));
  ada.bag.flour = 1;
  const before = finn.bag.fish;
  let nearest = Infinity;
  for (let f = -8; f < 92; f++) {
    if (f === 7) expect(sim.assign(ada, { site: 'bakery' })).toBeNull();
    if (f === 13) expect(sim.assign(finn, fish)).toBeNull();
    sim.direction = f >= 0 && f < 13 ? at(-Math.SQRT1_2, -Math.SQRT1_2) : at(0, 0);
    sim.tick(1 / 30);
    cast.update(1 / 30, sim.seconds, false);
    nearest = Math.min(nearest, dist(cast.actors[finn.id].g.position, cast.actors[ada.id].g.position));
  }
  expect(finn.bag.fish).toBe(before + 1);
  expect(nearest).toBeGreaterThan(0.44);
});

test('after passing the baker the player catches up on the correct side of the bench', () => {
  const set = new VillageSet();
  const sim = new Village(set.paths);
  const cast = new Actors(set, sim);
  const player = sim.people[0],
    baker = sim.people[1];
  for (const c of sim.people) Object.assign(c, { walk: [], moving: false, order: null, rest: 30 });
  sim.take(player);
  baker.bag.flour = 4;
  baker.at = sim.destination(baker, { site: 'bakery' });
  player.at = at(baker.at.x + (24 * speed) / 30, baker.at.z);
  expect(sim.assign(baker, { site: 'bakery' })).toBeNull();
  const feet = cast.actors[player.id].g.position;
  let near = Infinity;
  for (let f = 0; f < 230; f++) {
    sim.input({ op: 'walk', x: f < 150 ? -1 : 0, z: 0 });
    sim.tick(1 / 30);
    cast.update(1 / 30, sim.seconds, false);
    near = Math.min(near, dist(feet, cast.actors[baker.id].g.position));
    expect(set.paths.clear(feet.x, feet.z, 0.21)).toBe(true);
  }
  expect(near).toBeGreaterThan(0.43);
  expect(dist(feet, player.at)).toBeLessThan(0.3);
});

test('the first apple and fish sales take place at the matching crate and update the displayed stock', () => {
  const set = new VillageSet();
  houses(set);
  const stall = set.spots.get('market')!;
  stall.updateWorldMatrix(true, true);
  const sim = new Village(set.paths);
  const cast = new Actors(set, sim);
  const awaiting = new Set(['apple', 'fish']);
  const width = 0.794;
  const middle = (item: string) => {
    const bounds = new Box3();
    for (const piece of set.stock.get(item)!) bounds.expandByObject(piece, true);
    return stall.worldToLocal(bounds.getCenter(new Vector3())).x;
  };
  const centers = { apple: middle('apple'), fish: middle('fish') };
  for (let i = 0; i < 420 && awaiting.size; i++) {
    const before = { ...sim.stock };
    sim.tick(1 / 30);
    cast.update(1 / 30, sim.seconds, false);
    for (const c of sim.people) {
      const q = c.order;
      if (q?.site !== 'market' || q.side !== 'sell' || (q.item !== 'fish' && q.item !== 'apple')) continue;
      if (!awaiting.has(q.item) || c.left > 0.35) continue;
      // Use the actual goods, so moving just the price plates cannot make this pass.
      const feet = stall.worldToLocal(cast.actors[c.id].g.getWorldPosition(new Vector3()));
      expect(Math.abs(feet.x - centers[q.item]), q.item).toBeLessThan(width / 2);
    }
    for (const item of ['apple', 'fish'] as const) {
      if (sim.stock[item] <= before[item]) continue;
      const stack = set.stock.get(item)!;
      expect(stack.filter((o) => o.visible)).toHaveLength(Math.min(stack.length, sim.stock[item]));
      awaiting.delete(item);
    }
  }
  expect(awaiting.size).toBe(0);
});

test('at 4× Robin passes the queue and Bram reaches his flour without changing the saved village', () => {
  const set = new VillageSet();
  houses(set);
  const reference = new Village(set.paths);
  // On the third morning Robin leaves while Ada buys flour beside Bram.
  for (let i = 0; i < 26280; i++) reference.tick(FRAME);
  const sim = new Village(set.paths, structuredClone(reference.save()));
  const cast = new Actors(set, sim);
  let gap = Infinity,
    stretch = 1;
  for (let i = 0; i < 220; i++) {
    for (let tick = 0; tick < 4; tick++) reference.tick(FRAME);
    cast.play(4 * FRAME, false);
    const row = cast.actors.filter((a) => a.g.visible && dist(a.g.position, sites.market) < 4.2);
    for (const [j, a] of row.entries()) {
      for (const b of row.slice(j + 1)) gap = Math.min(gap, dist(a.g.position, b.g.position));
      for (const arm of a.arms) stretch = Math.max(stretch, arm.upper.scale.y);
    }
  }
  expect(sim.save()).toEqual(reference.save());
  expect(gap).toBeLessThan(1);
  expect.soft(gap).toBeGreaterThan(0.45);
  expect.soft(stretch).toBeLessThan(1.25);
});

test('Ivy and Finn each handle the apples they pay for, even when only one is left', () => {
  const set = new VillageSet();
  houses(set);
  const apples = set.stock.get('apple')!;
  // Net apples per person, in Ivy and Finn order. On a tie Ivy settles first.
  for (const [side, stock, delay, cancelIvy, change] of [
    ['buy', 5, 0, false, [1, 1]],
    ['sell', 5, 0, false, [-1, -1]],
    ['buy', 1, 0, false, [1, 0]],
    ['buy', 1, 5, false, [0, 1]],
    ['buy', 1, 0, true, [0, 1]],
  ] as const) {
    const sim = new Village(set.paths);
    const cast = new Actors(set, sim);
    for (const c of sim.people) Object.assign(c, { walk: [], order: null, moving: false, rest: 60 });
    sim.stock.apple = stock;
    const pair = [sim.people[3], sim.people[4]];
    for (const c of pair) {
      c.coins = 120;
      c.bag = bag({ apple: side === 'buy' ? 0 : 1 });
      c.at = sim.destination(c, trade(side, 'apple'));
    }
    const held = pair.map(() => new Set<Object3D>());
    for (let frame = 0; frame < 50 + delay; frame++) {
      if (frame === 0) expect(sim.assign(pair[1], trade(side, 'apple'))).toBeNull();
      if (frame === delay) expect(sim.assign(pair[0], trade(side, 'apple'))).toBeNull();
      if (cancelIvy && frame === 7) sim.take(pair[0]);
      cast.play(FRAME, false);
      const palms = pair.map((c) => cast.actors[c.id].arms.map((arm) => arm.palm.getWorldPosition(new Vector3())));
      for (const apple of apples) {
        if (!apple.visible || apple.position.distanceTo(apple.userData.home) < 0.06) continue;
        const p = apple.getWorldPosition(new Vector3());
        const d = palms.map((hands) => Math.min(...hands.map((hand) => hand.distanceTo(p))));
        // Only count a piece once it is clearly in one person's hands.
        for (const i of [0, 1]) if (d[i] < 0.16 && d[1 - i] > 0.22) held[i].add(apple);
      }
    }
    const units = change[0] + change[1];
    expect(sim.stock.apple).toBe(stock - units);
    expect(apples.filter((a) => a.visible)).toHaveLength(sim.stock.apple);
    for (const [i, c] of pair.entries()) {
      expect(c.coins).toBe(120 - price.apple * change[i]);
      expect(c.bag.apple).toBe((side === 'sell' ? 1 : 0) + change[i]);
      const label = [c.look.name, side, stock, cancelIvy ? 'cancel' : delay].join(' ');
      expect.soft(held[i].size, label).toBe(Math.abs(change[i]));
    }
    expect.soft(new Set([...held[0], ...held[1]]).size, side).toBe(Math.abs(units));
  }
});

test('goods and hands stay out of the wooden market counter on approach, while trading and on departure', () => {
  const set = new VillageSet();
  houses(set);
  const stall = set.spots.get('market')!;
  stall.updateWorldMatrix(true, true);
  const local = stall.matrixWorld.clone().invert();
  const sim = new Village(set.paths);
  const cast = new Actors(set, sim);
  const p = new Vector3();
  // Top board, in stall coordinates, with a 5 mm tolerance.
  const board = new Box3(new Vector3(-2.12, 0.86, 0.34), new Vector3(2.12, 1.01, 1.26));
  const bounds = new Box3();
  const inspect = (o: Object3D) => {
    if (!(o instanceof Mesh)) return;
    const matrix = o.matrixWorld.clone().premultiply(local);
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    if (!bounds.copy(o.geometry.boundingBox).applyMatrix4(matrix).intersectsBox(board)) return;
    const vertices = o.geometry.attributes.position;
    for (let j = 0; j < vertices.count; j++) {
      p.fromBufferAttribute(vertices, j).applyMatrix4(matrix);
      if (board.containsPoint(p))
        throw Error('Inside the counter at frame ' + sim.frames + ' at ' + p.toArray().join(', '));
    }
  };
  // Some pieces are still children of the stall while being lifted off it.
  const flour = set.stock.get('flour')!;
  const initial = sim.stock.flour;
  for (let i = 0; i < 332; i++) {
    sim.tick(1 / 30);
    cast.update(1 / 30, sim.seconds, false);
    for (const piece of flour) {
      piece.updateWorldMatrix(true, true);
      piece.traverseVisible(inspect);
    }
    if (i % 3 !== 2) continue;
    for (const person of cast.actors) {
      if (dist(person.g.position, sites.market) > 3.4) continue;
      person.g.updateWorldMatrix(true, true);
      person.body.traverseVisible(inspect);
    }
  }
  expect(sim.stock.flour).toBe(initial - 1);
});

test('a high pile of sheaves or sacks can be reached without an arm passing through the head', () => {
  const set = new VillageSet();
  houses(set);
  const bone = new Line3(),
    point = new Vector3();
  // Just over half full, and the back row of a full stall, in both directions.
  for (const [id, item, side, before, qty] of [
    [0, 'flour', 'sell', 6, 1],
    [0, 'flour', 'sell', 8, 4],
    [1, 'grain', 'buy', 12, 2],
    [2, 'flour', 'buy', 12, 1],
  ] as const) {
    const sim = new Village(set.paths);
    const cast = new Actors(set, sim);
    for (const c of sim.people) Object.assign(c, { walk: [], order: null, moving: false, rest: 60 });
    const trader = sim.people[id],
      actor = cast.actors[id];
    sim.take(trader);
    trader.coins = 300;
    trader.bag[item] = side === 'sell' ? qty : 0;
    sim.stock[item] = before;
    const order = trade(side, item, qty);
    trader.at = sim.destination(trader, order);
    expect(sim.assign(trader, order)).toBeNull();
    const stock = set.stock.get(item)!;
    let stretch = 1,
      clearance = Infinity,
      moved = false;
    for (let frame = 0; frame < 51; frame++) {
      sim.tick(1 / 30);
      cast.update(1 / 30, sim.seconds, false);
      const head = actor.face.model.getWorldPosition(new Vector3());
      for (const arm of actor.arms) {
        stretch = Math.max(stretch, arm.upper.scale.y);
        arm.elbow.getWorldPosition(bone.start);
        for (const end of [arm, arm.palm]) {
          end.getWorldPosition(bone.end);
          bone.closestPointToPoint(head, true, point);
          clearance = Math.min(clearance, head.distanceTo(point));
        }
      }
      moved ||= stock.some((piece) => piece.visible && piece.position.distanceTo(piece.userData.home) > 0.05);
    }
    const label = [trader.look.name, side, qty, item, before].join(' ');
    expect.soft(moved, label).toBe(true);
    expect.soft(stretch, label).toBeLessThan(1.25);
    // At eye height the head extends about 10 cm from its centre, plus the sleeve.
    expect.soft(clearance, label).toBeGreaterThan(0.135);
    const after = before + (side === 'sell' ? qty : -qty);
    expect(sim.stock[item]).toBe(after);
    expect(stock.filter((piece) => piece.visible)).toHaveLength(after);
  }
});

test('pausing as Ada buys flour or steps away from the stall preserves her pose', () => {
  const set = new VillageSet();
  houses(set);
  const sim = new Village(set.paths);
  const cast = new Actors(set, sim);
  const actor = cast.actors[2];
  const pose = () => {
    actor.g.updateWorldMatrix(true, true);
    return [actor.body, ...actor.legs, ...actor.arms.map((arm) => arm.palm)].flatMap((o) => o.matrixWorld.toArray());
  };
  for (let i = 1; i <= 266; i++) {
    sim.tick(1 / 30);
    cast.update(1 / 30, sim.seconds, false);
    if (i !== 246 && i !== 266) continue;
    const before = pose();
    for (let j = 0; j < 4; j++) cast.update(0, sim.seconds, false);
    const movement = pose().map((n, j) => Math.abs(n - before[j]));
    expect.soft(Math.max(...movement), 'frame ' + i).toBeLessThan(0.001);
  }
});

test('the hand stays on the moving mill handle and the grain only appears while working', () => {
  const set = new VillageSet();
  const { x, z } = benches.mill;
  const mill = (set.quern = millstone(group(set.root, x, ground(x, z), z, -0.145), [0.51, -0.177]));
  const sim = new Village(set.paths),
    c = sim.people[0],
    actors = new Actors(set, sim);
  const actor = actors.actors[c.id];
  actors.update(0, 0, true);
  expect(mill.kernels.visible).toBe(false);
  for (const at of [sites.mill.goal, { x: -8.99, z: -2.11 }]) {
    c.at = { ...at };
    c.walk = [];
    c.order = { site: 'mill' };
    c.moving = false;
    c.heading = Math.atan2(x - c.at.x, z - c.at.z);
    const side = Number(c.at.x < x);
    for (let i = 0; i < 50; i++) {
      actors.update(1, i * 0.051, i === 0);
      const hand = actor.arms[1 - side].wrist.getWorldPosition(new Vector3());
      const knob = mill.knobs[side].getWorldPosition(new Vector3());
      expect(hand.distanceTo(knob)).toBeLessThan(0.001);
      expect(mill.kernels.visible).toBe(true);
    }
  }
  const mount = new Group(),
    feed = hopper(mount),
    stream = mount.children.at(-1)!;
  feed(false, 11);
  expect(stream.visible).toBe(false);
  feed(true, 12);
  expect(stream.visible).toBe(true);
});

describe('sculpted models', () => {
  const resident = (job: string): Model => ({
    id: 'u5',
    name: 'Alba',
    job,
    look: { hair: '#713529', shirt: '#158166' },
  });

  test('adult proportions and fixed arm lengths hold throughout a reachable work cycle', () => {
    // Measure Bram, whose cap and trim beard fit within the head
    // silhouette. Another miller can have a waist-length plait.
    const rig = figure(new Group(), new Village(new VillageSet().paths).people[1]);
    const withCap = new Box3().setFromObject(rig.head);
    expect(rig.head.position.y).toBe(eyeLine);
    expect(rig.head.position.y / withCap.getSize(new Vector3()).y).toBeGreaterThan(4.5);
    expect(rig.arms[0].position.y).toBeGreaterThan(1.4);
    for (const arm of rig.arms)
      for (let k = 0; k <= 32; k++) {
        const t = (k * tau) / 32;
        const target = new Vector3(
          arm.handSide * (0.137 + 0.071 * Math.sin(t)),
          1.336 + 0.298 * Math.cos(t),
          0.351 + 0.096 * Math.sin(2 * t)
        );
        reach(arm, target.x, target.y, target.z);
        const at = arm.getWorldPosition(new Vector3());
        const elbow = arm.elbow.getWorldPosition(new Vector3());
        const hand = arm.wrist.getWorldPosition(new Vector3());
        expect(at.distanceTo(elbow)).toBeCloseTo(upperArm, 6);
        expect(hand.distanceTo(elbow)).toBeCloseTo(lowerArm, 6);
        expect(hand.distanceTo(target)).toBeLessThan(0.00001);
        relax(arm);
      }
  });

  test('a round surface closes across the seam, a flat patch keeps both edges and the next mesh starts clean', () => {
    const a = new Art(),
      root = new Group(),
      slices = 12;
    a.grid(slices, 2, (u, v) => [Math.sin(u * tau), v, Math.cos(u * tau), '#322113']);
    a.grid(3, 1, (u, v) => [u, v, 2, '#efc671'], false, [1, 2]);
    const g = a.mesh(root).geometry,
      { normal, position, uv } = g.attributes;
    expect(position.count).toBe(3 * slices + 8);
    expect(uv.count).toBe(position.count);
    expect(normal.getZ(0)).toBeCloseTo(1);
    expect(normal.getX(0)).toBeCloseTo(0);
    expect([...g.index!.array.slice(66, 72)]).toEqual([11, 0, 23, 0, 12, 23]);
    expect(uv.getX(36)).toBeLessThan(uv.getX(39));
    a.box('#444444', 2, 3, 4, 2, 1, 3);
    const beam = a.mesh(root).geometry;
    beam.computeBoundingBox();
    expect(beam.boundingBox!.min.toArray()).toEqual([1, 2.5, 2.5]);
    expect(beam.boundingBox!.max.toArray()).toEqual([3, 3.5, 5.5]);
    expect(beam.attributes.uv).toBeUndefined();
  });

  test('every trade keeps its held object and eyelids at the same joint when the camera changes detail', () => {
    for (const job of [
      'farmer',
      'miller',
      'baker',
      'fisher',
      'woodcutter',
      'miner',
      'carpenter',
      'cook',
      'healer',
      'forager',
      'hunter',
      'visitor',
    ]) {
      const c = resident(job);
      if (job === 'hunter') c.hurt = true;
      const rig = figure(new Group(), c, false);
      const tool = group(rig.arms[0].wrist, 0, 0, 0);
      rig.arms[0].rotation.x = -1.2;
      const hand = tool.getWorldPosition(new Vector3());
      let faces = 0;
      blink(rig.eyes, 0.08);
      for (const fine of [false, true]) {
        detail(rig, c, fine);
        expect(tool.getWorldPosition(new Vector3())).toEqual(hand);
        expect(rig.eyes.rest.visible).toBe(true);
        expect(rig.eyes.visible).toBe(false);
        let total = 0;
        for (const { geometry: g } of rig.parts) {
          const n = g.attributes.position.count;
          expect(n).toBeGreaterThan(0);
          expect(g.index!.array.every((i) => i < n)).toBe(true);
          total += g.index!.count;
          for (const key of ['normal', 'color', 'position', 'finish']) {
            const a = g.attributes[key];
            expect(a.count).toBe(n);
            expect(a.array.every(Number.isFinite)).toBe(true);
          }
        }
        expect(total).toBeGreaterThan(faces);
        faces = total;
      }
      blink(rig.eyes, 1);
      detail(rig, c, false);
      expect(rig.eyes.rest.visible).toBe(false);
      expect(rig.eyes.visible).toBe(true);
    }
  });

  test('an arrow sits on the string clear of the hat, with both hands holding the shot', () => {
    const rig = figure(new Group(), resident('hunter'));
    const { g, cord, shaft } = toolModel(rig.body, 'bow');
    for (const distance of [1.27, 1.8, 2.54, 3, 5.34, 12.36]) {
      for (const height of [0.2, 0.61, 0.806, 1.73, 2.15]) {
        drawBow(rig, g, shaft!, distance, height);
        rig.root.updateMatrixWorld(true);
        const nock = shaft!.getWorldPosition(new Vector3());
        const tip = shaft!.localToWorld(new Vector3(0, 0, 1.104));
        const target = new Vector3(0, height, distance).sub(nock).normalize();
        expect(tip.clone().sub(nock).normalize().distanceTo(target)).toBeLessThan(1e-5);
        const grip = g.localToWorld(new Vector3(0, -0.091, 0.097));
        expect(rig.arms[0].wrist.getWorldPosition(new Vector3()).distanceTo(grip)).toBeLessThan(0.003);
        expect(rig.arms[1].wrist.getWorldPosition(new Vector3()).distanceTo(nock)).toBeLessThan(0.003);
        expect(cord!.localToWorld(new Vector3(0.066, 0, -0.46)).distanceTo(nock)).toBeLessThan(0.001);
        // Trace both halves of the string and the shaft through the meshes.
        for (const end of [
          tip,
          cord!.localToWorld(new Vector3(0, 0.746, 0)),
          cord!.localToWorld(new Vector3(0, -0.746, 0)),
        ]) {
          const ray = new Raycaster(nock, end.clone().sub(nock).normalize(), 0, nock.distanceTo(end));
          expect(ray.intersectObject(rig.head, true)).toHaveLength(0);
          expect(ray.intersectObject(rig.tunic, true)).toHaveLength(0);
        }
      }
    }
  });

  test('a worker leans into the tool without sliding or lifting either boot', () => {
    const { body, legs } = figure(new Group(), resident('farmer'));
    step(legs, 2.24, body);
    for (const pitch of [0.23, -0.082, 0]) {
      body.rotation.x = pitch;
      body.position.set(0, -0.09, 0.161);
      step(legs, null, body);
      for (const [i, leg] of legs.entries()) {
        const point = leg.ankle.getWorldPosition(new Vector3());
        expect(point.x).toBeCloseTo(i ? 0.104 : -0.104);
        expect(point.y).toBeCloseTo(0.112);
        expect(point.z).toBeCloseTo(0);
        expect(leg.ankle.getWorldDirection(new Vector3()).z).toBeCloseTo(1);
      }
    }
  });

  test('each standing boot rests on its own patch of pitched ground', () => {
    const { body, legs } = figure(new Group(), resident('farmer'));
    for (const [rise, cross] of [
      [0.31, 0.044],
      [-0.288, -0.116],
      [0, 0.16],
    ]) {
      const slope = (x: number, z: number) => rise * z + cross * x - 0.024;
      body.position.y = -0.092;
      body.rotation.set(0.072, 0, -0.037);
      step(legs, null, body, 5.86, -0.191, slope);
      for (const leg of legs)
        for (const x of [-0.047, 0.047])
          for (const z of [-0.059, 0.117]) {
            const sole = leg.ankle.localToWorld(new Vector3(x, -0.112, z));
            expect(sole.y).toBeCloseTo(slope(sole.x, sole.z), 5);
          }
    }
    step(legs, null, body);
    for (const leg of legs) expect(leg.ankle.rotation.z).toBe(0);
  });

  test('a full swing keeps the handle rigid, boots down and the working edge on the material at impact', () => {
    const jobs = [
      ['axe', 0.858, 1.255, [0, -0.169 * 0.715, 0.885], 0],
      ['pick', 0.526, 1.087, [0, -0.367 * 0.715, 1.089], 0],
      ['hammer', 0.975, 1.048, [0, -0.187 * 0.57, 0.922], 0.111],
      ['saw', 0.842, 1.048, [0, -0.193 * 0.883, 0.895], 0.279],
      ['hoe', 0.093, 1.105, [0, -0.193 * 0.715, 0.905], 0],
      ['spade', 0.093, 1.105, [0, -0.018 * 0.715, 1.022], 0],
      ['spoon', 0.714, 1.136, [0, 0, 0.954], 0.334],
      ['can', 0.36, 1.42, null, 0],
    ] as const;
    const scene = new Group(),
      rig = figure(scene, resident('carpenter'));
    const spot = { x: 3, y: 0, z: 4 };
    for (const [tool, h, d, edge, offset] of jobs)
      for (const yaw of [0, Math.PI / 2]) {
        const who = {
          ...resident('carpenter'),
          doing: 'working',
          status: 'awake',
          making: tool === 'hammer' ? { item: 'tool', part: 0 } : undefined,
        } as CharacterView;
        const travel = new Travel(spot);
        const aim = { x: spot.x + d * Math.sin(yaw), y: h, z: spot.z + d * Math.cos(yaw) };
        travel.send({ task: { spot, yaw, scale: 1, tool, aim } }, {} as Streets, 0, true);
        const pose = new Pose(scene, rig, who.id);
        const n = rig.body.children.length;
        const feet: Vector3[] = [];
        let length = 0,
          stretch = 0,
          slip = 0;
        for (let k = 0; k <= 48; k++) {
          const time = (tau * (k / 48 + 3) - Math.PI * 0.5) / 6.75 - pose.seed;
          pose.draw(who, travel, { still: false, time } as Stage, 1, 0.016);
          const object = rig.body.children[n];
          if (k === 0) {
            length = object.scale.z;
            if (edge) {
              const tip = object.localToWorld(new Vector3(...edge));
              expect(tip.y, tool).toBeCloseTo(h + offset, 4);
              const radius = Math.hypot(tip.x - aim.x, tip.z - aim.z);
              expect(radius, tool).toBeLessThan(tool === 'spoon' ? 0.141 : 0.002);
            }
          }
          expect(object.scale.z).toBe(length);
          for (const a of rig.arms) stretch = Math.max(stretch, a.upper.scale.y);
          for (const [i, l] of rig.legs.entries()) {
            const p = l.ankle.getWorldPosition(new Vector3());
            if (!k) feet.push(p);
            slip = Math.max(slip, p.distanceTo(feet[i]), Math.abs(p.y - 0.112));
          }
        }
        expect(slip, tool).toBeLessThan(0.00001);
        expect(stretch, tool).toBeLessThan(1.008);
        pose.clear();
      }
  });

  test('counter goods share a valid, finite mesh after switching between painted and plain surfaces', () => {
    const items = [
      'bread',
      'flour',
      'grain',
      'wood',
      'plank',
      'medicine',
      'fish',
      'apple',
      'meal',
      'berries',
      'meat',
      'ore',
      'herbs',
      'flowers',
      'pie',
      'coin',
    ];
    const a = new Art();
    for (const [x, item] of items.entries()) good(a, item, x, 0, 0);
    const g = a.mesh(new Group()).geometry;
    for (const k of Object.values(g.attributes)) {
      expect(k.array.every(Number.isFinite)).toBe(true);
      expect(k.count).toEqual(g.attributes.position.count);
    }
    g.computeBoundingBox();
    expect(g.boundingBox!.max.x).toBeGreaterThan(items.length - 1);
  });
});

test('two neighbours can reach their own apples without the fruit intersecting a face or brim', () => {
  const set = new VillageSet(),
    sim = new Village(set.paths),
    cast = new Actors(set, sim);
  nature(set);
  const heads = sim.people.slice(0, 2);
  const fruit = set.boughs.flatMap((b) => b.apples.map((g) => g.getWorldPosition(new Vector3())));
  expect(fruit).toHaveLength(4);
  for (const [i, at] of fruit.entries()) {
    for (const other of fruit.slice(i + 1)) expect(at.distanceTo(other)).toBeGreaterThan(0.28);
  }
  for (const [i, c] of heads.entries()) {
    const at = i === 0 ? sites.orchard.goal : { x: 16.12, z: -2.46 };
    Object.assign(c, {
      at: { ...at },
      walk: [],
      moving: false,
      order: { site: 'orchard' },
      heading: Math.atan2(sites.orchard.x - at.x, sites.orchard.z - at.z),
    });
  }
  const point = new Vector3();
  for (const hand of [0, 1]) {
    for (const c of heads) c.left = duration.orchard * (1 - (0.14 + 0.5 * hand));
    cast.update(1, 2.415 * hand, false);
    for (const c of heads) {
      const actor = cast.actors[c.id],
        apple = set.boughs[c.id].apples[hand];
      const target = apple.getWorldPosition(new Vector3());
      expect(apple.visible).toBe(true);
      const palm = actor.arms[hand].wrist.getWorldPosition(new Vector3());
      expect(palm.distanceTo(target)).toBeLessThan(0.069);
      actor.face.model.traverseVisible((o) => {
        if (!(o instanceof Mesh)) return;
        const centre = o.worldToLocal(target.clone()),
          p = o.geometry.attributes.position;
        let gap = Infinity;
        for (let i = 0; i < p.count; i++) gap = Math.min(gap, point.fromBufferAttribute(p, i).distanceTo(centre));
        expect(gap).toBeGreaterThan(0.14);
      });
    }
  }
});

describe('paws on the ground', () => {
  for (const species of ['cragcat', 'tusker', 'mossling', 'pebblit', 'reedfin']) {
    test(species + ' rests, feeds and strides with its supporting feet planted', () => {
      const beast = new Beast(
        new Group(),
        { species, id: 'track', pos: { x: 0, y: 0 }, ownerId: null },
        { looks: { species: {}, nodes: {} } }
      );
      const { root, body, legs } = beast.model;
      const floor = (part: Group | Mesh) => new Box3().setFromObject(part, true).min.y;
      root.rotation.y = 0;
      for (const mood of ['asleep', 'stalking', 'feeding', undefined] as const) {
        beast.c.mood = mood;
        beast.update({ time: 0.53, still: true }, 0, 0);
        root.updateMatrixWorld(true);
        expect(Math.abs(floor(body))).toBeLessThan(0.003);
        if (mood === 'asleep') {
          const torso = body.children.find((part) => part instanceof Mesh)!;
          expect(Math.abs(floor(torso))).toBeLessThan(0.007);
        }
      }
      beast.sync({ ...beast.c, pos: { x: 0, y: 1 } }, 10);
      const foot = new Vector3();
      let planted = 0;
      for (let i = 0; i <= 32; i++) {
        beast.update({ time: i / 90, still: false }, 10 + (357 * i) / 32, 1 / 90);
        root.updateMatrixWorld(true);
        expect(Math.abs(Math.min(...legs.map(floor)))).toBeLessThan(0.003);
        if (!i) planted = legs[0].children.at(-1)!.getWorldPosition(foot).z;
        // Halfway through the first stance, the body has advanced
        // while this heel remains at its point of contact.
        if (i === 1) expect(legs[0].children.at(-1)!.getWorldPosition(foot).z).toBeCloseTo(planted, 4);
      }
      beast.dispose();
    });
  }
});

test('the first drinker holds the cup under a spout, with every wrist clear of the rim', () => {
  const set = new VillageSet(),
    sim = new Village(set.paths),
    cast = new Actors(set, sim);
  const well = set.place('well');
  for (const c of sim.people) {
    const order = { site: 'well' } as const;
    const at = sim.destination(c, order);
    Object.assign(c, { at, moving: false, order, walk: [], left: duration.well });
  }
  sim.tick(0.02);
  for (let i = 0; i < 24; i++) {
    for (const c of sim.people) c.left = duration.well * (1 - i / 24);
    cast.update(1, i / 10, false);
    for (const actor of cast.actors) {
      const palms = actor.arms.map((arm) => well.worldToLocal(arm.wrist.getWorldPosition(new Vector3())));
      for (const palm of palms) expect(palm.y).toBeGreaterThan(0.93);
      if (actor === cast.actors[0] && i < 3) {
        const middle = palms[0].lerp(palms[1], 0.5);
        expect(set.filling.value).toBe(1);
        expect(Math.abs(middle.x)).toBeLessThan(0.017);
        expect(Math.abs(middle.z - 0.696)).toBeLessThan(0.033);
        expect(Math.abs(middle.y - 1.018)).toBeLessThan(0.024);
      }
    }
    if (i > 12) expect(set.filling.value).toBe(0);
  }
});

test('a kingfisher clears the handrail, tucks its feet and lands on both post caps', () => {
  const scene = new Group(),
    bounds = new Box3();
  const reach = 1.28,
    height = 0.9775;
  const fly = kingfisher(scene, [0, height, 0], [reach, height, 0], 1);
  const perch = scene.children[0];
  const airTime = 1.22 + reach * 0.223;
  for (const end of [9.5, 19]) {
    const at = end === 9.5 ? reach : 0;
    let width = 0;
    for (let i = -8; i <= 48; i++) {
      fly(end - airTime * (1 - i / 48), 0);
      scene.updateMatrixWorld();
      bounds.setFromObject(perch, true);
      expect(bounds.min.y).toBeGreaterThan(height - 0.003);
      if (i === 24) expect(bounds.min.y).toBeGreaterThan(perch.position.y + 0.016);
      width = Math.max(width, bounds.max.z - bounds.min.z);
    }
    expect(width).toBeGreaterThan(0.73);
    expect(perch.position.x).toBeCloseTo(at, 6);
    expect(bounds.min.y).toBeCloseTo(height, 2);
    expect(bounds.max.z - bounds.min.z).toBeLessThan(0.56);
  }
  fly(1, 1);
  expect(perch.visible).toBe(false);
});

test('a hen reaches the soil without lifting a foot, then settles on its breast', () => {
  const body = new Group(),
    head = group(body, 0, 0.518, 0.219);
  const feet = hen(body, head, 0);
  const floor = (part: Group | Mesh) => new Box3().setFromObject(part, true).min.y;
  const breast = body.children.find((o) => o instanceof Mesh)!;
  for (let i = 0; i <= 16; i++) {
    henPose(body, head, feet, i / 16, false, false, 0);
    body.updateMatrixWorld(true);
    for (const foot of feet) expect(Math.abs(floor(foot))).toBeLessThan(0.003);
    expect(floor(body)).toBeGreaterThan(-0.003);
  }
  expect(Math.abs(floor(head))).toBeLessThan(0.003);
  henPose(body, head, feet, 0, true, false, 0);
  body.updateMatrixWorld(true);
  expect(Math.abs(floor(breast))).toBeLessThan(0.004);
});

test('the sleeping cat rests its chin on its paws', () => {
  const body = new Group(),
    head = group(body);
  kitten(body, head);
  for (const breath of [-1, 0, 1]) {
    head.rotation.x = 0.31 + 0.048 * breath;
    body.scale.y = 0.986 + 0.043 * breath;
    body.updateMatrixWorld(true);
    const y = new Box3().setFromObject(head, true).min.y;
    expect(y).toBeGreaterThan(0.009);
    expect(y).toBeLessThan(0.044);
    expect(Math.abs(new Box3().setFromObject(body, true).min.y)).toBeLessThan(0.004);
  }
});
test('the two porch lights track real fittings through the cutaway, both floors and closing time', () => {
  const set = new VillageSet();
  houses(set);
  const sim = new Village(set.paths);
  const people = new Actors(set, sim),
    inn = new WillowInn(set, people);
  expect(set.porch).toHaveLength(2);
  const porch = set.porch.map((o) => o.position.clone());
  const sites = set.fires.length;
  function inspect(floor: boolean | null, yaw: number) {
    inn.floor = floor;
    inn.update(yaw, null, floor !== null, true);
    for (const animate of set.animate) animate(1, 1);
    expect(set.fires).toHaveLength(sites);
    const fixtures = set.lamps.map((sprite) => sprite.getWorldPosition(new Vector3()));
    for (const light of set.porch) {
      const i = fixtures.findIndex((p) => p.distanceTo(light.position) < 0.0001);
      expect(i).toBeGreaterThanOrEqual(0);
      let hidden = false;
      set.lamps[i].traverseAncestors((o) => {
        if (!o.visible) hidden = true;
      });
      expect(light.userData.concealed).toBe(hidden);
    }
  }
  inspect(null, 0);
  for (const yaw of [-0.63, 1.249, 2.63, -2.44]) {
    inspect(false, yaw);
    const tap = set.porch.map((o) => o.position.y);
    inspect(true, yaw);
    set.porch.forEach((o, i) => expect(o.position.y - tap[i]).toBeGreaterThan(1.8));
  }
  inspect(null, 0.61);
  set.porch.forEach((o, i) => expect(o.position.distanceTo(porch[i])).toBeLessThan(0.001));
});
test('the edge of the quilt stays clear of each face as the guests pull it over themselves', () => {
  const { sim, people, inn, pose } = guests();
  for (const c of sim.people)
    Object.assign(c, { at: { ...sites.inn.goal }, moving: false, walk: [], order: { site: 'sleep' }, left: 6 });
  pose();
  const quilts: Mesh[] = [];
  inn.root.traverse((o) => {
    if (o instanceof Mesh && o.name === 'Inn quilt') quilts.push(o);
  });
  const yaw = -0.205,
    pitch = 0.717;
  const view = new Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  expect(quilts).toHaveLength(sim.people.length);
  for (let frame = 1; frame <= 165; frame++) {
    sim.seconds = frame / 30;
    pose();
    for (const c of sim.people) {
      const actor = people.actors[c.id],
        quilt = quilts[c.id];
      if (!quilt.morphTargetInfluences!.some((n) => n > 0)) continue;
      quilt.updateWorldMatrix(true, false);
      const eyes = actor.face.model.localToWorld(new Vector3(0, 0, 0.108));
      const hits = new Raycaster(eyes, view, 0.007, 2.35).intersectObject(quilt, false);
      expect(hits.length, `${c.look.name} at frame ${frame}`).toBe(0);
    }
  }
  for (const quilt of quilts) expect(quilt.morphTargetInfluences![2]).toBeGreaterThan(0.97);
});

test('turning down the quilt is reversible and a cancelled tuck leaves no compressed tunic', () => {
  const { sim, people, inn, pose } = guests(),
    c = sim.people[2],
    person = people.actors[2];
  Object.assign(c, { at: { ...sites.inn.goal }, moving: false, walk: [], order: { site: 'sleep' }, left: 6 });
  const weights = () => {
    const quilts: Mesh[] = [];
    inn.root.traverse((o) => {
      if (o instanceof Mesh && o.name === 'Inn quilt') quilts.push(o);
    });
    return [...quilts[2].morphTargetInfluences!];
  };
  pose(c);
  const approach: number[][] = [];
  let maxStretch = 0;
  for (let k = 0; k <= 128; k++) {
    sim.seconds = k / 30;
    pose(c);
    approach.push(weights());
    for (const arm of person.arms) maxStretch = Math.max(maxStretch, arm.upper.scale.y);
  }
  expect(Math.max(...approach.map((a) => a[0]))).toBeGreaterThan(0.93);
  expect(Math.max(...approach.map((a) => a[1]))).toBeGreaterThan(0.64);
  expect(approach.at(-1)![2]).toBeGreaterThan(0.97);
  expect(person.tunic.scale.z).toBeLessThan(0.85);
  expect(maxStretch).toBeLessThan(1.015);
  for (let k = 128; k >= 0; k -= 4) {
    sim.seconds = k / 30;
    pose(c);
    expect(weights()).toEqual(approach[k]);
  }
  sim.seconds = 5;
  pose(c, true);
  expect(weights()).toEqual([0, 0, 1]);
  Object.assign(c, { at: { ...sites.well.goal }, order: null });
  pose(c, true);
  expect(person.tunic.scale.z).toBe(1);
});
