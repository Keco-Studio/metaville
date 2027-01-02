import { placeTool } from './toolPose';
import { Sculpt } from './sculpt';
import { eyeLine, hipWidth, lips, hip, lowerArm, palmCentre, shoulder, upperArm } from './anatomy';
import { step, seated, settle, stand } from './limbs';
import { blink, eyelids } from './visage';
import * as T from 'three';
import type { CharacterView } from '@metaville/shared';
import { eaten, sitsDown } from './activity';
import { Art, group, mat, pi, tau, release } from './art';
import type { Stage } from './stage';
import type { Figure } from './figure';
import { toolModel, workSurface } from './implements';
import { clamp, dist, facing, hash, mix, smooth, turn, type Position } from './space';
import { Travel } from './travel';
import { Pastime } from './pastimes';
import type { Task } from './tasks';

import { palms, type Gesture } from './handover';
import { ripple, reach, align, float, relax, grasp, take, turnHandle } from './grip';
import { Sower, isSowing } from './sowing';
import { Groping } from './groping';
import type { Furrows } from './furrows';
import type { Ground } from './ground';
const axis = new T.Vector3(1, 0, 0),
  up = new T.Vector3(0, 1, 0),
  hand = new T.Vector3(),
  end = new T.Vector3(),
  palm = new T.Vector3();
const upperTurn = new T.Quaternion(),
  lowerTurn = new T.Quaternion();
/** Seconds to sit down on the ground, and to get up from it. */
const DOWN = 1.5,
  UP = 1.2;
/** Whoever is left behind by more than a few steps, as when time runs fast, gets up more briskly, but not faster than this many times. */
const BRISK = 2.8;
/** Rig-space points under the feet: the hip spread at rest, and the stride when walking. */
const SIDES = [-hipWidth, hipWidth],
  STANCE = [0],
  GAIT = [-0.39, -0.195, 0, 0.195, 0.39];
export function drawBow(rig: Figure, obj: T.Group, shaft: T.Group, z: number, height: number) {
  const {
    head,
    body,
    arms: [left, right],
  } = rig;
  // Stand side-on, drawing to the hand beside the cheek. Aim from
  // the nock, not the centre of the body. The upper limb leans
  // away from the hat and the string stays clear of the brim.
  const turn = 1.353;
  const nock = shaft.position;
  hand.set(0.197, lips - 0.031, 0.033);
  const bearing = Math.atan2(-hand.x, z - hand.z);
  const pitch = Math.atan2(hand.y - height, Math.hypot(hand.x, z - hand.z));
  body.rotation.y = turn;
  head.rotation.set(pitch * 0.53 - 0.027, -turn + 0.217, 0.049, 'YXZ');
  const cant = clamp(0.097 + pitch * 0.232, -0.017, 0.277);
  obj.rotation.set(pitch, bearing - turn, cant, 'YXZ');
  obj.position.copy(hand).applyAxisAngle(up, -turn).sub(end.copy(nock).applyQuaternion(obj.quaternion));
  grasp(left, obj, -0.091, 'y', 0.097);
  hand.copy(nock).applyQuaternion(obj.quaternion).add(obj.position);
  reach(right, hand.x, hand.y, hand.z, true);
  return cant;
}

/** How far somebody bends to pick something at this height and distance without stretching their arms. */
function stoop(height: number, z: number) {
  for (let lean = 0.189; lean < 0.95; lean += 0.02) {
    const pitch = lean * 0.754,
      up = hip - 0.388 * lean - 0.025 + (shoulder - hip) * Math.cos(pitch),
      out = 0.274 * lean + (shoulder - hip) * Math.sin(pitch);
    if (Math.hypot(0.2, up - height, z - out) < palmCentre * 0.93) return lean;
  }
  return 0.95;
}

/** Over the side of a crate to what is in it at this height and distance: from the hips, which go back, so that the knees
 * stay on this side of the boards and the weight over the boots. */
function bow(height: number, z: number) {
  for (let k = 0; ; k += 0.04) {
    const pitch = 0.5 + 0.9 * k,
      y = hip - 0.04 - 0.17 * k,
      back = -0.05 - 0.03 * k;
    const far = Math.hypot(
      0.2,
      y + (shoulder - hip) * Math.cos(pitch) - height,
      z - back - (shoulder - hip) * Math.sin(pitch)
    );
    if (k >= 1 || far < palmCentre * 0.93) return { pitch, y, back };
  }
}

export class Pose {
  private key = '';
  private model?: ReturnType<typeof toolModel>;
  private surface?: T.Group;
  private sparks?: T.Group;
  private drops?: T.Group;
  private soil?: T.Group;
  private line?: T.Line;
  private float?: T.Group;
  private wake?: ReturnType<typeof ripple>;
  private sower?: Sower;
  /** How far and how high they pick just now. */
  private pluck?: { z: number; height: number };
  private groping?: Groping;
  private resting = false;
  /** How far the head of somebody who sits is turned to whom they look at. */
  private gaze = 0;
  /** How far down they are, from 0 on their feet to 1 on the ground, and where their feet were before. */
  private low = 0;
  private feet = [0, 0];
  private game?: Pastime;
  private nextShot = 0;
  private cant = -0.178;
  private chipsOn = false;
  /** Somebody has something for them, so they get up. */
  up = false;
  /** Where the thing is that they hold out to somebody. */
  held?: T.Vector3;
  /** Root transform for the footing callback. Written once per draw, so nothing is allocated per frame. */
  private pin = { x: 0, z: 0, c: 1, s: 0, scale: 1, base: 0, off: true };
  /** Absolute height of the soil, or else of the ground or a deck, under a rig-space point. */
  private underfoot(x: number, z: number, only?: 'soil' | 'even') {
    const { x: ox, z: oz, c, s, scale } = this.pin,
      u = ox + scale * (x * c + z * s),
      v = oz + scale * (z * c - x * s);
    return this.furrows?.groundAt(u, v) || (only === 'soil' ? 0 : (this.ground?.at(u, v, only === 'even') ?? 0));
  }
  /** How far a bank, a deck or paving lifts or lowers them, in rig units. */
  private rise = 0;
  /** They are among the stones along the water. */
  private rough = false;
  /** Where the root was, to ease it over the edge of a deck. */
  private last?: Position;
  /** Its height in rig units above the root, for step(). Exactly zero on level ground and indoors. */
  private readonly floor = (x: number, z: number) =>
    this.pin.off ? 0 : (this.underfoot(x, z) - this.pin.base) / this.pin.scale;
  /** The same as it is drawn, for the steps of who walks over an edge. */
  private readonly bare = (x: number, z: number) => {
    const { x: ox, z: oz, c, s, scale, base } = this.pin;
    return (this.ground!.at(ox + scale * (x * c + z * s), oz + scale * (z * c - x * s), false, true) - base) / scale;
  };
  /** The same with the beds, for who sits down there. */
  private readonly lies = (x: number, z: number) =>
    this.pin.off || !this.ground || this.underfoot(x, z, 'soil') ? this.floor(x, z) : this.bare(x, z);
  readonly seed: number;
  constructor(
    private parent: T.Group,
    public rig: Figure,
    id: string,
    private readonly furrows?: Furrows,
    private readonly ground?: Ground
  ) {
    this.seed = (hash(id) % 8376) * 0.16;
  }
  change(rig: Figure) {
    this.drop();
    this.rig = rig;
  }
  get chips() {
    return this.chipsOn;
  }
  get seated() {
    return this.resting;
  }
  get working() {
    return !!this.surface;
  }
  release(now: number) {
    this.nextShot = now + 650;
    const point = new T.Vector3();
    const bow = this.model?.shaft;
    if (bow) {
      bow.visible = false;
      this.model!.cord!.scale.x = this.model!.cord!.scale.z = 0.028;
      return bow.getWorldPosition(point);
    }
    return this.rig.root.localToWorld(point.set(0.197, lips - 0.031, 0.033));
  }
  clear() {
    this.groping?.dispose();
    this.groping = undefined;
    this.drop();
  }
  private drop() {
    this.pluck = undefined;
    this.sower?.dispose();
    this.sower = undefined;
    if (this.model) release(this.model.g);
    if (this.surface) release(this.surface);
    if (this.sparks) release(this.sparks);
    if (this.float) release(this.float);
    if (this.drops) release(this.drops);
    if (this.soil) release(this.soil);
    this.drops = this.soil = undefined;
    if (this.line) {
      this.line.removeFromParent();
      this.line.geometry.dispose();
      (this.line.material as T.Material).dispose();
    }
    this.model = this.surface = this.sparks = this.float = this.line = undefined;
    this.game?.clear();
    this.game = undefined;
    this.key = '';
    this.chipsOn = false;
  }
  private equipment(v: CharacterView, task: Task, active: boolean) {
    const snack = task.eat ?? eaten(v.doing);
    const tool = active
      ? v.plays
        ? 'flute'
        : snack
          ? 'food'
          : (task.tool ?? (v.posy ? 'posy' : undefined))
      : v.posy
        ? 'posy'
        : undefined;
    // Seed is only carried while a plot is actively being sown by hand.
    const sowing = active && !!task.plot && tool === 'hands' && isSowing(v.doing);
    const key = [
      tool,
      snack,
      active && task.object,
      active && task.fire,
      v.making?.part,
      active && task.felling,
      sowing && 'sowing',
    ].join('-');
    if (this.key === key) return tool;
    this.drop();
    this.key = key;
    if (tool) this.model = toolModel(this.rig.body, tool, snack ?? '');
    if (sowing && this.model) this.sower = new Sower(this.model.g);
    if (active && task.object && task.aim) this.surface = workSurface(this.parent, task, v.making?.part ?? 0);
    if (active && task.aim && ['axe', 'pick', 'hammer', 'saw'].includes(tool ?? '')) {
      const g = (this.sparks = group(this.parent)),
        a = new Art();
      for (let i = 0; i < 6; i++) {
        a.lump(
          tool === 'pick' || v.making?.item === 'tool'
            ? i % 2
              ? '#ffc936'
              : '#ff8b34'
            : i % 2
              ? '#e09c50'
              : '#ffe5a6',
          0,
          0,
          0,
          0.071,
          0.037,
          0.146,
          0,
          0
        );
        a.mesh(g, mat, false);
      }
    }
    if (active && tool === 'can') {
      const a = new Art(),
        g = (this.drops = group(this.parent));
      for (let i = 0; i < 11; i++) {
        a.orb(i % 3 ? '#6ec9f1' : '#b1ecf8', 0, 0, 0, 0.048, 0.081, 0.05);
        a.mesh(g, mat, false);
      }
    }
    if (active && tool === 'spade') {
      const a = new Art(),
        g = (this.soil = group(this.parent));
      a.lump('#78431f', 0, 0.04, 0, 0.86, 0.118, 0.69, 0.286, 1);
      for (let i = 0; i < 7; i++)
        a.lump(
          i % 2 ? '#904721' : '#aa662e',
          Math.sin(i * 2) * 0.326,
          0.082,
          Math.cos(i * 2) * 0.357,
          0.235,
          0.185,
          0.17,
          i,
          0
        );
      a.mesh(g);
    }
    if (tool === 'rod') {
      const a = new Sculpt(),
        g = (this.float = group(this.parent));
      this.wake = ripple(g);
      float(a, 0.026);
      a.mesh(g);
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(9), 3));
      this.line = new T.Line(geo, new T.LineBasicMaterial({ color: '#faedc8' }));
      this.line.frustumCulled = false;
      this.parent.add(this.line);
    }
    return tool;
  }
  /** Hold something out with a slight bow, or reach for it. */
  private offer(gesture: Gesture) {
    const { root, body, arms, legs, head } = this.rig;
    const { x, z, y: level } = palms(gesture);
    // A counter and what lies on it do not follow the ground under their feet.
    const y = level - this.rise;
    body.rotation.x = gesture.lean * gesture.out;
    body.position.z = -hip * Math.sin(body.rotation.x);
    body.position.y = hip * (1 - Math.cos(body.rotation.x));
    step(legs, null, body, 4.06, 0, this.pin.off ? undefined : this.floor, undefined, this.rough);
    head.rotation.set(0.06, 0, 0);
    for (const [i, side] of [-1, 1].entries()) {
      if (!gesture.both && i === 0) continue;
      // The thing lies on the palms, a little further out than they are.
      hand
        .set(side * x, y, z - 0.05 * gesture.raise)
        .sub(body.position)
        .applyAxisAngle(axis, -body.rotation.x);
      reach(arms[i], hand.x, hand.y, hand.z);
    }
    root.updateWorldMatrix(true, false);
    this.held = root.localToWorld(new T.Vector3(gesture.both ? 0 : x, y + 0.03, z));
  }
  /** Down to the water and up again. Returns whether they are at it, or still getting up. */
  private wade(v: CharacterView, m: Travel, stage: Stage, dt: number, other: boolean) {
    const { task } = m.destination!,
      aim = task.wades && m.settled && !other ? task.aim : undefined,
      was = this.stood;
    this.stood = { ...m.pos };
    if (!aim && !this.groping) return false;
    this.groping ??= new Groping(this.parent, ((this.seed / 0.16) * 0.618) % 1);
    // Those who are there from the start, or are suddenly elsewhere, do not get down first.
    const at_once = stage.still || !!m.visit || !was || dist(was, m.pos) > 2.5;
    if (this.groping.move(aim, !v.works, dt, stage.still, at_once)) {
      this.groping.dispose();
      this.groping = undefined;
      return false;
    }
    return true;
  }
  private stood?: Position;
  private sat?: Position;
  private grope(time: number, still: boolean) {
    const { arms, root } = this.rig,
      { x: ox, z: oz, c, s, scale, base } = this.pin;
    this.groping!.work(
      this.rig,
      ({ x, y, z }) => ({
        x: ((x - ox) * c - (z - oz) * s) / scale,
        y: (y - base) / scale,
        z: ((x - ox) * s + (z - oz) * c) / scale,
      }),
      this.floor,
      time,
      still
    );
    root.updateWorldMatrix(true, true);
    this.held = arms[1].palm.getWorldPosition(new T.Vector3());
  }
  /** On their knees or on the ground, or not quite on their feet yet: they cannot walk off. */
  get down() {
    return this.low > 0 || !!this.groping?.down;
  }
  /** Sit down on the ground, or get up, with the hands beside them for support. */
  private lower() {
    const { body, head, legs, arms } = this.rig,
      low = this.low,
      { y, z, lean } = settle(legs, low, this.lies, this.feet, hip);
    body.position.set(0, y, z);
    body.rotation.x = lean;
    head.rotation.x -= 0.3 * lean;
    for (const arm of arms) {
      // Where the palm hangs, and where it would be on level ground.
      palm.set(0, -lowerArm, 0).applyQuaternion(arm.elbow.quaternion);
      palm.y -= upperArm;
      palm.applyQuaternion(arm.quaternion).add(arm.position);
      const level = palm.y + 0.152 - hip;
      hand.copy(palm).applyAxisAngle(axis, lean).add(body.position);
      const plants = smooth(0.45, 0.75, low),
        ground = this.lies(palm.x, palm.z * plants + hand.z * (1 - plants)) + level;
      end.set(palm.x, ground, palm.z);
      end.lerpVectors(hand, end, plants);
      end.y = Math.max(end.y, ground);
      const gap = end.distanceTo(hand),
        part = Math.min(1, gap / 0.03);
      if (!part) continue;
      upperTurn.copy(arm.quaternion);
      lowerTurn.copy(arm.elbow.quaternion);
      end.sub(body.position).applyAxisAngle(axis, -lean).sub(arm.position);
      end.clampLength(0, 0.99 * (upperArm + lowerArm)).add(arm.position);
      reach(arm, end.x, end.y, end.z);
      arm.quaternion.slerp(upperTurn, 1 - part);
      arm.elbow.quaternion.slerp(lowerTurn, 1 - part);
    }
  }
  draw(v: CharacterView, m: Travel, stage: Stage, now: number, dt: number, aim?: Position, gesture?: Gesture) {
    const { root: g, body, arms, legs, eyes, head, hat, shadow } = this.rig;
    const { pos, settled } = m,
      t = stage.still ? 0.185 : this.seed + stage.time;
    const dst = m.destination!;
    const task = dst.task;
    const indoor = m.visit;
    const seat = settled && dst.visit?.goal;
    const sleep = settled && v.status !== 'awake';
    const passes = gesture && settled && !sleep && !indoor ? gesture : undefined;
    this.held = undefined;
    // On the last shot the simulation can issue its next activity before
    // the arrow is halfway there. Finish the release before putting away the bow.
    if (this.model?.shaft && !passes && now < this.nextShot - 35 && settled && !sleep && !indoor && !stage.still) {
      const t = clamp(1 - (this.nextShot - now) / 615, 0, 1);
      this.model.cord!.scale.x = this.model.cord!.scale.z = 0.03 + Math.max(0, (t - 0.72) * 3.3);
      this.model.g.rotation.z = this.cant + 0.035 * t;
      grasp(arms[0], this.model.g, -0.091, 'y', 0.097);
      hand.copy(this.model.shaft.position).applyQuaternion(this.model.g.quaternion).add(this.model.g.position);
      reach(arms[1], hand.x + 0.032 * t, hand.y + 0.075 * t, hand.z + 0.082 * t, true);
      return;
    }
    this.resting =
      settled &&
      !seat &&
      !passes &&
      !this.up &&
      !this.groping &&
      !task.buys &&
      !task.stands &&
      !v.making &&
      !v.serves &&
      !v.works &&
      !v.felling &&
      sitsDown(v, m.idle * 1000, stage.weather, this.resting, stage.season);
    const chair = !!(seat && seat.pose === 'chair'),
      sits = chair || this.resting;
    if (!this.low) this.feet = legs.map(({ pace }) => (pace.n === Infinity ? pace.here! : 0));
    // Who is suddenly elsewhere, indoors or asleep has not got up first, nor does anybody without motion.
    const there = this.sat;
    this.sat = { ...pos };
    this.low =
      stage.still || !!indoor || sleep || (there && dist(there, pos) > 2.5)
        ? Number(this.resting)
        : clamp(
            this.low +
              (this.resting ? dt / DOWN : (-dt / UP) * (settled ? 1 : clamp(dist(pos, task.spot) / 4 - 0.6, 1, BRISK))),
            0,
            1
          );
    // Nothing else is begun before they are on their feet.
    const rises = this.low > 0 && !this.resting;
    // Nobody eats at the counter what is only being handed to them.
    const tool =
      passes || task.buys
        ? this.equipment({ ...v, posy: undefined }, task, false)
        : this.equipment(v, task, settled && !sleep && !rises && !(this.up && task.wades));
    if (this.surface && task.aim) {
      this.surface.position.set(task.aim.x, task.aim.y, task.aim.z);
      this.surface.rotation.y = task.yaw;
    }
    g.visible = !indoor || indoor.open;
    g.position.set(pos.x, pos.y, pos.z);
    g.scale.setScalar(m.scale);
    // Whoever gets up draws in their legs before they turn.
    const swings = rises && this.low > 0.35 && !passes;
    // On the ground only their head turns to somebody, or their legs would sweep over whoever sits beside them.
    const grounded = this.low > 0 && !chair && !passes;
    const look = aim && grounded && settled ? clamp(turn(g.rotation.y, facing(pos, aim)), -1.1, 1.1) * this.low : 0;
    this.gaze = stage.still ? look : mix(this.gaze, look, 1 - Math.exp(-dt * 6));
    const goal = swings
      ? g.rotation.y
      : passes
        ? facing(pos, passes.toward)
        : aim && settled && !grounded
          ? facing(pos, aim)
          : m.yaw;
    g.rotation.y +=
      turn(g.rotation.y, goal) *
      (stage.still ||
      sleep ||
      chair ||
      (sits && this.low === 1) ||
      (!rises && !sits && (tool === 'bow' || m.idle < dt * 1.1))
        ? 1
        : 1 - Math.exp(-dt * 15));
    const fishes = this.wade(v, m, stage, dt, sleep || !!passes || rises || this.up);
    const walking = !settled && !stage.still && !fishes && !rises;
    // Stand on the highest soil under the feet, so no boot sinks into a furrow. A walker also
    // samples the stride, so the root never drops below a planted foot. Off the beds this is pos.y.
    const pin = this.pin;
    pin.x = pos.x;
    pin.z = pos.z;
    pin.c = Math.cos(g.rotation.y);
    pin.s = Math.sin(g.rotation.y);
    pin.scale = m.scale;
    pin.off = !!indoor || (!this.furrows && !this.ground);
    let base = pos.y,
      firm = false;
    this.rise = 0;
    this.rough = !pin.off && !!this.ground?.stony(pos.x, pos.z);
    for (const { pace } of legs) pace.over *= stage.still ? 0 : Math.exp(-dt * 12);
    if (!pin.off) {
      for (const x of SIDES)
        for (const z of walking ? GAIT : STANCE) base = Math.max(base, this.underfoot(x, z, 'soil'));
      if (base === 0) {
        // Whoever works, sells, buys or fishes keeps the stance that goes with it.
        const idle = settled && !fishes && !rises && !sleep && !sits && !seat && !passes && !tool && !this.surface;
        const stands = idle && !task.aim && !task.counter && !task.buys && !v.works && !v.bowls && !v.skips;
        // And so does whoever stands beside a bed, where the soil counts too.
        const soil =
          stands &&
          SIDES.some((x) => GAIT.some((z) => this.underfoot(x, z, 'soil') || this.underfoot(1.7 * x, z, 'soil')));
        firm = (walking || (stands && !soil)) && !!this.ground;
        // On a bank or a deck the lower foot carries them, and the other knee bends.
        const far = walking ? 0.39 : 0,
          kind = walking ? 'even' : undefined;
        base = Math.min(...SIDES.flatMap((x) => [this.underfoot(x, far, kind), this.underfoot(x, -far, kind)]));
        if (firm && stands) {
          pin.base = 0;
          base = stand(legs, this.bare, stage.still) * m.scale;
        }
        // Whoever serves has to clear the goods with both arms, so only their legs reach down.
        if (v.serves && settled) base = Math.max(base, pos.y);
        const was = this.last,
          moved = was && Math.hypot(pos.x - was.x, pos.z - was.z);
        if (was && moved! < 1 && !stage.still) {
          const most = 0.2 * moved! + (firm && stands ? 0.6 : 0.2) * dt;
          base = clamp(base, was.y - most, was.y + most);
        }
        this.rise = base / m.scale;
      }
    }
    this.last = pin.off ? undefined : { x: pos.x, y: base, z: pos.z };
    pin.base = base;
    g.position.y = base;
    const swing = walking ? Math.sin(m.stride) : 0;
    const breath = Math.cos(t * 2.43) * 0.017;
    const walk = -0.052 * swing * swing;
    body.rotation.set(0, 0, 0);
    body.position.set(0, walk, 0);
    head.rotation.set(
      (v.serves ? -0.227 : -0.091) + breath,
      tool ? 0 : Math.cos(t) * 0.097 * (1 - 0.6 * Math.min(1, Math.abs(this.gaze))) + this.gaze,
      0,
      'XYZ'
    );
    head.position.y = eyeLine + breath;
    const underCovers = sleep && !!(seat && (seat.pose === 'bed' || seat.pose === 'roll'));
    head.rest(underCovers ? 1 : 0);
    this.rig.tunic.visible = true;
    hat.visible = !sleep;
    blink(eyes, sleep ? 0.082 : dt > 0 && !stage.still ? eyelids(t) : 1);
    shadow.visible = !indoor && !sleep;
    step(
      legs,
      walking ? m.stride : null,
      body,
      4.06,
      0,
      pin.off ? undefined : this.floor,
      firm ? this.bare : undefined,
      this.rough
    );
    if (chair) seated(legs, true);
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      legs[i].visible = !underCovers;
      arms[i].visible = true;

      relax(arms[i]);
      arms[i].scale.setScalar(1);
      arms[i].rotation.set(side * swing * 0.376 - breath + (sleep ? 0.112 : 0.038), 0, side * (sleep ? 0.021 : 0.112));
    }
    this.chipsOn = false;
    if (fishes) return this.grope(t, stage.still);
    if (this.low > 0) this.lower();
    else if (passes) return this.offer(passes);
    const game =
      settled && !indoor && !sleep && !tool && !rises
        ? v.bowls
          ? 'bowls'
          : v.skips && !stage.still
            ? 'skips'
            : null
        : null;
    if (this.game && this.game.mode !== game) {
      this.game.clear();
      this.game = undefined;
    }
    if (game) {
      this.game ??= new Pastime(this.parent, game);
      this.game.play(v, this.rig, m.idle * 1000, stage.still);
      return;
    }
    if (sleep && seat && !underCovers) {
      if (sits) body.position.y = 0.114 - hip;
      head.rotation.set(0.438, 0.11, 0.17);
      body.rotation.x = 0.087;
      return;
    }
    if (sleep) {
      body.rotation.x = -pi / 2;
      const roll = seat && seat.pose === 'roll';
      const medical = indoor?.room?.p.kind === 'healer';
      body.position.set(
        0,
        underCovers ? (roll ? 0.267 : 0.295) : 0.153,
        underCovers ? eyeLine - (roll ? 0.706 : medical ? 0.833 : 0.692) : hip
      );
      head.rotation.set(0.084, 0.148, 0.033);
      return;
    }
    if (chair) body.position.y = 0.114 - hip;
    const grinder = indoor?.room?.quern;
    if (grinder && v.making && seat && seat.pose === 'work') {
      body.rotation.x = 0.194;
      body.position.z = 0.054;
      step(legs, null, body);
      for (const [i, knob] of grinder.knobs.entries()) {
        body.worldToLocal(knob.getWorldPosition(hand));
        turnHandle(arms[i], hand, body.rotation.x);
      }
      return;
    }
    if (!tool || !this.model) return;
    const { g: obj, shaft } = this.model;
    const wave = Math.sin(t * 6.75),
      beat = stage.still ? 0 : (1 + wave) * 0.5;
    const left = arms[0],
      right = arms[1];
    const target = aim ?? task.aim;
    let z = target ? dist(pos, target) / m.scale : 0.816;
    let height = target ? (target.y - pin.base) / m.scale : 1.083;
    const picks = tool === 'hands' && !!task.picks;
    if (picks) {
      // From one flower to the next their hands do not jump.
      const k = stage.still ? 1 : 1 - Math.exp(-5 * dt);
      const from = (this.pluck ??= { z, height });
      z = from.z = mix(from.z, z, k);
      height = from.height = mix(from.height, height, k);
    } else this.pluck = undefined;
    if (tool === 'bow') {
      this.cant = drawBow(this.rig, obj, shaft!, z, height);
      shaft!.visible = now >= this.nextShot;
      this.model.cord!.scale.x = this.model.cord!.scale.z = shaft!.visible ? 1 : 0.923;
      return;
    }
    if (tool === 'food' || tool === 'flute' || tool === 'posy') {
      const h = tool === 'flute' ? lips - 0.012 : tool === 'food' ? lips - 0.024 - 0.421 * beat : 0.962;
      obj.position.set(
        tool === 'posy' ? 0.283 : 0,
        h,
        tool === 'posy' ? 0.219 : tool === 'flute' ? 0.14 : 0.19 + 0.152 * beat
      );
      obj.rotation.z = tool === 'flute' ? -0.078 + breath : 0;
      if (tool === 'flute') {
        grasp(left, obj, -0.186, 'x');
        grasp(right, obj, 0.203, 'x');
        return;
      }
      if (tool === 'posy') {
        reach(right, 0.277, h + 0.021, 0.188);
      } else {
        const fruit = task.eat === 'apple' || eaten(v.doing) === 'apple';
        const width = fruit ? 0.073 : 0.137;
        reach(left, -width, h - 0.026, obj.position.z - 0.018);
        reach(right, width, h - 0.013, obj.position.z - 0.014);
      }
      return;
    }
    if (tool === 'rod' && target && this.line && this.float) {
      hand.set(0.087, 1.118, 0.345);
      end.set(0.019, 1.979 + breath, z);
      align(obj, hand, end);
      grasp(right, obj, -0.077);
      grasp(left, obj, 0.096);
      const high = obj.localToWorld(new T.Vector3(0, 0, 1));
      const { x, y, z: depth } = target;
      this.float.position.set(x, y + breath, depth);
      if (this.wake) {
        this.wake.position.y = 0.008 - breath;
        this.wake.scale.setScalar(0.231 + 0.093 * Math.sin(stage.time * 3.1));
      }
      const p = this.line.geometry.getAttribute('position');
      p.setXYZ(0, high.x, high.y, high.z);
      p.setXYZ(1, mix(high.x, x, 0.5), mix(high.y, y, 0.5) - 0.074, mix(high.z, depth, 0.5));
      p.setXYZ(2, x, y + breath + 0.134, depth);
      p.needsUpdate = true;
      return;
    }

    const smash = tool === 'axe' || tool === 'pick' || tool === 'hammer';
    const press = tool === 'spoon' || tool === 'saw' || tool === 'peel' || tool === 'hands';
    const lift = smash ? beat ** 1.49 : press || tool === 'can' ? 0 : beat * 0.68;
    const handSide = Math.sin(task.yaw) > 0.17 ? -1 : 1;
    const grip = handSide === 1 ? right : left,
      other = handSide === 1 ? left : right;
    const low = height < 0.473;
    const spoon = tool === 'spoon';
    // Sowing stands nearly upright: the plot is at ground level, which would otherwise read as a deep crouch.
    const sowing = !!this.sower;
    const lean =
      (picks
        ? stoop(height, z)
        : sowing
          ? 0.1
          : tool === 'can'
            ? 0.125
            : low
              ? 0.484
              : tool === 'hands'
                ? 0.189
                : spoon
                  ? z > 1
                    ? 0.162
                    : 0.011
                  : tool === 'sickle'
                    ? 0.337
                    : tool === 'saw'
                      ? 0.119
                      : 0.054) *
      (1 - lift);
    // Bend at the hips, flex the knees and keep the weight over a
    // staggered stance. Rotating around both ankles pitches the worker
    // bodily off the ground when planting or repairing a foundation.
    const lead = sowing ? 0.05 : low || tool === 'sickle' ? 0.221 : smash || tool === 'saw' ? 0.158 : 0.088;
    body.rotation.x = lean * 0.754;
    body.position.z = lean * 0.274 - hip * Math.sin(body.rotation.x);
    body.position.y = -0.388 * lean - 0.025 + hip * (1 - Math.cos(body.rotation.x));
    const over = picks && task.draws !== undefined ? bow(height, z) : undefined;
    if (over) {
      body.rotation.x = over.pitch;
      body.position.z = over.back - hip * Math.sin(over.pitch);
      body.position.y = over.y - hip * Math.cos(over.pitch);
    }
    if (!sits) step(legs, null, body, 4.06, -handSide * (over ? 0.07 : lead), this.floor, undefined, this.rough);
    head.rotation.x = over ? 0.1 - 0.35 * over.pitch : (spoon || tool === 'hammer' ? -0.089 : 0.113) - lean * 0.204;
    const twoHanded = tool === 'axe' || tool === 'pick' || tool === 'spade' || tool === 'hoe' || tool === 'peel';
    const smith = tool === 'hammer' && v.making?.item === 'tool';
    const h = clamp(height + 0.171, 0.967, smith ? 1.592 : 1.237);
    hand.set(twoHanded ? 0.038 : 0.191, twoHanded ? Math.max(h, 1.115) : h, twoHanded ? 0.323 : 0.458);
    let contactHeight = height;
    if (smith) contactHeight += v.indoors ? 0.092 : 0.111;
    else if (tool === 'saw') contactHeight += 0.279;
    else if (spoon) contactHeight += 0.334;
    else if (tool === 'peel') contactHeight += 0.042;
    end.set(0, contactHeight, z);
    if (spoon) {
      const angle = t * 4.62;
      end.x = Math.cos(angle) * 0.136;
      end.z += Math.sin(angle) * 0.119;
      hand.set(0.357 + Math.cos(angle) * 0.11, 1.754 + 0.13 * height, 0.446 + 0.054 * Math.sin(angle));
      reach(other, -handSide * 0.298, 1.009, 0.137);
    }
    if (tool === 'sickle') end.x = wave * 0.327;
    if (tool === 'peel') end.z += wave * 0.086;
    if (tool === 'can') {
      hand.set(0.14, 1.036, 0.404);
      end.set(0.02, height + 0.374 + 0.065 * wave, z - 0.055);
    }
    if (this.soil && target) this.soil.position.set(target.x, 0, target.z);
    hand.x *= handSide;
    end.x *= handSide;
    end.sub(body.position).applyAxisAngle(axis, -body.rotation.x);
    if (tool === 'can') {
      align(obj, hand, end);
    } else if (tool !== 'hands') placeTool(obj, tool, hand, end, grip.position, lift, wave, smith, twoHanded);
    if (twoHanded) {
      // Slide the forward hand towards the rear grip on the upswing.
      grasp(other, obj, -0.012);
      grasp(grip, obj, 0.151 - 0.028 * lift);
    } else if (tool === 'can') grasp(grip, obj, 0, 'y', -0.092 * obj.scale.z);
    else if (tool !== 'hands')
      grasp(grip, obj, 0, tool === 'saw' ? 'y' : 'z', tool === 'saw' ? -0.04 * obj.scale.z : 0);
    if (this.drops && target) {
      const spout = obj.localToWorld(new T.Vector3(0, 0.098, 0.915));
      this.drops.children.forEach((drop, i) => {
        const k = (t * 2.19 + i * 0.169) % 1;
        drop.position.set(
          mix(spout.x, target.x, k) + k * Math.sin(i * 5) * 0.138,
          mix(spout.y, target.y, k * k),
          mix(spout.z, target.z, k) + k * Math.cos(i * 3) * 0.131
        );
      });
    }
    if (tool === 'hands') {
      const hz = Math.min(0.543, end.z);
      if (this.sower) {
        // Sowing: seed lands on the soil under each kernel, read through the same footing callback.
        this.sower.work(this.rig, handSide, z, this.floor, t, stage.still);
      } else if (picks) {
        // One hand holds the stalk, the other takes what grows there, and comes back a little with it.
        const back = stage.still ? 0 : (1 - Math.cos(t * 3.4)) * 0.5;
        const to = (arm: typeof grip, x: number, y: number, far: number) => {
          hand
            .set(handSide * x, y, far)
            .sub(body.position)
            .applyAxisAngle(axis, -body.rotation.x);
          reach(arm, hand.x, hand.y, hand.z);
        };
        const draws = (task.draws ?? 0.13) * back;
        if (over) {
          // Both hands close to it: some of what lies there is thin.
          to(grip, 0.02 + 0.05 * back, height + 0.12 * back, z - 0.03 - draws);
          to(other, -0.04, height - 0.04, z + 0.01);
        } else {
          to(grip, 0.03 + 0.05 * back, height + 0.02 + 0.12 * back, z - 0.03 - draws);
          to(other, -0.075, height - 0.09, z - 0.04);
        }
      } else {
        reach(left, -0.158, 1.021 + wave * 0.093, hz);
        reach(right, 0.165, 1.021 - wave * 0.093, hz);
      }
    } else if (tool === 'can') {
      take(other, obj, 0, 0.262, 0.089);
    }
    if (this.sparks && target) {
      this.sparks.position.set(target.x, target.y + (contactHeight - height) * m.scale, target.z);
      this.chipsOn = this.sparks.visible = !stage.still && beat < 0.43;
      const f = ((t * 6.75 + pi / 2) % tau) / tau;
      for (let i = 0; i < this.sparks.children.length; i++) {
        const a = i * 2.399,
          k = f * 3.786;
        const chip = this.sparks.children[i];
        chip.position.set(k * 0.556 * Math.sin(a), 0.07 + Math.sin(k * pi) * 0.478, k * 0.52 * Math.cos(a));
        chip.rotation.set(k * 11, a, k * 5);
        chip.scale.setScalar(Math.min(1, Math.max(0, 1.34 - k)));
      }
    }
  }
}
