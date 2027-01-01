import { expect, test } from 'vitest';
import { Box3, Group, InstancedMesh, Matrix4, Mesh, Vector3 } from 'three';
import type { CharacterView } from '@metaville/shared';
import { figure } from '../src/three/figure';
import { Pose } from '../src/three/pose';
import { Travel } from '../src/three/travel';
import type { Stage } from '../src/three/stage';
import type { Streets } from '../src/three/paths';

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
  const pose = new Pose(scene, rig, who.id);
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
  return { rig, pose, m, draw, tools, aim, who };
}
test('sowing puts a seed pouch in hand even with reduced motion, and switching tasks puts it away', () => {
  const { pose, m, draw, tools, who } = farm('down');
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
  pose.clear();
});
test('a paused first frame already shows a full seed pouch, and grain stays still', () => {
  const { draw, tools, pose } = farm('right');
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
  pose.clear();
  expect(freed).toBe(true);
  expect(tools()).toHaveLength(0);
});

for (const facing of ['down', 'right', 'left', 'up'] as const)
  test('grain leaves the hand and lands at the worked furrow facing ' + facing, () => {
    const { rig, pose, draw, tools, aim } = farm(facing);
    const hand = new Vector3(),
      point = new Vector3(),
      matrix = new Matrix4(),
      destination = new Vector3(aim.x, 0.079, aim.z);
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
        if (point.y < 0.073) throw new Error('Grain falls through soil');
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
    pose.clear();
  });
