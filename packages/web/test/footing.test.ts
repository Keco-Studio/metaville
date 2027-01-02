import type { CharacterView, Place } from '@metaville/shared';
import { InstancedMesh, Line, Mesh, Raycaster, Scene, Vector3 } from 'three';
import { afterEach, expect, test, vi } from 'vitest';
import { heel } from '../src/three/anatomy';
import { Cast } from '../src/three/cast';
import { Landscape } from '../src/three/land';
import { Gardens } from '../src/three/gardens';
import { Resources } from '../src/three/nature';
import { Places } from '../src/three/places';
import type { Stage } from '../src/three/stage';
import { Travel } from '../src/three/travel';
import { cell, dist, tile, TILE, type Position, type World } from '../src/three/space';

afterEach(() => {
  vi.unstubAllGlobals();
});

function shore(
  kind:
    | 'bank'
    | 'bridge'
    | 'stones'
    | 'earth'
    | 'river'
    | 'paving'
    | 'quay'
    | 'berries'
    | 'herbs'
    | 'crates'
    | 'cove'
    | 'ridge',
  bank = { x: 6, y: 5 }
) {
  vi.stubGlobal('document', { body: { dataset: {} } });
  const stage = {
    scene: new Scene(),
    weather: 'clear',
    season: 'summer',
    now: 0,
    time: 0,
    rooms: [],
    lens: { whole: true, center: { x: 12, z: 12 }, buildings: () => {} },
    finish: { mirror: { water: [], add: () => {} } },
  } as unknown as Stage;
  const edge = kind === 'paving' || kind === 'quay';
  const width = edge ? 17 : 16;
  const terrain: World['terrain'] = Array(width * width).fill('grass');
  const i = 7 * width + 6;
  const buildings: Place[] = [];
  if (kind === 'bank') {
    // The mender of this narrow stall stands on the right bank, about
    // halfway down the last triangle of grass before the water.
    buildings.push({
      id: 'stall',
      pos: bank,
      kind: 'market',
      size: { w: 1, h: 4 },
      ownerId: null,
      condition: 32,
    });
    for (let y = bank.y; y <= bank.y + 4; y++) {
      for (const x of [bank.x - 1, bank.x + 1]) terrain[y * width + x] = 'water';
    }
    terrain[(bank.y + 4) * width + bank.x] = 'water';
  } else if (kind === 'ridge') {
    for (let y = 0; y < width; y++) for (let x = 0; x < 4; x++) terrain[y * width + x] = 'wall';
  } else if (kind === 'cove') {
    for (let y = 7; y <= 9; y++) for (let x = 4; x <= 6; x++) if (x !== 5 || y === 9) terrain[y * width + x] = 'water';
  } else if (kind === 'bridge') {
    terrain[i] = 'path';
    terrain[i - 1] = terrain[i + 1] = 'water';
  } else if (kind === 'river') {
    for (let y = 1; y < width - 1; y++) for (let x = 7; x <= 9; x++) terrain[y * width + x] = 'water';
  }
  const laid = kind === 'stones' ? [i] : [];
  if (edge) {
    for (let y = 1; y < width - 1; y++) {
      const k = y * width + 8;
      if (kind === 'quay') terrain[k] = 'path';
      if (kind === 'quay' || (y >= 7 && y <= 10)) terrain[k + 1] = 'water';
      if (y >= 7 && y <= 9) laid.push(k);
    }
  }
  const shrubs = kind === 'berries' || kind === 'herbs';
  const world = {
    width,
    height: width,
    terrain,
    buildings,
    nodes: shrubs
      ? [
          {
            id: 'n160',
            pos: { x: 4, y: 7 },
            kind: kind === 'berries' ? 'berry_bush' : 'herb_patch',
            amount: 12,
            ownerId: null,
          },
        ]
      : [],
    piles: [],
    looks: { nodes: {}, species: {} },
    sizes: { market: { name: 'Market', w: 8, h: 4 } },
    road: { laid, coming: kind === 'earth' ? [i] : [] },
  } as unknown as World;
  const land = new Landscape(stage, world);
  const places = new Places(stage, world);
  const garden = shrubs || kind === 'crates' || kind === 'cove';
  const gardens = garden ? new Gardens(stage, world) : undefined;
  const resources = garden ? new Resources(stage, world) : undefined;
  gardens?.sync(world);
  resources?.sync(world.nodes, []);
  const cast = new Cast(stage, world, places, resources ?? ({ models: new Map() } as Resources));
  const c: CharacterView = {
    id: 'c26',
    name: 'Zuri',
    driver: 'routine',
    status: 'awake',
    facing: 'down',
    job: 'carpenter',
    look: { hair: '#83563c', shirt: '#156144' },
    pos: kind === 'bank' ? { x: bank.x, y: bank.y - 1 } : { x: 6, y: 7 },
    thought: '',
    doing: kind === 'bank' ? 'repairing the market' : 'pausing',
    ...(kind === 'bank' ? { works: { building: 'stall' } } : {}),
  };
  if (kind !== 'river' && !garden) cast.sync([c], []);
  places.sync(buildings, cast.views);
  cast.streets.update(
    [...places.all.values()].map((h) => h.plan),
    gardens?.solids
  );
  for (const h of places.all.values()) h.settle(cast.streets, []);
  cast.dirty = true;
  let frame = 0;
  const draw = (n: number) => {
    for (let j = 0; j < n; j++) {
      const time = ++frame / 30;
      Object.assign(stage, { time, now: time * 1000 });
      cast.advance(stage.now, 1 / 30, null);
      cast.draw(stage.now, 1 / 30);
    }
    stage.scene.updateMatrixWorld(true);
  };
  return {
    stage,
    resources,
    cast,
    draw,
    land,
    dispose: () => {
      cast.dispose();
      places.dispose();
      gardens?.dispose();
      resources?.dispose();
      land.dispose();
    },
  };
}

// Measure against the triangles on screen. Comparing with the rig's own
// height function would miss a discrepancy between the drawing and the pose.
function surfaceBelow(land: Landscape, p: Vector3, from = 0.122) {
  const ray = new Raycaster(new Vector3(p.x, from, p.z), new Vector3(0, -1, 0), 0, 0.66);
  return ray
    .intersectObject(land.root)
    .find(
      (hit) => hit.object instanceof Mesh && !(hit.object instanceof InstancedMesh) && (hit.face?.normal.y ?? 0) > 0.8
    );
}

test.each(['bank', 'bridge', 'stones', 'earth'] as const)('both soles rest on the rendered %s', (kind) => {
  const { cast, land, draw, dispose } = shore(kind);
  try {
    const actor = cast.residents.get('c26')!;
    draw(10);
    expect(actor.travel.settled).toBe(true);
    if (kind === 'bank') expect(actor.travel.destination?.task.tool).toBe('hammer');
    for (const leg of actor.rig.legs) {
      const sole = leg.ankle.localToWorld(new Vector3(0, -heel, 0.036));
      const hit = surfaceBelow(land, sole);
      expect(hit).toBeDefined();
      if (kind === 'bank') expect(hit!.point.y).toBeLessThan(-0.06);
      else expect(hit!.point.y).toBeGreaterThan(0.02);
      expect(Math.abs(sole.y - hit!.point.y)).toBeLessThan(0.016);
    }
  } finally {
    dispose();
  }
});

test('a market mender braces both boots on the river stones', () => {
  const { cast, land, draw, dispose } = shore('bank', { x: 11, y: 11 });
  try {
    draw(10);
    const a = cast.residents.get('c26')!;
    expect(a.travel.settled).toBe(true);
    expect(a.travel.destination?.task.tool).toBe('hammer');
    for (const leg of a.rig.legs) {
      // At this bend the stone top is higher than the surrounding bank.
      // A boot can bridge two rocks, but must bear weight somewhere.
      const gaps: number[] = [];
      for (const x of [-0.05, 0, 0.05])
        for (const z of [-0.04, 0.036, 0.1]) {
          const p = leg.ankle.localToWorld(new Vector3(x, -heel, z));
          const surface = surfaceBelow(land, p, 0.28)!;
          gaps.push(p.y - surface.point.y);
        }
      expect(Math.abs(Math.min(...gaps))).toBeLessThan(0.025);
    }
  } finally {
    dispose();
  }
});

// Walk onto a raised surface from either direction. On a bank it can be nearly
// 15 cm above the grass beneath the ankle when the toes reach it.
test.each([
  ['paving', -1, 0.46],
  ['quay', 1, 0.24],
  // One boot lands on the inland lip, directly over the sloping bank.
  ['quay', 1, 0.36],
  ['quay', -1, 0.36],
] as const)('a planted boot clears the %s (direction %s, %s m inland)', (kind, dir, gap) => {
  const { cast, land, draw, dispose } = shore(kind);
  try {
    draw(1);
    const actor = cast.residents.get('c26')!;
    const x = 9 * TILE - gap;
    const start = { x, y: 0, z: 8.5 * TILE - dir * 4.3 };
    const end = { x, y: 0, z: 8.5 * TILE + dir * 4.3 };
    const trip = new Travel(start);
    actor.travel = trip;
    const goal = (spot: Position) => ({ task: { spot, yaw: dir > 0 ? 0 : Math.PI, scale: 1 }, calm: true });
    trip.send(goal(start), cast.streets, 33, false);
    let depth = 0;
    let contacts = 0;
    for (let frame = 1; frame <= 60; frame++) {
      if (frame === 33) trip.send(goal(end), cast.streets, (frame * 1000) / 30, false);
      trip.step(1 / 30, false);
      cast.draw((frame * 1000) / 30, 1 / 30);
      if (frame <= 32) continue;
      actor.rig.legs.forEach((leg, i) => {
        const phase = (trip.stride / (2 * Math.PI) + 0.25 + i * 0.5) % 1;
        if (phase >= 0.5) return;
        for (const z of [-0.04, 0.036, 0.12]) {
          const p = leg.ankle.localToWorld(new Vector3(0, -heel, z));
          const floor = surfaceBelow(land, p);
          if (floor && floor.point.y > 0.02) {
            contacts++;
            depth = Math.max(depth, floor.point.y - p.y);
          }
        }
      });
    }
    expect(contacts).toBeGreaterThan(20);
    expect(depth).toBeLessThan(0.035);
  } finally {
    dispose();
  }
});

// A person waiting just short of the edge used to sink into the first
// stone when the standing pose took over from the last step.
test.each([false, true])('waiting at a raised road edge (reduced motion %s)', (still) => {
  const { stage, cast, land, draw, dispose } = shore('paving');
  try {
    stage.still = still;
    draw(1);
    const actor = cast.residents.get('c26')!;
    const x = 9 * TILE - 0.24;
    const end = { x, y: 0, z: 10 * TILE + 0.045 };
    const start = { x, y: 0, z: end.z + 1.555 };
    const trip = new Travel(start);
    actor.travel = trip;
    const goal = (spot: Position) => ({ task: { spot, yaw: Math.PI, scale: 1 }, calm: true });
    trip.send(goal(start), cast.streets, 33, still);
    trip.send(goal(end), cast.streets, 1000, still);
    const frames = still ? 1 : 30;
    for (let frame = 1; frame <= frames; frame++) {
      trip.step(1 / 30, still);
      cast.draw(1000 + (frame * 1000) / 30, 1 / 30);
    }
    expect(trip.settled).toBe(true);
    expect(dist(trip.pos, end)).toBeLessThan(0.001);
    const check = () =>
      actor.rig.legs.map(({ ankle }) => {
        const sole = [-0.04, 0.036, 0.12].map((z) => ankle.localToWorld(new Vector3(0, -heel, z)));
        const gaps = sole.map((p) => p.y - surfaceBelow(land, p)!.point.y);
        expect(Math.min(...gaps)).toBeGreaterThan(-0.035);
        expect(Math.min(...gaps)).toBeLessThan(0.035);
        return sole;
      });
    const stopped = check();
    cast.draw(1000 + (frames * 1000) / 30, 0);
    expect(check()).toEqual(stopped);
  } finally {
    dispose();
  }
});

// The simulation allows people to use this tile. In the picture there is
// room to sit beside the bush and a path past it without trampling it.
test.each(['rest', 'pass', 'pick'] as const)('berry bushes leave room to %s', (why) => {
  const { cast: people, draw, resources, dispose } = shore('berries');
  const visitor: CharacterView = {
    id: 'Aya',
    name: 'Aya',
    pos: { x: 2, y: 7 },
    doing: 'walking',
    job: 'carpenter',
    look: { hair: '#704528', shirt: '#3a6e76' },
    facing: 'down',
    driver: 'routine',
    status: 'awake',
    thought: '',
  };
  const { node: n, root } = resources!.models.get('n160')!;
  try {
    people.sync([visitor], []);
    const bush = root.position;
    const a = people.residents.get(visitor.id)!;
    let nearest = Infinity,
      step = 0;
    for (let frame = 0; frame < 150; frame++) {
      if (frame === 1)
        people.sync(
          [
            {
              ...visitor,
              pos: why === 'pass' ? { x: 6, y: 7 } : n.pos,
              doing: why === 'rest' ? 'resting by the inn' : why === 'pass' ? 'walking' : 'gathering berries',
              works: why === 'pick' ? { ...n.pos, node: n.id } : undefined,
            },
          ],
          []
        );
      const from = { ...a.travel.pos };
      draw(1);
      nearest = Math.min(nearest, dist(a.travel.pos, bush));
      if (frame) step = Math.max(step, dist(a.travel.pos, from));
    }
    expect(a.travel.settled).toBe(true);
    expect(nearest).toBeGreaterThan(0.48);
    expect(step).toBeLessThan(0.5);
    if (why === 'rest') {
      expect(a.pose.seated).toBe(true);
      expect(dist(a.travel.pos, bush)).toBeGreaterThan(0.8);
      expect(dist(a.travel.pos, bush)).toBeLessThan(1.6);
      for (const leg of a.rig.legs) expect(dist(leg.ankle.getWorldPosition(new Vector3()), bush)).toBeGreaterThan(0.48);
    } else if (why === 'pass') expect(dist(a.travel.pos, tile({ x: 6, y: 7 }))).toBeLessThan(0.01);
    else expect(dist(a.travel.destination!.task.aim!, bush)).toBeLessThan(0.75);
  } finally {
    dispose();
  }
});

test.each(['berries', 'herbs'] as const)('people picking %s keep their places when others join or leave', (what) => {
  const { cast, draw, resources, dispose } = shore(what);
  const { node, root } = resources!.models.get('n160')!;
  const group = ['Kira', 'Lin', 'Imani'].map((name): CharacterView => ({
    id: name,
    name,
    status: 'awake',
    driver: 'routine',
    facing: 'right',
    job: 'carpenter',
    look: { hair: '#734629', shirt: '#7d4f4e' },
    thought: '',
    pos: { x: 4, y: 8 },
    doing: 'gathering ' + what,
    works: { ...node.pos, node: node.id },
  }));
  try {
    cast.sync(group.slice(0, 1), []);
    draw(2);
    const a = cast.residents.get('Kira')!;
    const spot = a.rig.root.position.clone();
    cast.sync(group.slice(1), []);
    draw(35);
    const pickers = group.map((v) => cast.residents.get(v.id)!);
    // Compare the hands with the red fruit or purple flowers in the actual plant mesh.
    // A flower can be well off centre. Aiming both arms at the middle can miss every stem.
    const fruit: Vector3[] = [];
    root.traverse((m) => {
      if (!(m instanceof Mesh)) return;
      const { position, color } = m.geometry.attributes;
      if (!color) return;
      for (let j = 0; j < position.count; j++) {
        const r = color.getX(j),
          g = color.getY(j),
          b = color.getZ(j);
        if (what === 'berries' ? r > g * 1.5 && r > b * 1.4 : b > r * 1.1 && b > g * 1.3)
          fruit.push(new Vector3().fromBufferAttribute(position, j).applyMatrix4(m.matrixWorld));
      }
    });
    const tip = new Vector3();
    const reached = new Set<string>();
    for (let f = 0; f < 54; f++) {
      draw(1);
      for (const p of pickers) {
        if (reached.has(p.id)) continue;
        expect(p.travel.settled).toBe(true);
        const { x, y, z } = p.travel.destination!.task.aim!;
        const aim = new Vector3(x, y, z);
        const near = fruit.filter((v) => v.distanceToSquared(aim) < 0.18 ** 2);
        for (const { palm } of p.rig.arms) {
          const points = palm.geometry.attributes.position;
          for (let j = 0; j < points.count; j++) {
            tip.fromBufferAttribute(points, j).applyMatrix4(palm.matrixWorld);
            if (near.some((v) => v.distanceToSquared(tip) < 0.05 ** 2)) {
              reached.add(p.id);
              break;
            }
          }
        }
      }
    }
    expect(reached).toEqual(new Set(group.map((v) => v.id)));
    expect(dist(a.rig.root.position, spot)).toBeLessThan(0.01);
    const positions = pickers.map((p) => p.rig.root.position.clone());
    for (const [i, p] of positions.entries()) {
      for (const q of positions.slice(i + 1)) expect(dist(p, q)).toBeGreaterThan(0.55);
    }
    cast.remove('Kira');
    draw(40);
    for (const i of [1, 2]) expect(dist(pickers[i].rig.root.position, positions[i])).toBeLessThan(0.01);
  } finally {
    dispose();
  }
});

function dropped(id: string, x: number, y: number, item: string) {
  return { id, pos: { x, y }, day: 7, items: [{ item, qty: 1, bornDay: 7, wear: 0 }] };
}
function yara(): CharacterView {
  return {
    id: 'c86',
    name: 'Yara',
    pos: { x: 5, y: 7 },
    facing: 'down',
    look: { hair: '#986637', shirt: '#67232e' },
    driver: 'routine',
    status: 'awake',
    job: 'hunter',
    doing: 'resting outside their home',
    thought: '',
  };
}

test.each(['resting', 'when it appears', 'walking'] as const)('a fish crate leaves room for Yara (%s)', (how) => {
  const { cast, resources, draw, dispose } = shore('crates');
  const visitor = yara();
  const fish = dropped('g751', 5, 7, 'fish'),
    second = dropped('g750', 5, 8, 'fish');
  const crates = [fish, second];
  const walking = how === 'walking';
  const clearance = (p: { x: number; z: number }) =>
    Math.min(
      ...crates.map((c) => {
        const b = tile(c.pos);
        return Math.max(Math.abs(p.x - b.x) - 0.575, Math.abs(p.z - b.z) - 0.465);
      })
    );
  try {
    cast.sync([walking ? { ...visitor, pos: { x: 3, y: 7 }, doing: 'walking' } : visitor], []);
    if (how === 'when it appears') draw(125);
    resources!.sync([], crates);
    cast.dirty = true;
    draw(1);
    if (walking) cast.sync([{ ...visitor, pos: { x: 7, y: 7 }, doing: 'walking' }], []);
    const a = cast.residents.get(visitor.id)!;
    let nearest = Infinity;
    for (let i = 0; i < 195; i++) {
      draw(1);
      if (walking) nearest = Math.min(nearest, clearance(a.travel.pos));
    }
    expect(a.travel.settled).toBe(true);
    if (walking) {
      expect(nearest).toBeGreaterThan(0.04);
      expect(dist(a.travel.pos, tile({ x: 7, y: 7 }))).toBeLessThan(0.01);
    } else {
      expect(a.pose.seated).toBe(true);
      expect(clearance(a.travel.pos)).toBeGreaterThan(0.2);
      for (const leg of a.rig.legs) expect(clearance(leg.ankle.getWorldPosition(new Vector3()))).toBeGreaterThan(0.02);
    }
  } finally {
    dispose();
  }
});

test('the exact crate controls which way Yara turns and reaches, even with fish at her feet', () => {
  const { cast, resources, draw, dispose } = shore('crates');
  const fish = dropped('g751', 5, 7, 'fish');
  const grain = dropped('g750', 5, 8, 'grain');
  const visitor = { ...yara(), doing: 'gathering things left on the ground' };
  const gather = (takes?: string) => {
    cast.sync([takes ? { ...visitor, takes } : visitor], []);
    draw(75);
    const a = cast.residents.get(visitor.id)!;
    expect(a.travel.settled).toBe(true);
    return a;
  };
  const check = (pile: typeof fish, takes?: string) => {
    const a = gather(takes);
    const crate = tile(pile.pos);
    expect(a.travel.destination!.task.tool).toBe('hands');
    expect(dist(a.travel.destination!.task.aim!, crate)).toBeLessThan(0.45);
    for (let i = 0; i < 30; i++) {
      draw(1);
      expect(
        a.rig.arms.some(({ palm }) => {
          const p = palm.getWorldPosition(new Vector3());
          return Math.abs(p.x - crate.x) < 0.575 && Math.abs(p.z - crate.z) < 0.465;
        })
      ).toBe(true);
    }
  };
  try {
    resources!.sync([], [fish, grain]);
    check(grain, grain.id);
    check(fish, fish.id);
    resources!.sync([], [fish]);
    cast.dirty = true;
    expect(gather(grain.id).travel.destination!.task.tool).toBeUndefined();
    // A client on an older server still sees someone fetch from the nearest crate.
    check(fish);
  } finally {
    dispose();
  }
});

test('two piles dropped on one tile keep their own crates when Yara takes the second', () => {
  const { cast, resources, draw, dispose } = shore('crates');
  const fish = dropped('g846', 5, 8, 'fish'),
    grain = dropped('g914', 5, 8, 'grain');
  const visitor = { ...yara(), doing: 'gathering things left on the ground', takes: grain.id };
  const position = (id: string) => {
    const { x, z } = resources!.crates.find((c) => c.id === id)!;
    return { x, z };
  };
  try {
    resources!.sync([], [grain, fish]);
    cast.sync([visitor], []);
    draw(75);
    const first = position(fish.id),
      second = position(grain.id);
    expect(dist(first, tile(fish.pos))).toBeLessThan(0.01);
    expect(Math.abs(first.x - second.x) >= 1.15 || Math.abs(first.z - second.z) >= 0.93).toBe(true);
    const actor = cast.residents.get(visitor.id)!;
    expect(actor.travel.settled).toBe(true);
    expect(dist(actor.travel.destination!.task.aim!, second)).toBeLessThan(0.45);
    const before = { ...actor.travel.pos };
    resources!.sync([], [fish, { ...grain, items: grain.items.map((i) => ({ ...i, qty: 2 })) }]);
    cast.dirty = true;
    draw(3);
    expect(position(grain.id)).toEqual(second);
    expect(actor.travel.pos).toEqual(before);
    resources!.sync([], [fish]);
    cast.dirty = true;
    draw(30);
    expect(resources!.crates).toHaveLength(1);
    expect(position(fish.id)).toEqual(first);
    expect(actor.travel.destination!.task.tool).toBeUndefined();
  } finally {
    dispose();
  }
});

test('even on a bank with just one way in, Yara can reach into her own crate without touching another', () => {
  const { cast, resources, draw, dispose } = shore('cove');
  const boxes = ['fish', 'grain', 'bread', 'wood'].map((kind, i) => dropped('g' + (846 + i), 5, 8, kind));
  const visitor = { ...yara(), doing: 'gathering things left on the ground', takes: boxes[0]!.id };
  try {
    resources!.sync([], boxes);
    cast.sync([visitor], []);
    draw(70);
    const actor = cast.residents.get(visitor.id)!;
    expect(actor.travel.settled).toBe(true);
    const crates = resources!.crates;
    expect(crates).toHaveLength(boxes.length);
    const mine = crates.find((c) => c.id === visitor.takes)!;
    const above = (p: Vector3, c: typeof mine) => Math.abs(p.x - c.x) < c.w / 2 && Math.abs(p.z - c.z) < c.d / 2;
    for (let j = 0; j < crates.length; j++)
      for (const other of crates.slice(j + 1)) {
        const c = crates[j]!;
        expect(Math.abs(c.x - other.x) >= (c.w + other.w) / 2 || Math.abs(c.z - other.z) >= (c.d + other.d) / 2).toBe(
          true
        );
      }
    for (let i = 0; i < 36; i++) {
      draw(1);
      const palms = actor.rig.arms.map((a) => a.palm.getWorldPosition(new Vector3()));
      expect(palms.every((p) => above(p, mine))).toBe(true);
      expect(palms.some((p) => p.y > 0 && p.y < 0.41)).toBe(true);
    }
  } finally {
    dispose();
  }
});

test.each([false, true])('a villager sitting on the bank keeps both boots on dry ground (still %s)', (still) => {
  const { cast, stage, draw, dispose } = shore('river');
  try {
    const visitor: CharacterView = { ...yara(), pos: { x: 6, y: 7 }, facing: 'right' };
    stage.still = still;
    cast.sync([visitor], []);
    draw(110);
    const actor = cast.residents.get(visitor.id)!;
    expect(actor.pose.seated).toBe(true);
    const edge = 7 * TILE;
    for (const leg of actor.rig.legs) {
      const toe = leg.ankle.localToWorld(new Vector3(0, -0.08, 0.17));
      expect(toe.x).toBeLessThan(edge);
    }
  } finally {
    dispose();
  }
});

test('the ridge leaves the whole path clear up to head height', () => {
  const { land, dispose } = shore('ridge');
  try {
    land.root.updateWorldMatrix(true, true);
    const edge = 4 * TILE;
    // The rock faces are solid. Leave out the firs and the clumps of grass.
    const solid = land.root.children.filter((m) => m instanceof Mesh && !(m instanceof InstancedMesh));
    const ray = new Raycaster(new Vector3(), new Vector3(-1, 0, 0), 0, 2 * TILE);
    // At ankle height a crag can appear clear even when its broad middle reaches into the path.
    let hit = 0,
      overhang = -Infinity;
    for (let i = 0; i < 80; i++)
      for (const h of [0.09, 0.33, 0.57, 0.81, 1.05, 1.29, 1.55, 1.82]) {
        ray.ray.origin.set(edge + TILE / 2, h, TILE * (3 + (i + 0.5) / 8));
        const face = ray.intersectObjects(solid, false)[0];
        if (face) {
          hit++;
          overhang = Math.max(overhang, face.point.x - edge);
        }
      }
    expect(hit).toBeGreaterThan(80);
    expect(overhang).toBeLessThan(0.001);
  } finally {
    dispose();
  }
});

test.each(['left', 'down'] as const)(
  'two people sitting on the same square leave room for boots and hands (%s)',
  (facing) => {
    const { cast, draw, dispose } = shore('crates');
    try {
      const cleo: CharacterView = { ...yara(), id: 'c27', name: 'Cleo', job: 'miller', facing: 'right' };
      const leif: CharacterView = { ...yara(), id: 'v348', name: 'Leif', job: 'fisher', facing };
      cast.sync([cleo, leif], []);
      draw(110);
      const visitors = [cast.residents.get(cleo.id)!, cast.residents.get(leif.id)!];
      const tip = new Vector3();
      for (let j = 0; j < visitors.length; j++) {
        const actor = visitors[j]!,
          companion = visitors[1 - j]!;
        expect(actor.pose.seated).toBe(true);
        const hands = companion.rig.arms.map(({ palm }) => palm.getWorldPosition(new Vector3()));
        for (const leg of actor.rig.legs) {
          tip.set(0, -0.08, 0.17).applyMatrix4(leg.ankle.matrixWorld);
          expect(dist(tip, companion.travel.pos)).toBeGreaterThan(0.24);
          for (const p of hands) expect(dist(tip, p)).toBeGreaterThan(0.115);
        }
      }
    } finally {
      dispose();
    }
  }
);

test('talking on the ground turns the head and keeps the feet planted', () => {
  const { cast, draw, dispose } = shore('crates');
  try {
    const cleo: CharacterView = { ...yara(), id: 'c27', name: 'Cleo', facing: 'down' };
    const leif: CharacterView = {
      ...yara(),
      id: 'v348',
      name: 'Leif',
      pos: { x: cleo.pos.x + 1, y: cleo.pos.y },
      facing: 'left',
      doing: 'pausing',
    };
    cast.sync([cleo, leif], []);
    draw(100);
    const { rig, pose } = cast.residents.get(cleo.id)!;
    expect(pose.seated).toBe(true);
    const start = rig.legs.map((l) => l.ankle.getWorldPosition(new Vector3()));
    let prior = rig.head.rotation.y;
    let moved = 0,
      turn = 0;
    const p = new Vector3();
    for (const talking of [true, false]) {
      cast.sync([talking ? { ...cleo, talks: leif.id } : cleo], []);
      for (let i = 0; i < 34; i++) {
        draw(1);
        const yaw = rig.head.rotation.y;
        turn = Math.max(turn, Math.abs(yaw - prior));
        prior = yaw;
        for (const [j, leg] of rig.legs.entries()) {
          moved = Math.max(moved, start[j]!.distanceTo(leg.ankle.getWorldPosition(p)));
        }
      }
      if (talking) expect(prior).toBeGreaterThan(0.72);
      else expect(Math.abs(prior)).toBeLessThan(0.17);
    }
    expect(moved).toBeLessThan(0.02);
    expect(turn).toBeLessThan(0.23);
  } finally {
    dispose();
  }
});

test('meadow growth under a dropped crate returns when the crate leaves', () => {
  const { land, cast, resources, stage, draw, dispose } = shore('crates');
  try {
    // Check positions in the landscape itself, including the flowers.
    Object.assign(stage.lens, { sees: () => true, scale: 80 });
    const pile = dropped('g201', 5, 8, 'fish');
    const center = tile(pile.pos);
    const sample = (there: boolean) => {
      resources!.sync([], there ? [pile] : []);
      cast.dirty = true;
      draw(1);
      land.update();
      const heights: number[] = [];
      land.root.traverse((m) => {
        if (!(m instanceof Mesh) || m instanceof InstancedMesh) return;
        const p = m.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) {
          if (Math.abs(p.getX(i) - center.x) < 0.55 && Math.abs(p.getZ(i) - center.z) < 0.43 && p.getY(i) > 0.07)
            heights.push(p.getY(i));
        }
      });
      return heights;
    };
    const growth = sample(false);
    expect(growth.length).toBeGreaterThan(0);
    expect(sample(true)).toEqual([]);
    expect(sample(false)).toEqual(growth);
  } finally {
    dispose();
  }
});

test.each(['berries', 'herbs'] as const)(
  'a dropped crate stays clear of regrowing %s and can still be reached',
  (what) => {
    const { cast, resources, draw, dispose } = shore(what);
    const { node } = resources!.models.get('n160')!;
    const pile = dropped('g201', node.pos.x, node.pos.y, 'fish');
    try {
      resources!.sync([{ ...node, amount: 0 }], [pile]);
      cast.sync([{ ...yara(), doing: 'gathering things left on the ground', takes: pile.id }], []);
      draw(60);
      const before = { ...resources!.crates[0]! };
      resources!.sync([node], [pile]);
      cast.dirty = true;
      draw(10);
      const c = resources!.crates[0]!;
      expect(c.id).toBe(pile.id);
      expect(dist(c, before)).toBeLessThan(0.001);
      const visitor = cast.residents.get('c86')!;
      expect(visitor.travel.settled).toBe(true);
      const p = new Vector3();
      const over = () => Math.abs(p.x - c.x) < c.w / 2 && Math.abs(p.z - c.z) < c.d / 2;
      for (const a of visitor.rig.arms) {
        a.palm.getWorldPosition(p);
        expect(over()).toBe(true);
      }
      const { root } = resources!.models.get(node.id)!;
      let leaves = 0,
        through = 0;
      root.traverse((m) => {
        if (!(m instanceof Mesh)) return;
        const v = m.geometry.attributes.position;
        for (let i = 0; i < v.count; i++) {
          p.fromBufferAttribute(v, i).applyMatrix4(m.matrixWorld);
          if (p.y < 0.08) continue;
          leaves++;
          if (over()) through++;
        }
      });
      expect(leaves).toBeGreaterThan(0);
      expect(through).toBe(0);
    } finally {
      dispose();
    }
  }
);

function angler(name: string, bare: boolean): CharacterView {
  return {
    id: name,
    name,
    status: 'awake',
    driver: 'routine',
    facing: 'right',
    job: 'fisher',
    look: { hair: '#834529', shirt: '#3c676d' },
    thought: '',
    pos: { x: 6, y: 7 },
    doing: 'gathering fish',
    works: { x: 7, y: 7, node: 'pool' },
    ...(bare ? { bare: true } : {}),
  };
}

test.each(['by hand', 'with rods'])('three people fish %s at the same spot from separate places', (how) => {
  const { cast, draw, dispose } = shore('river');
  const bare = how === 'by hand';
  const people = ['Uma', 'Lin', 'Ember'].map((name) => angler(name, bare));
  try {
    cast.sync(people, []);
    const group = people.map((v) => cast.residents.get(v.id)!);
    const reached = new Set<string>();
    const tip = new Vector3();
    let closest = Infinity;
    for (let f = 0; f < 120; f++) {
      draw(1);
      for (const [i, a] of group.entries()) {
        const p = a.rig.root.position,
          spot = cell(p);
        expect(cast.streets.dry(spot.x, spot.y)).toBe(true);
        for (const other of group.slice(i + 1)) closest = Math.min(closest, dist(p, other.rig.root.position));
        if (!bare || reached.has(a.id)) continue;
        // Bare hands must actually get down to the water. Aiming the task
        // at the pool while grasping empty air on land is not sufficient.
        for (const { palm } of a.rig.arms) {
          const vertices = palm.geometry.attributes.position;
          for (let j = 0; j < vertices.count; j++) {
            tip.fromBufferAttribute(vertices, j).applyMatrix4(palm.matrixWorld);
            if (tip.y > -0.14) continue;
            const p = cell(tip);
            if (!cast.streets.dry(p.x, p.y)) {
              reached.add(a.id);
              break;
            }
          }
        }
      }
    }
    expect.soft(closest).toBeGreaterThan(0.62);
    if (bare) expect(reached).toEqual(new Set(people.map((v) => v.id)));
    else {
      const ends = cast.root.children
        .filter((o): o is Line => o instanceof Line)
        .map((line) => {
          const attr = line.geometry.attributes.position;
          return new Vector3().fromBufferAttribute(attr, attr.count - 1).applyMatrix4(line.matrixWorld);
        });
      expect(ends).toHaveLength(3);
      for (const [i, v] of ends.entries()) {
        const p = cell(v);
        expect(cast.streets.dry(p.x, p.y)).toBe(false);
        for (const u of ends.slice(i + 1)) expect(dist(v, u)).toBeGreaterThan(0.4);
      }
    }
    const two = group.slice(1).map((a) => a.rig.root.position.clone());
    cast.remove(people[0].id);
    draw(30);
    two.forEach((p, i) => expect(dist(p, group[i + 1].rig.root.position)).toBeLessThan(0.01));
  } finally {
    dispose();
  }
});

test('an angler kneels and gets up smoothly even when the next catch starts one frame later', () => {
  const { cast, draw, dispose } = shore('river');
  const fishing = angler('c23', true);
  const resting: CharacterView = { ...fishing, doing: 'pausing', works: undefined, bare: undefined };
  const away = { ...resting, pos: { x: 5, y: 7 } };
  try {
    cast.sync([away], []);
    draw(3);
    const actor = cast.residents.get(fishing.id)!;
    const head = () => actor.rig.head.getWorldPosition(new Vector3()).y;
    const standing = head();
    let last = standing;
    let biggest = 0;
    const watch = (v: CharacterView, frames: number) => {
      cast.sync([v], []);
      for (let i = 0; i < frames; i++) {
        draw(1);
        const y = head();
        biggest = Math.max(biggest, Math.abs(y - last));
        last = y;
      }
    };
    watch(fishing, 90);
    expect(head()).toBeLessThan(standing - 0.6);
    // At 4× a whole tick of rest between two successive gathers can
    // occupy a single frame. The angler used to stand and drop 1.1 m.
    watch(resting, 1);
    watch(fishing, 60);
    expect(head()).toBeLessThan(standing - 0.6);
    watch(away, 75);
    expect(actor.travel.settled).toBe(true);
    expect(head()).toBeCloseTo(standing, 1);
    expect(biggest).toBeLessThan(0.24);
  } finally {
    dispose();
  }
});

test.each(['leaving', 'interrupted', 'rain'] as const)('outdoor rest and recovery (%s)', (how) => {
  const { cast, stage, draw, dispose } = shore('river');
  const v: CharacterView = {
    id: 'visitor',
    name: 'Cleo',
    status: 'awake',
    driver: 'routine',
    facing: 'down',
    job: 'carpenter',
    look: { hair: '#834529', shirt: '#3c676d' },
    thought: '',
    pos: { x: 4, y: 6 },
    doing: 'resting in the grass',
  };
  try {
    cast.sync([v], []);
    draw(1);
    const { rig, travel } = cast.residents.get(v.id)!;
    const head = () => rig.head.getWorldPosition(new Vector3()).y;
    const height = head();
    let last = height;
    let biggest = 0;
    let lowest = height;
    let slide = 0;
    const origin = tile(v.pos);
    const watch = (frames: number) => {
      for (let f = 0; f < frames; f++) {
        draw(1);
        const y = head();
        biggest = Math.max(biggest, Math.abs(y - last));
        lowest = Math.min(lowest, y);
        if (y < height - 0.35) slide = Math.max(slide, dist(origin, rig.root.position));
        last = y;
      }
    };
    watch(how === 'interrupted' ? 59 : 103);
    const rain = how === 'rain';
    const next = rain ? v.pos : { x: 4, y: 8 };
    if (rain) stage.weather = 'rain';
    else cast.sync([{ ...v, doing: 'walking', pos: next }], []);
    watch(75);
    expect(lowest).toBeLessThan(height - (how === 'interrupted' ? 0.06 : 0.58));
    expect(head()).toBeCloseTo(height, 1);
    expect(travel.settled).toBe(true);
    expect(dist(travel.pos, tile(next))).toBeLessThan(0.01);
    expect(slide).toBeLessThan(0.08);
    expect(biggest).toBeLessThan(0.19);
  } finally {
    dispose();
  }
});

function passingVillager(id: string, x: number, y: number, facing: CharacterView['facing']): CharacterView {
  return { ...yara(), id, name: id, pos: { x, y }, facing, doing: 'walking to the market' };
}

test.each(['opposite', 'across', 'pausing', 'resting', 'reduced motion'] as const)(
  'walkers make room for a neighbour (%s)',
  (scene) => {
    const { stage, cast, draw, dispose } = shore('crates');
    try {
      const still = scene === 'reduced motion';
      Object.assign(stage, { still });
      const moving = scene === 'opposite' || scene === 'across';
      const pair = (i: number) => {
        const other =
          scene === 'opposite'
            ? passingVillager('v330', 11 - i, 7, 'left')
            : scene === 'across'
              ? passingVillager('v330', 7, 3 + i, 'down')
              : {
                  ...passingVillager('v330', 7, 7, 'down'),
                  doing: scene === 'resting' ? 'resting beside the road' : 'pausing',
                };
        return [passingVillager('c22', 3 + i, 7, 'right'), other] as const;
      };
      const sync = (i: number) => cast.sync([...pair(i)], []);
      sync(0);
      draw(90);
      const walker = cast.residents.get('c22')!.rig.root.position;
      const other = cast.residents.get('v330')!.rig;
      const start = other.root.position.clone();
      let nearest = Infinity,
        drift = 0,
        step = 0,
        toBoot = Infinity;
      const toe = new Vector3(),
        last = walker.clone();
      for (let i = 1; i <= 8; i++) {
        sync(i);
        for (let j = 0; j < (i === 8 ? 60 : 6); j++) {
          draw(1);
          nearest = Math.min(nearest, dist(walker, other.root.position));
          step = Math.max(step, dist(walker, last));
          last.copy(walker);
          drift = Math.max(drift, dist(other.root.position, start));
          if (scene === 'resting')
            for (const leg of other.legs) {
              toe.set(0, -0.08, 0.17).applyMatrix4(leg.ankle.matrixWorld);
              toBoot = Math.min(toBoot, dist(walker, toe));
            }
        }
      }
      expect(nearest).toBeGreaterThan(0.46);
      if (scene === 'resting') expect(toBoot).toBeGreaterThan(0.25);
      if (!still) expect(step).toBeLessThan(0.49);
      if (!moving) expect(drift).toBeLessThan(0.01);
      expect(dist(walker, tile(pair(8)[0].pos))).toBeLessThan(0.015);
      expect(dist(other.root.position, tile(pair(8)[1].pos))).toBeLessThan(0.015);
    } finally {
      dispose();
    }
  }
);

test('two people walking west stay on course as they briefly share a tile', () => {
  const { cast, draw, dispose } = shore('crates');
  try {
    // Kira and Moss step on alternate updates. Neither should turn back at a tile boundary.
    const pair = (i: number) =>
      [0, 1].map((j) => ({
        ...passingVillager('c' + (35 + j), 12 - j - Math.floor((i + 1 - j) / 2), 8, 'left'),
        doing: j ? 'out for a walk' : 'on the way to gather herbs',
      }));
    cast.sync(pair(0), []);
    draw(6);
    const people = pair(0).map((v) => cast.residents.get(v.id)!.rig.root);
    const previous = people.map((p) => p.position.x);
    let nearest = Infinity,
      back = 0,
      east = 0;
    for (let i = 1; i <= 16; i++) {
      cast.sync(pair(i), []);
      for (let f = 0; f < 6; f++) {
        draw(1);
        nearest = Math.min(nearest, dist(people[0]!.position, people[1]!.position));
        for (const [j, p] of people.entries()) {
          back = Math.max(back, p.position.x - previous[j]!);
          east = Math.max(east, Math.sin(p.rotation.y));
          previous[j] = p.position.x;
        }
      }
    }
    expect(back).toBeLessThan(0.04);
    expect(east).toBeLessThan(0.7);
    expect(nearest).toBeGreaterThan(0.42);
  } finally {
    dispose();
  }
});

test.each(['fish', 'grain', 'tool'])('the %s rests on the crate lining and Yara takes it where it lies', (item) => {
  const { resources, cast, draw, dispose } = shore('crates');
  const pile = dropped('g751', 5, 7, item);
  const crate = resources!;
  const p = tile(pile.pos);
  // Isolate the visible item by comparing the loaded and empty crate at the same place.
  const points = () => {
    const all = new Map<string, Vector3>();
    crate.root.updateMatrixWorld(true);
    crate.root.traverse((mesh) => {
      if (!(mesh instanceof Mesh)) return;
      const a = mesh.geometry.getAttribute('position');
      for (let i = 0; i < a.count; i++) {
        const v = new Vector3().fromBufferAttribute(a, i).applyMatrix4(mesh.matrixWorld);
        all.set(v.toArray().join(), v);
      }
    });
    return all;
  };
  try {
    crate.sync([], [{ ...pile, items: [] }]);
    const bare = points();
    const floor = new Raycaster(new Vector3(p.x, 1, p.z), new Vector3(0, -1, 0)).intersectObject(crate.root, true)[0]!
      .point.y;
    crate.sync([], [pile]);
    const visible = [...points()].filter(([key]) => !bare.has(key)).map(([, v]) => v);
    const v = {
      ...yara(),
      // From the west the gap beside the tool handle is directly ahead.
      pos: item === 'tool' ? { x: 4, y: 7 } : { x: 5, y: 8 },
      facing: 'up' as const,
      takes: pile.id,
      doing: 'gathering things left on the ground',
    };
    cast.sync([v], []);
    draw(70);
    const a = cast.residents.get(v.id)!;
    let farthest = 0;
    for (let j = 0; j < 30; j++) {
      draw(1);
      const hands = a.rig.arms.map((h) => h.palm.getWorldPosition(new Vector3()));
      let nearest = Infinity;
      for (const hand of hands) for (const point of visible) nearest = Math.min(nearest, point.distanceTo(hand));
      farthest = Math.max(farthest, nearest);
    }
    expect(visible.length).toBeGreaterThan(0);
    if (item === 'grain') expect(visible.reduce((y, v) => Math.max(y, v.y), -Infinity)).toBeLessThan(0.62);
    const air = visible.reduce((y, v) => Math.min(y, v.y), Infinity) - floor;

    expect(Math.abs(air)).toBeLessThan(0.025);
    expect(farthest).toBeLessThan(0.09);
  } finally {
    dispose();
  }
});

test.each(['fish', 'grain', 'at the water', 'reduced motion'] as const)(
  'a villager reaching for dropped goods keeps both knees outside the crate (%s)',
  (how) => {
    const narrow = how === 'at the water';
    const { stage, resources, cast, draw, dispose } = shore(narrow ? 'cove' : 'crates');
    const pile = dropped('g846', 5, 8, how === 'grain' ? 'grain' : 'fish');
    try {
      Object.assign(stage, { still: how === 'reduced motion' });
      resources!.sync([], narrow ? [pile, dropped('g914', 5, 7, 'grain'), dropped('g970', 5, 8, 'bread')] : [pile]);
      const v = {
        ...yara(),
        pos: { x: 5, y: narrow ? 7 : 9 },
        takes: pile.id,
        doing: 'gathering things left on the ground',
      };
      cast.sync([v], []);
      draw(75);
      const a = cast.residents.get(v.id)!;
      expect(a.travel.settled).toBe(true);
      expect(a.travel.destination?.task.tool).toBe('hands');
      const p = new Vector3();
      let inside = 0;
      for (let frame = 0; frame < 24; frame++) {
        draw(1);
        for (const leg of a.rig.legs)
          leg.traverseVisible((mesh) => {
            if (!(mesh instanceof Mesh)) return;
            const points = mesh.geometry.getAttribute('position');
            for (let i = 0; i < points.count; i++) {
              p.fromBufferAttribute(points, i).applyMatrix4(mesh.matrixWorld);
              for (const c of resources!.crates) {
                const y = p.y - (c.y ?? 0);
                if (y > 0.02 && y < 0.4)
                  inside = Math.max(inside, Math.min(c.w / 2 - Math.abs(p.x - c.x), c.d / 2 - Math.abs(p.z - c.z)));
              }
            }
          });
      }
      expect(inside).toBeLessThan(0.005);
    } finally {
      dispose();
    }
  }
);

test('a crate leaves room for Yara to pass both ways in the one-tile lane by the water', () => {
  const { resources, cast, draw, dispose } = shore('cove');
  const entry = { ...yara(), pos: { x: 5, y: 6 }, doing: 'pausing' };
  const food = dropped('g846', 5, 8, 'fish');
  const row = dropped('g914', 5, 7, 'grain');
  const other = dropped('g970', 5, 8, 'bread');
  try {
    resources!.sync([], [food, row, other]);
    cast.sync([entry], []);
    draw(30);
    const actor = cast.residents.get(entry.id)!;
    let room = Infinity,
      water = 0,
      step = 0;
    const walk = () => {
      for (let i = 0; i < 65; i++) {
        const before = { ...actor.travel.pos };
        draw(1);
        const p = actor.travel.pos;
        step = Math.max(step, dist(p, before));
        if (!cast.streets.open(p, 0.1)) water++;
        for (const c of resources!.crates)
          room = Math.min(room, Math.max(Math.abs(p.x - c.x) - c.w / 2, Math.abs(p.z - c.z) - c.d / 2));
      }
    };
    cast.sync([{ ...entry, pos: row.pos, takes: food.id, doing: 'gathering things left on the ground' }], []);
    walk();
    expect(actor.travel.settled).toBe(true);
    expect(actor.travel.destination?.task.tool).toBe('hands');
    resources!.sync([], [row, other]);
    cast.sync([entry], []);
    walk();

    expect(room).toBeGreaterThan(0.1);
    expect(water).toBe(0);
    expect(step).toBeLessThan(0.4);
    expect(dist(actor.travel.pos, tile(entry.pos))).toBeLessThan(0.01);
  } finally {
    dispose();
  }
});

test('wheat parts around a dropped crate and returns to the same rows when it is taken', () => {
  const { resources, dispose } = shore('crates');
  const garden = resources!;
  const wheat = { id: 'n23', kind: 'field', pos: { x: 7, y: 7 }, ownerId: null, amount: 12 };
  const box = dropped('g914', 7, 7, 'grain');
  const centre = tile(box.pos);
  const sample = () => {
    const field = garden.models.get(wheat.id)!.animated as Mesh;
    field.updateWorldMatrix(true, false);
    const { geometry: g } = field,
      point = new Vector3(),
      index = g.getIndex()!;
    let inside = 0;
    for (let i = 0; i < index.count; i++) {
      point.fromBufferAttribute(g.getAttribute('position'), index.getX(i)).applyMatrix4(field.matrixWorld);
      if (Math.abs(point.x - centre.x) < 0.575 && Math.abs(point.z - centre.z) < 0.465) inside++;
    }
    return { count: index.count, inside };
  };
  try {
    garden.sync([wheat], []);
    const before = sample();
    expect(before.inside).toBeGreaterThan(0);
    garden.sync([wheat], [box]);
    const behind = sample();
    expect(behind.inside).toBe(0);
    expect(behind.count).toBeGreaterThan(before.count * 0.8);
    expect(garden.crates[0]!.y).toBeGreaterThan(0.025);
    garden.sync([wheat], []);
    expect(sample()).toEqual(before);
  } finally {
    dispose();
  }
});

test('a sheaf in a mixed crate stays clear of the gatherer’s face', () => {
  const { cast, resources, draw, dispose } = shore('crates');
  try {
    const names = ['pie', 'grain', 'berries'];
    const pile = dropped('g846', 5, 8, 'pie');
    pile.items = names.map((item) => ({ ...pile.items[0]!, item }));
    resources!.sync([], [pile]);
    const v = { ...yara(), takes: pile.id, doing: 'gathering things left on the ground' };
    cast.sync([v], []);
    draw(74);
    const a = cast.residents.get(v.id)!,
      c = resources!.crates.find((b) => b.id === v.takes)!;
    expect(a.travel.settled).toBe(true);
    expect(a.travel.destination?.task.tool).toBe('hands');
    expect(c.things).toHaveLength(names.length);
    // The top of a sheaf must not reach somebody's face as they bend over.
    const head = a.rig.head.getWorldPosition(new Vector3()),
      point = new Vector3();
    let near = Infinity;
    resources!.root.traverseVisible((mesh) => {
      if (!(mesh instanceof Mesh)) return;
      const pos = mesh.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++)
        near = Math.min(near, point.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).distanceTo(head));
    });
    expect(near).toBeGreaterThan(0.12);
  } finally {
    dispose();
  }
});
