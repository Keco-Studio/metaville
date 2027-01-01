import { Sculpt } from '../three/sculpt';
import * as T from 'three';
import { group } from '../three/art';
import type { Arm } from '../three/limbs';
import { align, float as bobber, flyRod, grasp, ripple } from '../three/grip';
import { smooth, bank } from '../../../shared/src/willow/landmarks';
import { trout } from '../three/props';

export function angling(root: T.Group, body: T.Group) {
  const a = new Sculpt(),
    pole = group(body),
    tackle = group(root),
    bob = group(tackle);
  flyRod(a);
  a.mesh(pole);
  pole.scale.z = 1.825;
  bobber(a);
  a.mesh(bob);
  // Tie the leader under the float and swing the catch about its lip.
  // A lateral bend grows towards the tail, leaving the knot fixed.
  const fish = group(bob, 0, -0.209, 0),
    size = 0.849;
  a.use('linen').line(
    '#fff1bf',
    [
      [0, 0.137, 0, 0.003],
      [0, -0.002, 0, 0.003],
    ],
    5,
    1
  );
  a.use('brass').line(
    '#875432',
    [
      [0, 0.013, 0, 0.006],
      [0.009, -0.002, 0, 0.008],
      [0, -0.014, 0, 0.006],
      [-0.011, -0.002, 0, 0.003],
    ],
    7,
    3
  );
  const leader = a.mesh(bob);
  leader.position.y = -0.209;
  trout(a, -0.281 * size, 0, 0.028 * Math.sin(4) * size, size);
  const catchMesh = a.mesh(fish),
    geometry = catchMesh.geometry;
  const flex = geometry.getAttribute('position').clone();
  for (let i = 0; i < flex.count; i++) {
    const x = flex.getX(i);
    flex.setY(i, flex.getY(i) + x * x * 0.384);
  }
  geometry.morphAttributes.position = [flex];
  catchMesh.updateMorphTargets();
  const rings = [ripple(tackle), ripple(tackle)];
  const line = new T.BufferGeometry();
  const points = new T.BufferAttribute(new Float32Array(9), 3);
  line.setAttribute('position', points);
  const cast = new T.Line(line, new T.LineBasicMaterial({ color: '#ffeabe' }));
  cast.frustumCulled = false;
  tackle.add(cast);
  const start = new T.Vector3(),
    end = new T.Vector3(),
    tip = new T.Vector3();
  function pose(arms: Arm[], time: number, left: number, still: boolean) {
    const beat = still ? 0 : Math.sin(2.1 * time),
      hook = still ? 0 : smooth(0.73, 0.112, left);
    const t = still ? 0 : time;
    start.set(0.081, 1.099 + hook * 0.118, 0.349);
    end.set(0.083, 2.128 + 0.033 * beat + 0.469 * hook, 1.856 - 0.638 * hook);
    align(pole, start, end);
    grasp(arms[1], pole, -0.077);
    grasp(arms[0], pole, 0.096);
    tip.set(0, 0, 1);
    pole.localToWorld(tip);
    // Keep the float in the channel even with a second angler on the pier.
    const z = root.position.z + 0.051 + 0.037 * beat;
    let x = Math.max(6.419, root.position.x + 1.872 + 0.043 * Math.sin(1.4 * t));
    while (bank(x, z) > -0.253 && x > 6.43) x -= 0.1;
    const waterY = 0.057 + 0.014 * beat;
    const float = root.worldToLocal(bob.position.set(x, waterY, z));
    const wetX = float.x,
      wetZ = float.z;
    // Reel back over the pier, leaving the wake at the last point of
    // contact with the stream. The lifted catch clears the tree canopy.
    float.z += (0.716 - float.z) * hook;
    float.x += (0.151 - float.x) * hook;
    float.y += 1.49 * hook;
    root.worldToLocal(tip);
    const p = bob.position;
    points.setXYZ(0, tip.x, tip.y, tip.z);
    points.setXYZ(1, (tip.x + p.x) * 0.5 + 0.019, (tip.y + p.y) * 0.5 - 0.048, (tip.z + p.z) * 0.5);
    points.setXYZ(2, p.x, p.y + 0.105, p.z);
    points.needsUpdate = true;
    leader.visible = fish.visible = hook > 0.15;
    fish.rotation.set(1.57 + 0.24 * beat, 0.188 * Math.sin(t * 9.4), 1.54 + 0.331 * Math.sin(t * 6.4), 'ZXY');
    catchMesh.morphTargetInfluences![0] = 0.214 + 0.688 * Math.sin(t * 16.3);
    for (let j = 0; j < rings.length; j++) {
      const ring = rings[j],
        phase = (t * 0.652 + j * 0.5 + 0.215) % 1;
      ring.position.set(wetX, 0.039 - root.position.y, wetZ);
      ring.scale.setScalar(0.1 + 0.39 * phase);
      ring.rotation.z = phase * 0.72 + j * 2;
      ring.visible = phase < 0.89 && hook < 0.93;
    }
  }
  return { pole, tackle, pose };
}
