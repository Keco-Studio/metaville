import { expect, test } from 'vitest';
import { Box3, Group, InstancedMesh, Matrix4, Mesh, Raycaster, Vector3 } from 'three';
import type { CharacterView, ResourceNode } from '@metaville/shared';
import { heel } from '../src/three/anatomy';
import { figure } from '../src/three/figure';
import { Pose } from '../src/three/pose';
import { Travel } from '../src/three/travel';
import type { Stage } from '../src/three/stage';
import type { Streets } from '../src/three/paths';
import { Resources } from '../src/three/nature';
import type { World } from '../src/three/space';

function soil(scene: Group) {
  const resources = new Resources({ scene } as unknown as Stage, { looks: { nodes: {} } } as World);
  const field: ResourceNode = {
    id: 'n3',
    kind: 'field',
    pos: { x: 30, y: 47 },
    amount: 0,
    ownerId: 'c2',
    tilled: 'dug',
  };
  resources.sync([field], []);
  return { resources, field };
}

function farm(facing: 'up' | 'left' | 'right' | 'down') {
  const scene = new Group();
  const p = { x: 30, y: 47 };
  const who = {
    id: 'c2',
    name: 'Tala',
    look: { hair: '#a34e2b', shirt: '#d09332' },
    job: 'farmer',
    status: 'awake',
    driver: 'routine',
    doing: 'sowing grain',
    works: p,
    facing,
  } as CharacterView;
  const rig = figure(scene, who);
  const body = new Set(rig.body.children);
  const { resources, field } = soil(scene);
  const pose = new Pose(scene, rig, who.id, resources.furrows);
  const yaw = { up: Math.PI, left: -Math.PI / 2, right: Math.PI / 2, down: 0 }[facing];
  const spot = { x: 54.9, y: 0, z: 84.714 };
  const aim = { x: spot.x + 0.786 * Math.sin(yaw), y: 0.093, z: spot.z + 0.786 * Math.cos(yaw) };
  const m = new Travel(spot);
  m.send({ task: { spot, yaw, aim, scale: 1, tool: 'hands', plot: true } }, {} as Streets, 0, true);
  const draw = (time: number, still = false, dt = 0.016) => {
    pose.draw(who, m, { time: time - pose.seed, still, weather: 'clear', season: 'summer' } as Stage, 0, dt);
    scene.updateMatrixWorld(true);
  };
  const tools = () => {
    const meshes: Mesh[] = [];
    for (const child of rig.body.children)
      if (!body.has(child))
        child.traverseVisible((o) => {
          if (o instanceof Mesh) meshes.push(o);
        });
    return meshes;
  };
  return { rig, pose, m, draw, tools, aim, who, resources, field };
}
test('sowing puts a seed pouch in hand even with reduced motion, and switching tasks puts it away', () => {
  const { pose, m, draw, tools, who, resources } = farm('down');
  draw(0, true);
  const held = tools();
  expect(held.length).toBeGreaterThan(0);
  expect(held.some((o) => o instanceof InstancedMesh)).toBe(false);
  const first = held[0]!.getWorldPosition(new Vector3());
  draw(42, true);
  expect(held[0]!.getWorldPosition(new Vector3()).distanceTo(first)).toBeLessThan(0.00001);
  who.doing = 'gathering herbs';
  m.destination!.task.plot = false;
  draw(43);
  expect(tools()).toHaveLength(0);
  resources.dispose();
  pose.clear();
});
test('a paused first frame already shows a full seed pouch, and grain stays still', () => {
  const { draw, tools, pose, resources } = farm('right');
  draw(0.54, false, 0);
  const pouch = tools().find((o) => !(o instanceof InstancedMesh));
  expect(pouch).toBeDefined();
  const size = new Box3().setFromObject(pouch!, true).getSize(new Vector3());
  expect(size.y).toBeGreaterThan(0.16);
  const spray = tools().find((o): o is InstancedMesh => o instanceof InstancedMesh)!;
  const sample = spray.instanceMatrix.array.slice();
  draw(0.54, false, 0);
  expect(spray.instanceMatrix.array).toEqual(sample);
  let freed = false;
  spray.addEventListener('dispose', () => {
    freed = true;
  });
  resources.dispose();
  pose.clear();
  expect(freed).toBe(true);
  expect(tools()).toHaveLength(0);
});

for (const facing of ['down', 'right', 'left', 'up'] as const)
  test('grain leaves the hand and lands at the worked furrow facing ' + facing, () => {
    const { rig, pose, draw, tools, aim, resources } = farm(facing);
    const hand = new Vector3(),
      point = new Vector3(),
      matrix = new Matrix4(),
      destination = new Vector3(aim.x, resources.furrows.groundAt(aim.x, aim.z), aim.z);
    let saw = false,
      release = Infinity,
      landing = Infinity,
      stretch = 0;
    draw(0);
    for (let i = 0; i < 160; i++) {
      draw(i / 120);
      for (const arm of rig.arms) stretch = Math.max(stretch, arm.upper.scale.y);
      const scatter = tools().find((o): o is InstancedMesh => o instanceof InstancedMesh);
      if (!scatter) continue;
      for (let j = 0; j < scatter.count; j++) {
        scatter.getMatrixAt(j, matrix);
        if (matrix.determinant() === 0) continue;
        point.setFromMatrixPosition(matrix).applyMatrix4(scatter.matrixWorld);
        if (point.y < resources.furrows.groundAt(point.x, point.z) - 0.002)
          throw new Error('Grain falls through soil');
        if (point.y < 0.23) landing = Math.min(landing, point.distanceTo(destination));
        if (!saw) {
          for (const arm of rig.arms) release = Math.min(release, point.distanceTo(arm.palm.getWorldPosition(hand)));
          saw = true;
        }
      }
    }
    expect(saw).toBe(true);
    expect(release).toBeLessThan(0.05);
    expect(landing).toBeLessThan(0.115);
    expect(stretch).toBeLessThan(1.01);
    resources.dispose();
    pose.clear();
  });

test('both a farmer and a bystander plant each foot on the rendered dirt, then leave it on grass', () => {
  const { rig, pose, who, m, draw, resources, field } = farm('down');
  const soil = resources.models.get(field.id)!.root;
  const feet = (onEarth: boolean) => {
    draw(0, true);
    for (const leg of rig.legs) {
      // Compare both surfaces at the same point, including when a tilted
      // boot has its lowest vertex on the downhill side of the furrow.
      for (const z of [0, 0.033]) {
        const { x, z: depth } = leg.ankle.localToWorld(new Vector3(0, -heel, z));
        const hit = new Raycaster(new Vector3(x, 0.25, depth), new Vector3(0, -1, 0), 0, 0.25).intersectObject(
          soil,
          true
        )[0];
        expect(Boolean(hit)).toBe(onEarth);
        const boot = new Raycaster(new Vector3(x, -0.12, depth), new Vector3(0, 1, 0), 0, 0.42).intersectObject(
          leg.ankle,
          true
        )[0];
        expect(boot).toBeDefined();
        expect(Math.abs(boot.point.y - (hit?.point.y ?? 0))).toBeLessThan(0.02);
      }
    }
  };
  feet(true);
  who.doing = 'watching';
  delete who.works;
  for (const z of [85.76, 83.35]) {
    m.send({ task: { spot: { x: 56.71, z, y: 0 }, yaw: -0.6, scale: 1 } }, {} as Streets, 0, true);
    feet(z === 85.76);
  }
  pose.clear();
  resources.dispose();
});

test('field heights follow changes in a town without leaking between towns', () => {
  const a = soil(new Group()),
    b = soil(new Group());
  const level = () => a.resources.furrows.groundAt(54.9, 85.5);
  expect(level()).toBeGreaterThan(0.03);
  b.resources.dispose();
  expect(level()).toBeGreaterThan(0.03);
  a.resources.sync([{ ...a.field, tilled: 'grass' }], []);
  expect(level()).toBe(0);
  a.resources.sync([{ ...a.field, tilled: undefined, amount: 5 }], []);
  expect(level()).toBeGreaterThan(0.03);
  a.resources.sync([{ ...a.field, pos: { x: 15, y: 15 } }], []);
  expect(level()).toBe(0);
  a.resources.sync([a.field], []);
  a.resources.sync([], []);
  expect(level()).toBe(0);
  a.resources.dispose();
});

test('wheat leaves a clearing around wild berries and fills it again when the bush goes', () => {
  const scene = new Group();
  const { resources, field } = soil(scene);
  const crop = { ...field, tilled: undefined, amount: 5 };
  const berry: ResourceNode = { id: 'n176', kind: 'berry_bush', pos: { x: 32, y: 48 }, ownerId: null, amount: 9 };
  const read = () => {
    const plot = resources.models.get(field.id)!.root;
    const wheat = plot.getObjectByName('wheat') as Mesh;
    const vertices = wheat.geometry.getAttribute('position');
    const shrub = resources.models.get(berry.id)?.root.position;
    let hits = 0;
    if (shrub)
      for (let i = 0; i < vertices.count; i++) {
        const d = Math.hypot(
          plot.position.x + vertices.getX(i) - shrub.x,
          plot.position.z + vertices.getZ(i) - shrub.z
        );
        if (d < 0.65) hits++;
      }
    return { count: vertices.count, hits };
  };
  resources.sync([crop], []);
  const full = read().count;
  // The field has 5 x 2 tiles, and an older wild town can also have a
  // berry bush in either corner of the far row.
  for (const x of [28, 32]) {
    const bush = { ...berry, pos: { x, y: 48 } };
    resources.sync([crop, bush], []);
    const { count, hits } = read();
    expect(hits).toBe(0);
    expect(count).toBeGreaterThan(0.8 * full);
    expect(count).toBeLessThan(full);
    expect(resources.models.get(berry.id)!.node.amount).toBe(9);
    expect(resources.models.get(field.id)!.node.amount).toBe(5);
    resources.sync([bush, crop], []);
    expect(read()).toEqual({ count, hits });
    resources.sync([crop], []);
    expect(read().count).toBe(full);
  }
  resources.dispose();
});

test('all the stages of a field share one bed that is released once at town close', () => {
  const { resources, field } = soil(new Group());
  const meshes = () => {
    const result: Mesh[] = [];
    resources.models.get(field.id)!.root.traverse((o) => {
      if (o instanceof Mesh && o.name !== 'wheat') result.push(o);
    });
    return result;
  };
  const bed = meshes()[0].geometry;
  let released = 0;
  bed.addEventListener('dispose', () => {
    released++;
  });
  const bush: ResourceNode = { id: 'berries', kind: 'berry_bush', pos: { x: 32, y: 48 }, ownerId: null, amount: 6 };
  for (const amount of [0, 2, 5]) {
    const crop = { ...field, tilled: undefined, amount };
    for (const nodes of [[crop], [crop, bush]]) {
      resources.sync(nodes, []);
      expect(meshes().some((o) => o.geometry === bed)).toBe(true);
    }
  }
  expect(released).toBe(0);
  resources.dispose();
  expect(released).toBe(1);
});
