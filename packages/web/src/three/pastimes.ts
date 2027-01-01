import * as T from 'three';
import type { CharacterView } from '@metaville/shared';
import { throwAt } from '../art/games';
import { PEBBLE, pebbleAt } from '../art/pebbles';
import { Art, contact, group, mat, pi, release, split, timber, wood } from './art';
import type { Figure } from './figure';
import { direction, smooth, TILE } from './space';

function skittles(root: T.Group) {
  const a = new Art(),
    pins: T.Group[] = [];
  const range = TILE * 3;
  for (let n = 0; n < 3; n++)
    for (let j = 0; j <= n; j++) {
      const p = group(root, range + (n - 1) * 0.483, 0, 0.175 + (j - n * 0.5) * 0.493);
      a.cyl('#b67539', 0, 0.048, 0, 0.109, 0.126, 0.093, 9);
      a.lump('#e6bd73', 0, 0.209, 0, 0.267, 0.386, 0.271, 0, 2);
      a.cyl('#e8ba70', 0, 0.359, 0, 0.069, 0.123, 0.26, 9);
      a.ring('#c7371d', 0, 0.415, 0, 0.095, 0.08, 9);
      a.orb('#ffdb93', 0, 0.543, 0, 0.198);
      a.mesh(p);
      pins.push(p);
    }
  const ball = group(root, 0, 0, 0);
  a.orb(wood, 0, 0, 0, 0.436);
  a.ring(split, 0, 0, 0, 0.222, 0.049, 16);
  a.orb(timber, 0, 0.203, 0, 0.098);
  a.mesh(ball);
  const shade = contact(root, 0, 0.037, 0, 0.716, 0.692, 0.56);
  return (ms: number, actor: Figure, wait: boolean) => {
    const t = ms % 6000;
    const { ball: k, down } = throwAt(wait ? 0 : t);
    const bend = wait ? 0 : smooth(313, 832, t) * (1 - smooth(924, 1450, t));
    const before = wait || t < 900;
    ball.visible = shade.visible = k !== null;
    if (k !== null) {
      const x = 0.479 + k * (range - 1.061);
      ball.rotation.x = -x / 0.218;
      ball.position.set(x, before ? 0.863 - 0.638 * bend : 0.223, 0.175);
      shade.position.set(x, 0.043, 0.175);
    }
    actor.body.rotation.x = bend * 0.648;
    actor.arms[1].rotation.x = before ? -0.816 + 0.605 * bend : 1.02 * (1 - smooth(1050, 1700, t));
    for (const [i, p] of pins.entries()) {
      const hit = (i < 3 && down > 0) || (i !== 3 && down === 2);
      const fall = !hit ? 0 : smooth(2289 + (i < 3 ? 0 : 218), 2542 + (i < 3 ? 0 : 218), t);
      p.rotation.z = -fall * pi * 0.5;
      p.rotation.y = ((i % 3) - 1) * 0.661;
      p.position.y = 0.12 * fall;
    }
  };
}

function stone(root: T.Group) {
  const a = new Art();
  a.lump('#766052', 0, 0, 0, 0.179, 0.078, 0.128, 0.5, 1);
  const pebble = a.mesh(root, mat, false);
  const rings = Array.from({ length: 3 }, () => {
    const ring = new T.Mesh(
      new T.RingGeometry(0.456, 0.5, 21),
      new T.MeshBasicMaterial({ color: '#cefff7', transparent: true, depthWrite: false, side: T.DoubleSide })
    );
    ring.rotation.x = -pi / 2;
    root.add(ring);
    return ring;
  });
  return (ms: number, actor: Figure) => {
    const t = ms % PEBBLE,
      { stone, rings: splash } = pebbleAt(t);
    const hand = t > PEBBLE - 580 ? smooth(PEBBLE - 580, PEBBLE - 60, t) : 1 - smooth(30, 580, t);
    actor.arms[1].rotation.x = hand * (t > PEBBLE - 580 ? -1.298 : 1.08);
    actor.body.rotation.y = hand * (t > PEBBLE - 580 ? 0.36 : -0.35);
    pebble.visible = !!stone;
    if (stone) pebble.position.set(0.22, -0.146 + stone.up * 0.068, 0.409 + stone.far * TILE);
    for (const [i, r] of rings.entries()) {
      const s = splash[i];
      r.visible = !!s;
      if (!s) continue;
      r.position.set(0.22, -0.157, 0.409 + s.far * TILE);
      r.scale.setScalar(s.size);
      r.material.opacity = s.alpha * 0.86;
    }
  };
}

export class Pastime {
  private root: T.Group;
  private throw?: ReturnType<typeof skittles>;
  private toss?: ReturnType<typeof stone>;
  constructor(
    parent: T.Group,
    readonly mode: 'skips' | 'bowls'
  ) {
    this.root = group(parent);
    if (mode === 'skips') this.toss = stone(this.root);
    else this.throw = skittles(this.root);
  }
  play(v: CharacterView, rig: Figure, time: number, still: boolean) {
    const pos = rig.root.position;
    this.root.position.copy(pos);
    this.root.rotation.y = this.toss ? direction[v.facing] : 0;
    this.throw?.(time, rig, !!v.laneHeld || still);
    this.toss?.(time, rig);
  }
  clear() {
    this.root.traverse((o) => {
      if (o instanceof T.Mesh && o.material instanceof T.MeshBasicMaterial && o.geometry instanceof T.RingGeometry)
        o.material.dispose();
    });
    release(this.root);
  }
}
