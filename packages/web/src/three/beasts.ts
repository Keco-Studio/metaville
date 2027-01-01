import { characterMaterial } from './sculpt';
import { companion, smallStride } from './companions';
import { hunter } from './hunter';
import * as T from 'three';
import { own, type Creature, type Look } from '@metaville/shared';
import { leap, LEAP_MS } from '../pets';
import { Art, contact, group, pi, release } from './art';
import { clamp, dist, facing, hash, smooth, tile, turn, type Position, type World } from './space';
import type { Stage } from './stage';

function animal(parent: T.Group, c: Creature, look?: Look) {
  const root = group(parent),
    body = group(root),
    legs: T.Group[] = [],
    wings: T.Group[] = [];
  root.userData.animal = c.id;
  const cat = c.species === 'cragcat',
    pig = c.species === 'tusker',
    fin = c.species === 'reedfin' || look?.shape === 'winged',
    rock = c.species === 'pebblit';
  const large = cat || pig || look?.shape === 'long' || look?.shape === 'tall';
  const coat = look?.colour ?? (cat ? '#747792' : pig ? '#77432d' : rock ? '#817a78' : fin ? '#2d9398' : '#d89843');
  const trim = look?.accent ?? (cat ? '#312e44' : pig ? '#442929' : fin || rock ? '#eaa037' : '#69aa32');
  const h = large ? 0.816 : 0.538;
  const head = group(body, 0, h, large ? 0.693 : 0.32);
  const tail = large ? group(body, 0, pig ? 0.781 : 0.739, -0.651) : group(body, 0, 0.427, -0.374);
  const rest = group(head);
  rest.visible = false;
  const eyes = group(head);
  let stride: ReturnType<typeof hunter> | ReturnType<typeof smallStride>;
  if (large) {
    for (const side of [-1, 1])
      for (const end of [-1, 1])
        legs.push(group(body, side * (pig ? 0.185 : 0.151), 0.581, end > 0 ? 0.434 : -0.457));
    stride = hunter(body, head, tail, eyes, rest, legs, coat, trim, !pig);
    if (look?.shape === 'tall') body.scale.y = 1.38;
  } else {
    for (const side of [-1, 1]) for (const end of [-1, 1]) legs.push(group(body, side * 0.117, 0.404, end * 0.255));
    companion(body, head, tail, eyes, rest, wings, coat, trim, rock, fin);
    stride = smallStride(legs, coat, trim, rock, fin);
  }
  const shade = contact(root, 0, 0.034, 0, large ? 1.987 : 1.389, large ? 2.657 : 1.294, 0.694);
  if (c.ownerId) {
    const collar = new Art();
    const size = large ? 2.18 : 1;
    const fitting = group(body, 0, large ? 0.784 : 0.493, large ? 0.574 : 0.266);
    fitting.rotation.x = 0.787;
    fitting.scale.setScalar(size);
    collar.cyl('#74342b', 0, 0, 0, 0.145, 0.152, 0.043, 19);
    collar.cyl('#ae7743', 0, -0.037, 0.151, 0.027, 0.028, 0.012, 6, [pi / 2, 0, 0]);
    collar.box('#453932', 0, -0.016, 0.151, 0.013, 0.026, 0.013);
    collar.mesh(fitting);
  }
  // Height of each folded paw or hoof under the sleeping animal.
  const bed = large ? (pig ? 0.35 : 0.396) : rock ? 0.203 : fin ? 0.183 : 0.186;
  return { root, body, head, tail, legs, eyes, rest, wings, shade, h, stride, bed, large, fin, rock };
}

export class Beast {
  model: ReturnType<typeof animal>;
  from: T.Vector3;
  to: T.Vector3;
  step = 0;
  phase = 0;
  fades?: number;
  private fadeMat?: T.Material;
  struck?: { at: number; to: Position };
  constructor(
    parent: T.Group,
    public c: Creature,
    w: Pick<World, 'looks'>
  ) {
    this.model = animal(parent, c, own(w.looks.species, c.species));
    const { x, z } = tile(c.pos);
    this.model.root.position.set(x, 0, z);
    this.model.root.rotation.y = (hash(c.id) % 38) * 0.166;
    this.from = this.model.root.position.clone();
    this.to = this.from.clone();
    this.phase = hash(c.id) % 23;
    if (c.den) this.den(parent);
  }
  private den(parent: T.Group) {
    if (!this.c.den) return;
    const d = tile(this.c.den),
      hole = group(parent, d.x, 0, d.z);
    const a = new Art();
    for (let i = 0; i < 9; i++) {
      const t = pi * 0.5 + (i * pi) / 8;
      a.lump('#816751', Math.sin(t) * 0.98, 0.19, Math.cos(t) * 0.844, 0.678, 0.641, 0.571, t, 1);
      a.lump('#718443', Math.sin(t) * 0.98, 0.462, Math.cos(t) * 0.844, 0.369, 0.206, 0.465, t, 0);
    }
    a.ring('#795036', 0, 0.02, 0, 0.885, 0.069, 12);
    a.mesh(hole);
    this.home = hole;
  }
  private home?: T.Group;
  sync(c: Creature, ms: number) {
    if (c.pos.x !== this.c.pos.x || c.pos.y !== this.c.pos.y) {
      this.from.copy(this.model.root.position);
      const { x, z } = tile(c.pos);
      this.to.set(x, 0, z);
      this.step = ms;
    }
    const prev = this.c.den;
    this.c = c;
    if (this.home && (prev?.x !== c.den?.x || prev?.y !== c.den?.y)) {
      release(this.home);
      this.home = undefined;
    }
    if (c.den && !this.home) this.den(this.model.root.parent as T.Group);
  }
  aim(): Position {
    const p = this.model.root.position;
    return { x: p.x, z: p.z, y: p.y + this.model.h };
  }
  remove(ms: number, still: boolean) {
    this.fades = still ? ms - 1323 : Math.max(ms + 456, (this.struck?.at ?? 0) + LEAP_MS);
  }
  update(stage: Pick<Stage, 'time' | 'still'>, ms: number, dt: number) {
    const { root, body, legs, wings, tail, head, h, eyes, shade } = this.model;
    const { mood, food, to } = this.c;
    const k = stage.still ? 1 : clamp((ms - this.step) / 357, 0, 1),
      t = this.phase + stage.time;
    const asleep = mood === 'asleep',
      feeds = mood === 'feeding',
      stalking = mood === 'stalking';
    root.position.lerpVectors(this.from, this.to, k);
    const target = feeds && food ? tile(food) : k < 1 ? this.to : to ? tile(to) : null;
    if (target && dist(target, root.position) > 0.051)
      root.rotation.y +=
        turn(root.rotation.y, facing(root.position, target)) * (stage.still ? 1 : 1 - Math.exp(-16 * dt));
    const { stride, bed, large, fin, rock } = this.model;
    const distance = k < 1 && !asleep ? dist(this.from, this.to) : 0;
    // Two complete trots per ordinary tile. A foot on the ground moves
    // backwards by exactly the distance covered while its opposite lifts.
    const cycles = Math.max(1, Math.round(distance / (large ? 0.9 : 0.587)));
    const phase = k * cycles;
    const pulse = stage.still ? 0 : Math.sin(t * 2.56) * 0.012;
    const height = asleep
      ? -bed
      : (stalking ? (large ? -0.159 : -0.083) : pulse) - (distance ? Math.sin(phase * pi * 2) ** 2 * 0.024 : 0);
    body.position.y = height * body.scale.y;
    body.scale.z = asleep ? 0.949 : 1;
    const nibble = stage.still ? 0 : Math.sin(t * 7);
    head.rotation.x = asleep
      ? large
        ? 0.361
        : 0.397
      : feeds
        ? large
          ? (this.c.species === 'tusker' ? 0.837 : 0.979) + 0.071 * nibble
          : fin
            ? 0.684 + 0.061 * nibble
            : 0.837 + 0.094 * nibble
        : mood === 'bay'
          ? -0.32
          : 0.037;
    head.rotation.y = asleep ? -0.637 : Math.sin(t) * 0.091;
    head.position.z = large ? 0.693 + (feeds ? 0.082 : 0) : 0.32;
    head.position.y =
      h -
      (asleep
        ? large
          ? 0.071
          : 0.115
        : feeds
          ? large
            ? this.c.species === 'tusker'
              ? 0.251
              : 0.394
            : fin
              ? 0.096
              : rock
                ? 0.105
                : 0.143
          : 0);
    if (large && 'bendNeck' in stride) stride.bendNeck(h - head.position.y);
    tail.rotation.y = asleep ? 1.441 : Math.sin(t * 3.54) * (large ? 0.326 : 0.252);
    const closed = asleep || (!stage.still && !stalking && (t * 1.7) % 7.19 < 0.186);
    eyes.visible = !closed;
    this.model.rest.visible = closed;
    eyes.scale.y = stalking ? 0.72 : 1;
    for (const i of legs.keys()) {
      const moment = (phase + (i % 3 === 0 ? 0.25 : 0.75)) % 1;
      const step = moment < 0.5 ? 1 - moment * 4 : -Math.cos((moment - 0.5) * pi * 2);
      const reach = (step * distance) / (4 * cycles);
      const lift =
        distance && moment > 0.5
          ? Math.sin((moment - 0.5) * pi * 2) * Math.min(1, phase * 4, (cycles - phase) * 4)
          : 0;
      stride(i, asleep, height, reach, lift * (large ? 0.103 : 0.068));
    }
    for (const [i, wing] of wings.entries())
      wing.rotation.z = (i ? 1 : -1) * (asleep ? 0.027 : distance ? 0.24 + 0.133 * Math.sin(t * 7.25) : 0.04);
    if (this.struck) {
      const jump = leap(ms - this.struck.at, stage.still);
      if (jump) {
        root.rotation.y = facing(root.position, this.struck.to);
        root.position.lerp(new T.Vector3().copy(this.struck.to), jump.toward);
        root.position.y += Math.sin(jump.toward * pi) * 0.643;
      } else this.struck = undefined;
    }
    if (this.fades !== undefined && ms >= this.fades) {
      const v = clamp((ms - this.fades) / 1097, 0, 1);
      if (v >= 1) return false;
      if (!this.fadeMat) {
        const material = (this.fadeMat = characterMaterial.clone());
        material.transparent = true;
        material.onBeforeCompile = characterMaterial.onBeforeCompile;
        material.customProgramCacheKey = characterMaterial.customProgramCacheKey;
        body.traverse((m) => {
          if (m instanceof T.Mesh) m.material = material;
        });
      }
      this.fadeMat.opacity = 1 - smooth(0.31, 1, v);
      shade.visible = false;
      body.rotation.z = pi * 0.491 * smooth(0, 0.5, v);
      body.position.y = (large ? 0.31 : 0.189) * Math.sin(body.rotation.z);
    }
    return true;
  }
  dispose() {
    release(this.model.root);
    if (this.home) release(this.home);
    this.fadeMat?.dispose();
  }
}
