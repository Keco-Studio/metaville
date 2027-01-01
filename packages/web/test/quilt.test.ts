import { expect, test } from 'vitest';
import { Group, Mesh, Raycaster, Vector3 } from 'three';
import type { CharacterView, Place } from '@metaville/shared';
import { figure } from '../src/three/figure';
import type { House } from '../src/three/places';
import { Plan, type Stop } from '../src/three/plan';
import { Pose } from '../src/three/pose';
import { Room } from '../src/three/room';
import { Travel } from '../src/three/travel';
import type { Stage } from '../src/three/stage';
import type { Streets } from '../src/three/paths';

function furnish(kind: string) {
  const size = kind === 'inn' ? { w: 7, h: 5 } : { w: 4, h: 3 };
  const b: Place = { id: 'b', kind, pos: { x: 7, y: 7 }, ownerId: null, condition: 100, comfort: 5, size };
  const plan = new Plan({ [kind]: { name: kind, ...size } }, b);
  const scene = new Group(),
    shell = new Group();
  shell.position.set(plan.shell.x, 0, plan.shell.z);
  shell.scale.setScalar(plan.scale);
  scene.add(shell);
  const room = new Room(shell, plan);
  room.root.visible = true;
  const home = { room, plan, open: true, mats: [] } as unknown as House;
  // Probe only the rounded top and folded edges above the mattress.
  function covers(target: Stop, x: number, z: number) {
    const top = plan.toWorld(target);
    const probe = new Vector3(x, 0.8, z).applyAxisAngle(new Vector3(0, 1, 0), target.face).multiplyScalar(plan.scale);
    probe.add(new Vector3(top.x, top.y, top.z));
    const ray = new Raycaster(probe, new Vector3(0, -1, 0), 0, 0.737 * plan.scale);
    const visible: Mesh[] = [];
    room.root.traverseVisible((o) => {
      if (o instanceof Mesh) visible.push(o);
    });
    return ray.intersectObjects(visible, false);
  }
  return { room, scene, plan, covers, home };
}

test('an occupied cot has one cover, including when guests swap or leave', () => {
  const { room, scene, plan, covers } = furnish('inn');
  const [a, b] = plan.beds;
  const layers = (bed: Stop) => {
    scene.updateMatrixWorld(true);
    return new Set(covers(bed, 0.02, 0.3).map((h) => h.object));
  };
  const original = layers(a);
  expect(original.size).toBe(1);
  room.lay('first', a, false);
  expect(layers(a).size).toBe(1);
  expect([...layers(a)][0]).not.toBe([...original][0]);
  room.lay('next', a, false);
  room.lay('first', b, false);
  expect(layers(a).size).toBe(1);
  expect(layers(b).size).toBe(1);
  room.clear('next');
  expect([...layers(a)][0]).toBe([...original][0]);
  room.clear('first');
  expect(layers(b).size).toBe(1);
});

for (const [kind, roll] of [
  ['inn', false],
  ['house', false],
  ['healer', false],
  ['inn', true],
] as const)
  test('work clothes remain under the ' + kind + (roll ? ' bedroll' : ' quilt'), () => {
    const { room, scene, plan, covers, home } = furnish(kind);
    const goal = (roll ? plan.rolls : plan.beds)[0]!;
    room.lay('baker', goal, roll);
    const v = {
      id: 'baker',
      name: 'Alba',
      job: 'baker',
      look: { hair: '#713529', shirt: '#eee3cb' },
      status: 'asleep',
      doing: 'sleeping',
    } as CharacterView;
    const rig = figure(scene, v);
    const travel = new Travel(plan.door);
    travel.send(
      { visit: { home, goal }, task: { spot: plan.toWorld(goal), yaw: goal.face, scale: plan.scale } },
      {} as Streets,
      0,
      true
    );
    new Pose(scene, rig, v.id).draw(v, travel, { still: true } as Stage, 0, 0.016);
    scene.updateMatrixWorld(true);
    // At the apron knot, compare the outer cloth of the actual resident with the occupied bedding.
    const vert = new Vector3();
    const points = rig.tunic.geometry.getAttribute('position');
    let clearance = Infinity;
    for (let i = 0; i < points.count; i++) {
      vert.fromBufferAttribute(points, i);
      rig.root.worldToLocal(rig.tunic.localToWorld(vert));
      if (Math.abs(vert.x) > 0.1 || vert.z < 0.05 || vert.z > 0.48 || vert.y < 0.475) continue;
      const hit = covers(goal, vert.x, vert.z)[0];
      expect(hit).toBeDefined();
      clearance = Math.min(clearance, 0.8 - hit.distance / plan.scale - vert.y);
    }
    expect(Number.isFinite(clearance)).toBe(true);
    expect(clearance).toBeGreaterThan(0);
  });
