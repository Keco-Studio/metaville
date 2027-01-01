import type { Arm } from './limbs';
import { upperArm, lowerArm, palmCentre } from './anatomy';
import { Sculpt, sin, cos, type Knot } from './sculpt';
import { iron } from './handtools';
import * as T from 'three';
import { gold, linen, pi, tau, timber, tint, between } from './art';

const forward = new T.Vector3(0, 0, 1),
  down = new T.Vector3(0, -1, 0);
const offset = new T.Vector3(),
  dir = new T.Vector3();
const joint = new T.Vector3(),
  normal = new T.Vector3(),
  lower = new T.Vector3();
const turn = new T.Quaternion();
/** A two-link arm. Project the elbow guide onto the plane normal to
 * the reach vector and intersect the upper and lower arm spheres there.
 * Only unreachable targets need any length compensation. */
export function reach(arm: Arm, x: number, y: number, z: number, draw = false) {
  offset.set(x, y, z).sub(arm.position);
  const length = Math.max(0.015, offset.length()),
    scale = Math.max(1, length / palmCentre);
  const a = upperArm * scale,
    b = lowerArm * scale;
  dir.copy(offset).normalize();
  const mid = (a * a - b * b + length * length) / (2 * length);
  normal.set(arm.handSide * (draw ? 0.97 : 0.426), draw ? 0.02 : -0.817, draw ? -0.21 : -0.327);
  normal.addScaledVector(dir, -normal.dot(dir));
  if (normal.lengthSq() < 0.0001) normal.set(arm.handSide, 0, 0).addScaledVector(dir, -arm.handSide * dir.x);
  joint
    .copy(dir)
    .multiplyScalar(mid)
    .addScaledVector(normal.normalize(), Math.sqrt(Math.max(0, a * a - mid * mid)));
  lower.copy(offset).sub(joint).normalize();
  arm.quaternion.setFromUnitVectors(down, joint.normalize());
  arm.elbow.quaternion.setFromUnitVectors(down, lower.applyQuaternion(turn.copy(arm.quaternion).invert()));
  arm.elbow.position.y = -a;
  arm.forearm.scale.y = arm.upper.scale.y = scale;
  arm.wrist.position.y = arm.palm.position.y = -b;
}
export function align(tool: T.Group, origin: T.Vector3, edge: T.Vector3) {
  tool.position.copy(origin);
  dir.copy(edge).sub(origin);
  tool.quaternion.setFromUnitVectors(forward, dir.normalize());
}

const shaft = new T.Vector3(),
  point = new T.Vector3();
/** In hand space the handle passes through Z. Each fingertip curls
 * around the far side of the wood and the thumb comes across the seam. */
function curled(arm: Arm) {
  const a = new Sculpt(),
    { skin, handSide: side } = arm;
  a.use('skin');
  a.oval(skin, side * 0.015, 0.052, 0, 0.079, 0.047, 0.092, 18, [0, 0, -0.244 * side]);
  for (let i = 0; i < 4; i++) {
    const z = 0.059 - 0.039 * i,
      w = 1 - 0.033 * Math.abs(i - 1);
    const path: Knot[] = [];
    for (let j = 0; j < 10; j++) {
      const t = 0.31 + j * 0.454 - 0.033 * i;
      const r = 0.06 + 0.003 * sin(t * 3);
      const size = j === 9 ? 0.008 : j === 8 ? 0.021 : 0.028;
      path.push([side * r * sin(t), r * cos(t), z - 0.004 * sin(t), size * w, 0.0216 * w]);
    }
    a.line(tint(skin, 1 - i * 0.019), path, 9, 1, [0, 0, 1]);
  }
  a.line(
    skin,
    [
      [-0.005 * side, 0.079, 0.011, 0.024],
      [-0.041 * side, 0.061, 0.056, 0.039],
      [-0.068 * side, 0.02, 0.066, 0.037],
      [-0.072 * side, -0.015, 0.04, 0.033],
      [-0.069 * side, -0.028, 0.018, 0.023],
      [-0.065 * side, -0.03, 0.008, 0.006],
    ],
    11,
    2,
    [0, 0, 1]
  );
  a.use('lip').oval(
    between(skin, '#fff7ca', 0.23),
    -0.099 * side,
    -0.012,
    0.034,
    0.005,
    0.015,
    0.019,
    10,
    [0.294, 0, 0]
  );
  const hand = a.mesh(arm.wrist);

  return hand;
}
export function relax(arm: Arm) {
  arm.elbow.rotation.set(-0.174, 0, 0);
  arm.elbow.position.y = -upperArm;
  arm.forearm.scale.y = arm.upper.scale.y = 1;
  arm.wrist.position.y = arm.palm.position.y = -lowerArm;
  arm.palm.visible = true;
  arm.wrist.visible = false;
}
function closeFingers(arm: Arm, direction: T.Vector3, width = 1) {
  arm.palm.visible = false;
  arm.wrist.visible = true;
  // Only tools with a narrow shaft need this extra mesh. A stretched
  // sleeve must not stretch the knuckles or widen the hole in the grip.
  const fist = arm.wrist.children[0] ?? curled(arm);
  fist.scale.set(0.756 * width, 0.786 * width, 0.714);

  shaft
    .copy(direction)
    .applyQuaternion(turn.copy(arm.quaternion).multiply(arm.elbow.quaternion).invert())
    .normalize();
  if (shaft.z < -0.96) shaft.negate();
  fist.quaternion.setFromUnitVectors(forward, shaft);
}
export function grasp(arm: Arm, obj: T.Group, along = 0, axis: 'x' | 'y' | 'z' = 'z', depth = 0) {
  shaft.set(0, 0, 0)[axis] = 1;
  shaft.applyQuaternion(obj.quaternion);
  point.set(0, 0, depth).applyQuaternion(obj.quaternion).add(obj.position).addScaledVector(shaft, along);
  reach(arm, point.x, point.y, point.z);
  closeFingers(arm, shaft, axis === 'y' ? 1 : 0.85);
}
/** Grasp a handle in a prop's own coordinates, including its scale. */
export function take(arm: Arm, obj: T.Group, x: number, y: number, z: number, axis: 'x' | 'y' | 'z' = 'z') {
  point.set(x, y, z).multiply(obj.scale).applyQuaternion(obj.quaternion).add(obj.position);
  reach(arm, point.x, point.y, point.z);
  shaft.set(0, 0, 0)[axis] = 1;
  closeFingers(arm, shaft.applyQuaternion(obj.quaternion), 0.773);
}
export function turnHandle(arm: Arm, at: T.Vector3, pitch: number) {
  reach(arm, at.x, at.y, at.z);
  closeFingers(arm, shaft.set(0, cos(pitch), -sin(pitch)));
}

/** Brass ferrules and a shallow flex between sections. The last guide
 * surrounds local (0, 0, 1), where the moving length of line starts. */
export function flyRod(a: Sculpt) {
  const curve = (t: number) => 0.085 * t * (1 - t);
  const radius = (t: number) => 0.032 - 0.023 * t;
  const cane: Knot[] = [0, 0.175, 0.44, 0.69, 0.842, 1].map((t) => [0, curve(t), t, radius(t)]);
  a.use('leather').line('#be6931', cane, 12, 4, [0, 1, 0]);
  for (let j = 0; j < 16; j++) {
    const z = -0.118 + 0.013 * j;
    a.beam(
      ['#ae6435', '#be7741', '#c88143', '#b86c39'][(j * 7) % 4],
      [0, 0, z],
      [0, 0, z + 0.0133],
      0.047 - 0.029 * z,
      0.046 - 0.029 * z,
      14
    );
  }
  const cord: Knot[] = [[0, -0.08, 0.128, 0.0035]];
  for (const t of [-0.124, 0.091, 0.283, 0.547, 0.78, 0.944, 1]) {
    const r = radius(t) * 1.21,
      y = curve(Math.max(t, 0));
    a.use('brass').beam('#264550', [0, y, t - 0.014], [0, y, t + 0.006], r, r, 14);
    a.beam(gold, [0, y, t + 0.002], [0, y, t + 0.009], r + 0.002, r + 0.002, 14);
    if (t <= 0.091) continue;
    const height = t < 1 ? y - r * 2.29 : 0,
      eye = t < 1 ? 0.014 : 0.012;
    a.beam(iron, [0, y, t - 0.029], [0, height, t], 0.004);
    a.grid(16, 6, (u, v) => {
      const s = eye + 0.0039 * cos(v * tau);
      return [s * sin(tau * u), height + s * cos(tau * u), t + 0.004 * sin(tau * v), gold];
    });
    cord.push([0, height, t, 0.003]);
  }
  a.use('linen').line(linen, cord, 5, 1, [1, 0, 0]);
  // The spool lies across X. Compensate for the stretch along the rod
  // on the cast with a narrower cross section along its shaft.
  const z = 0.108,
    y = -0.091;
  a.use('leather').oval('#f8d182', 0, y, z, 0.069, 0.071, 0.043, 18);
  for (const j of [-1, 1]) {
    const x = j * 0.059;
    a.use('brass').oval('#26454c', x, y, z, 0.018, 0.097, 0.055, 20);
    a.oval(gold, x + j * 0.009, y, z, 0.014, 0.087, 0.049, 20);
    a.oval('#34555b', x + j * 0.017, y, z, 0.011, 0.069, 0.041, 20);
    a.oval(gold, x + j * 0.027, y, z, 0.013, 0.026, 0.016, 12);
    for (let i = 0; i < 8; i++) {
      const t = (i * tau) / 8;
      a.oval('#172f38', x + j * 0.024, y + 0.049 * sin(t), z + 0.028 * cos(t), 0.009, 0.011, 0.007, 8);
    }
  }
  a.beam(gold, [0.091, y, z], [0.098, y - 0.068, z], 0.012, 0.01, 8);
  a.use('leather').oval(timber, 0.126, y - 0.068, z, 0.047, 0.019, 0.011, 14);
}

export function float(a: Sculpt, y = 0) {
  const colors = ['#d3311a', '#fff0cd', '#da351e', '#f79831'];
  a.use('lacquer').form(
    colors[0],
    [
      [-0.087, 0],
      [-0.065, 0.027],
      [-0.032, 0.052],
      [0, 0.061],
      [0.02, 0.057],
      [0.023, 0.057],
      [0.047, 0.042],
      [0.05, 0.039],
      [0.068, 0.012],
      [0.107, 0.008],
      [0.113, 0],
    ],
    20,
    (p, _t, _v, j) => {
      p[1] += y;
      p[3] = colors[j < 5 ? 0 : j < 7 ? 1 : j < 9 ? 2 : 3];
    }
  );
  a.use('brass').piping(gold, y + 0.014, 0.059, 0.059, 0.0036, 0, 0, 16);
  a.use('lacquer').oval(linen, -0.019, y + 0.014, 0.055, 0.005, 0.019, 0.002, 10, [0.17, -0.38, -0.145]);
}

const ripples = new T.MeshBasicMaterial({
  color: 0xc6fffa,
  transparent: true,
  opacity: 0.61,
  depthWrite: false,
  side: T.DoubleSide,
});
export function ripple(parent: T.Group) {
  const ring = new T.Mesh(new T.RingGeometry(0.951, 1, 31, 1, 0.35, 5.721), ripples);
  ring.rotation.x = -pi * 0.5;
  parent.add(ring);
  return ring;
}
