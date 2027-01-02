import type { CharacterView, Place } from '@metaville/shared';
import { InstancedMesh, Line, Mesh, Raycaster, Scene, Vector3 } from 'three';
import { afterEach, expect, test, vi } from 'vitest';
import { heel } from '../src/three/anatomy';
import { Cast } from '../src/three/cast';
import { Landscape } from '../src/three/land';
import type { Resources } from '../src/three/nature';
import { Places } from '../src/three/places';
import type { Stage } from '../src/three/stage';
import { cell, dist, type World } from '../src/three/space';

afterEach(() => {
  vi.unstubAllGlobals();
});

function shore(kind: 'bank' | 'bridge' | 'stones' | 'earth' | 'river') {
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
  const width = 16;
  const terrain: World['terrain'] = Array(width * width).fill('grass');
  const i = 7 * width + 6;
  const buildings: Place[] = [];
  if (kind === 'bank') {
    // The mender of this narrow stall stands on the right bank, about
    // halfway down the last triangle of grass before the water.
    buildings.push({
      id: 'stall',
      pos: { x: 6, y: 5 },
      kind: 'market',
      size: { w: 1, h: 4 },
      ownerId: null,
      condition: 32,
    });
    for (let y = 5; y <= 9; y++) {
      for (const x of [5, 7]) terrain[y * width + x] = 'water';
    }
    terrain[9 * width + 6] = 'water';
  } else if (kind === 'bridge') {
    terrain[i] = 'path';
    terrain[i - 1] = terrain[i + 1] = 'water';
  } else if (kind === 'river') {
    for (let y = 1; y < width - 1; y++) for (let x = 7; x <= 9; x++) terrain[y * width + x] = 'water';
  }
  const world = {
    width,
    height: width,
    terrain,
    buildings,
    nodes: [],
    piles: [],
    looks: { nodes: {}, species: {} },
    sizes: { market: { name: 'Market', w: 8, h: 4 } },
    road: { laid: kind === 'stones' ? [i] : [], coming: kind === 'earth' ? [i] : [] },
  } as unknown as World;
  const land = new Landscape(stage, world);
  const places = new Places(stage, world);
  const cast = new Cast(stage, world, places, { models: new Map() } as Resources);
  const c: CharacterView = {
    id: 'c26',
    name: 'Zuri',
    driver: 'routine',
    status: 'awake',
    facing: 'down',
    job: 'carpenter',
    look: { hair: '#83563c', shirt: '#156144' },
    pos: { x: 6, y: kind === 'bank' ? 4 : 7 },
    thought: '',
    doing: kind === 'bank' ? 'repairing the market' : 'pausing',
    ...(kind === 'bank' ? { works: { building: 'stall' } } : {}),
  };
  if (kind !== 'river') cast.sync([c], []);
  places.sync(buildings, cast.views);
  cast.streets.update([...places.all.values()].map((h) => h.plan));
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
    cast,
    draw,
    land,
    dispose: () => {
      cast.dispose();
      places.dispose();
      land.dispose();
    },
  };
}

// Measure against the triangles on screen. Comparing with the rig's own
// height function would miss a discrepancy between the drawing and the pose.
test.each(['bank', 'bridge', 'stones', 'earth'] as const)('both soles rest on the rendered %s', (kind) => {
  const { cast, land, draw, dispose } = shore(kind);
  try {
    const actor = cast.residents.get('c26')!;
    draw(10);
    expect(actor.travel.settled).toBe(true);
    if (kind === 'bank') expect(actor.travel.destination?.task.tool).toBe('hammer');
    const down = new Vector3(0, -1, 0);
    for (const leg of actor.rig.legs) {
      const sole = leg.ankle.localToWorld(new Vector3(0, -heel, 0.036));
      const hits = new Raycaster(new Vector3(sole.x, 0.122, sole.z), down, 0, 0.66).intersectObject(land.root);
      const hit = hits.find(
        (x) => x.object instanceof Mesh && !(x.object instanceof InstancedMesh) && (x.face?.normal.y ?? 0) > 0.8
      );
      expect(hit).toBeDefined();
      if (kind === 'bank') expect(hit!.point.y).toBeLessThan(-0.06);
      else expect(hit!.point.y).toBeGreaterThan(0.02);
      expect(Math.abs(sole.y - hit!.point.y)).toBeLessThan(0.016);
    }
  } finally {
    dispose();
  }
});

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
