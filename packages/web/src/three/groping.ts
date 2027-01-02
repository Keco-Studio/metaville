import * as T from 'three';
import { hip, shoulder, lowerArm, upperArm } from './anatomy';
import { Art, group, mat, pi, release } from './art';
import type { Figure } from './figure';
import { reach, ripple } from './grip';
import { kneel, kneeling } from './limbs';
import { trout } from './provisions';
import { clamp, mix, smooth, type Position } from './space';

const axis = new T.Vector3(1, 0, 0),
  hand = new T.Vector3(),
  rest = new T.Vector3(),
  joint = new T.Vector3();
/** Seconds from one try to the next, and to get down on the knees and up again. */
const ROUND = 7.4,
  DOWN = 0.95,
  UP = 0.75;
/** When in a round the hands go in, and when the fish goes back. */
const IN = 0.27,
  OUT = 0.79;

/** Somebody without a rod kneels at the edge of the water, feels about in it, and
 * now and then has a fish between their hands for a moment. It slips away again:
 * what they really catch is for the town to say. */
export class Groping {
  private root: T.Group;
  private fish: T.Group;
  private rings: { mesh: T.Mesh; material: T.MeshBasicMaterial; age: number }[];
  /** How far down they are, from 0 on their feet to 1 on their knees. */
  private low = 0;
  /** Where they are in a round. It starts when they have got down, before the hands go in. */
  private round: number;
  private under = 0;
  private has = 0;
  private falls = 0;
  private aim?: Position;
  constructor(
    parent: T.Group,
    /** So that those who fish together do not move as one. */ private pace = 0
  ) {
    this.root = group(parent);
    this.fish = group(this.root);
    this.fish.visible = false;
    const a = new Art();
    trout(a, 0, 0, 0, 0.74);
    // Held upright, with its back on top.
    a.mesh(this.fish, mat).geometry.rotateX(-pi / 2);
    this.rings = [0, 1].map(() => {
      const mesh = ripple(this.root),
        material = (mesh.material as T.MeshBasicMaterial).clone();
      mesh.material = material;
      mesh.visible = false;
      return { mesh, material, age: 1 };
    });
    this.round = 0.22 * pace;
  }
  dispose() {
    for (const { material } of this.rings) material.dispose();
    release(this.root);
  }
  /** They go down while there is an `aim`, and else get up. Between two catches they
   * are `idle`, and stay where they are. Returns whether they are on their feet again. */
  move(aim: Position | undefined, idle: boolean, dt: number, still: boolean, at_once: boolean) {
    if (aim) this.aim = { ...aim };
    const was = this.low;
    this.low = at_once ? Number(!!aim) : clamp(this.low + (aim ? dt / DOWN : -dt / UP), 0, 1);
    if (!aim) this.round = 0.22 * this.pace;
    else if (was === 1 && !still && !(idle && this.round < IN)) {
      const before = this.round;
      this.round += dt / (ROUND * (0.88 + 0.24 * this.pace));
      if (before < IN && this.round >= IN) this.rings[0].age = 0;
      if (before < OUT && this.round >= OUT) this.rings[1].age = 0;
      this.round %= 1;
    }
    // With reduced motion they keep their hands in the water.
    const k = this.round,
      pulse = (from: number, to: number, ease: number) => smooth(from, from + ease, k) * (1 - smooth(to - ease, to, k)),
      towards = (now: number, to: number) => (at_once ? to : clamp(to, now - 6 * dt, now + 6 * dt));
    this.under = towards(this.under, still && aim ? 1 : aim ? pulse(IN, 0.62, 0.045) : 0);
    this.has = towards(this.has, still || !aim ? 0 : pulse(0.57, 0.84, 0.07));
    for (const r of this.rings) r.age = Math.min(1, r.age + dt / 1.48);
    // Whoever is called away lets go of it.
    if (this.fish.visible && !aim && !this.falls) this.falls = 0.001;
    if (this.falls) {
      this.falls += dt;
      this.fish.position.y -= 9.8 * this.falls * dt;
      if (at_once || this.fish.position.y < this.aim!.y - 0.12) {
        this.fish.visible = false;
        this.falls = 0;
        if (!at_once) this.rings[1].age = 0;
      }
    } else this.fish.visible = !!aim && k > 0.5 && k < 0.9;
    return !aim && this.low === 0 && !this.fish.visible;
  }
  /** Still too low to walk off. */
  get down() {
    return this.low > 0;
  }
  /** Bends the figure, which stands there already, by as much as it is down. `place` gives
   * a point in the measure of the figure. Returns where the hands are. */
  work(
    rig: Figure,
    place: (p: Position) => Position,
    floor: (x: number, z: number) => number,
    time: number,
    still: boolean
  ) {
    const { root, body, head, legs, arms } = rig,
      { under, has } = this,
      aim = this.aim!,
      { y: level, z } = place(aim),
      k = smooth(0, 1, this.low);
    if (k > 0) {
      const sway = still ? 0 : Math.sin(time * 1.9),
        seat = kneeling(legs, floor),
        trunk = shoulder - hip;
      // Bend over until both arms reach below the surface.
      let lean = 0.9;
      while (lean < 1.45) {
        const y = seat.y + trunk * Math.cos(lean) - level + 0.05,
          ahead = z - seat.z - trunk * Math.sin(lean);
        if (y * y + ahead * ahead < 0.67 ** 2) break;
        lean += 0.025;
      }
      // The body bends over last, and comes up first.
      lean = mix(body.rotation.x, lean - 0.2 * has, smooth(0.2, 1, this.low));
      const y = mix(body.position.y + hip, seat.y, k),
        back = mix(0, seat.z, k);
      const relaxed = arms.map((arm) => {
        joint.set(0, -lowerArm, 0).applyQuaternion(arm.elbow.quaternion);
        joint.y -= upperArm;
        return joint.applyQuaternion(arm.quaternion).add(arm.position).clone();
      });
      body.rotation.x = lean;
      body.position.set(0, y - hip * Math.cos(lean), back - hip * Math.sin(lean));
      kneel(legs, this.low, y, back, lean, seat.ground, floor);
      head.rotation.set(
        mix(head.rotation.x, -0.42 + 0.1 * under - 0.12 * has, k),
        mix(head.rotation.y, 0.16 * sway * (1 - under) * (1 - has), k),
        mix(head.rotation.z, 0, k),
        'XYZ'
      );
      const high = level + mix(mix(0.07, -0.055, under), 0.25, has),
        near = z - 0.07 * has;
      for (const [i, side] of [-1, 1].entries()) {
        // They feel about apart, and close round the fish from both sides.
        const apart = mix(mix(0.2, 0.15, under), 0.1, has);
        hand.set(
          side * apart + 0.03 * sway * (1 - has),
          high + 0.016 * side * sway * (1 - under),
          near + 0.05 * side * Math.cos(time * 1.3) * (1 - has) * (still ? 0 : 1)
        );
        hand.sub(body.position).applyAxisAngle(axis, -lean);
        // On the way the water is still out of reach.
        rest.copy(relaxed[i]).lerp(hand, k).sub(arms[i].position);
        rest.clampLength(0, mix(0.985 * (upperArm + lowerArm), 2, smooth(0.97, 1, this.low))).add(arms[i].position);
        reach(arms[i], rest.x, rest.y, rest.z);
      }
      root.updateWorldMatrix(true, false);
      if (!this.falls) {
        const wriggle = still ? 0 : Math.sin(time * 17) * has;
        hand.set(0.02 * wriggle, high + 0.01, near + 0.03);
        this.fish.position.copy(root.localToWorld(hand));
        this.fish.rotation.set(0.1 * wriggle, root.rotation.y + 0.16 * wriggle, 0.13 * wriggle, 'YXZ');
        this.fish.scale.setScalar(root.scale.x);
      }
    }
    // One ring where the hands go in, another where the fish goes back.
    for (const [i, { mesh, material, age }] of this.rings.entries()) {
      const t = still ? (i ? 1 : 0.35) : age;
      mesh.visible = t < 1;
      mesh.position.set(aim.x, aim.y + 0.014, aim.z);
      mesh.scale.setScalar(0.1 + 0.36 * t);
      material.opacity = 0.7 * (1 - t);
    }
  }
}
