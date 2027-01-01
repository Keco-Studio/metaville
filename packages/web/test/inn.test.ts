import { expect, test } from 'vitest';
import { Group, Mesh, Raycaster, Vector3 } from 'three';
import { glow } from '../src/three/art';
import { Plan, SLAB } from '../src/three/plan';
import { Room } from '../src/three/room';
import type { Stage } from '../src/three/stage';

function inn(w: number, h: number) {
  const size = { w, h };
  const p = new Plan(
    { inn: { name: 'Inn', ...size } },
    {
      id: 'b',
      kind: 'inn',
      pos: { x: 7, y: 7 },
      ownerId: null,
      condition: 100,
      comfort: 5,
      size,
    }
  );
  const room = new Room(new Group(), p);
  room.root.visible = true;
  function visible(making: boolean, yaw = 0) {
    room.update({ lens: { yaw }, time: 0 } as Stage, false, false, making);
    room.root.updateMatrixWorld(true);
    const objects: Mesh[] = [];
    room.root.traverseVisible((o) => {
      if (o instanceof Mesh) objects.push(o);
    });
    return objects;
  }
  return { room, visitors: p.visitors, cook: p.work!, visible };
}

test('the inn loft and railing leave the cook and standing guests in view from the open side', () => {
  for (const [w, h, guests = 3] of [
    [3, 2, 2],
    [5, 2, 2],
    [4, 3],
    [5, 3],
    [5, 4],
    [7, 5],
  ]) {
    const { room, cook, visitors, visible } = inn(w, h);
    room.work('chef', cook, 'meal', 1);
    const people = [cook, ...visitors.slice(0, guests)];
    expect(people).toHaveLength(1 + guests);
    for (const yaw of [-0.27, 0, 0.27]) {
      const objects = visible(true, yaw);
      for (const pitch of [0.465, 0.824, 1.08]) {
        const view = new Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
        for (const { x, z } of people) {
          const head = new Vector3(x, SLAB + 1.67, z);
          const ray = new Raycaster(head, view, 0.02, 2.3);
          expect(ray.intersectObjects(objects, false).length, [w, h, yaw, pitch, x, z].join(' ')).toBe(0);
        }
      }
    }
  }
});

test('the fire pan heats the inn pot only during cooking and goes cold when the cook leaves', () => {
  const { room, cook, visible } = inn(5, 3);
  const aim = cook.aim!;
  const beneath = (making: boolean) => {
    const down = new Vector3(0, -1, 0);
    const probe = new Vector3(aim.x, SLAB + aim.y + 0.01, aim.z + 0.22);
    const hits = new Raycaster(probe, down, 0, 0.16).intersectObjects(visible(making), false);
    return hits.some((h) => h.object.material === glow);
  };
  // The assignment alone must not light the pan before the cook arrives.
  expect(beneath(true)).toBe(false);
  for (const item of ['meal', 'stew']) {
    room.work('cook', cook, item, 1);
    expect(beneath(true)).toBe(true);
    expect(beneath(false)).toBe(false);
    room.clear('cook');
    expect(beneath(true)).toBe(false);
  }
  room.work('cook', cook, 'bread', 1);
  expect(beneath(true)).toBe(false);
});
