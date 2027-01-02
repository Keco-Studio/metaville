import type { CharacterView, Place } from '@metaville/shared';
import { InstancedMesh, Mesh, Raycaster, Scene, Vector3 } from 'three';
import { afterEach, expect, test, vi } from 'vitest';
import { heel } from '../src/three/anatomy';
import { Cast } from '../src/three/cast';
import { Landscape } from '../src/three/land';
import type { Resources } from '../src/three/nature';
import { Places } from '../src/three/places';
import type { Stage } from '../src/three/stage';
import type { World } from '../src/three/space';

afterEach(() => {
  vi.unstubAllGlobals();
});

function shore(kind: 'bank' | 'bridge' | 'stones' | 'earth') {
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
  cast.sync([c], []);
  places.sync(buildings, cast.views);
  cast.streets.update([...places.all.values()].map((h) => h.plan));
  for (const h of places.all.values()) h.settle(cast.streets, []);
  cast.dirty = true;
  const actor = cast.residents.get(c.id)!;
  const draw = (n: number) => {
    for (let j = 0; j < n; j++) {
      cast.advance(((j + 1) * 1000) / 30, 1 / 30, null);
      cast.draw(((j + 1) * 1000) / 30, 1 / 30);
    }
    stage.scene.updateMatrixWorld(true);
  };
  return {
    actor,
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
  const { actor, land, draw, dispose } = shore(kind);
  try {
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
