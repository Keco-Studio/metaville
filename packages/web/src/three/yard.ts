import { hen, henPose, kitten as curled } from './yardpets';
import { duck, minnow } from './pond';
import * as T from 'three';
import type { Place } from '@metaville/shared';
import { contact, group, pi, release, seeded } from './art';
import { TILE, at, clamp, dist, facing, hash, lot, mix, turn, type Point, type World } from './space';
import type { Stage } from './stage';
import type { Streets } from './paths';
import type { Places } from './places';

class Neighbour {
  root: T.Group;
  body: T.Group;
  head: T.Group;
  private feet: T.Group[] = [];
  private step = 0;
  to: Point;
  delay = 0;
  private random: () => number;
  private phase: number;
  constructor(
    root: T.Group,
    readonly home: Point,
    readonly house: string,
    readonly kitten: boolean,
    n: number
  ) {
    const seed = hash(house + ':' + n);
    this.random = seeded(seed);
    this.phase = this.random() * 44;
    const g = (this.root = group(root, home.x, 0, home.z, this.random() * pi - 1.4));
    g.scale.setScalar(kitten ? 0.842 : 0.815);
    this.body = group(g);
    this.head = kitten ? group(this.body, 0, 0.297, 0.286) : group(this.body, 0, 0.518, 0.219);
    if (kitten) {
      curled(this.body, this.head);
      contact(g, 0, 0.034, 0, 0.773, 1.316, 0.633);
    } else {
      this.feet = hen(this.body, this.head, n);
      contact(g, 0, 0.022, 0, 0.614, 0.761, 0.575);
    }
    this.to = home;
  }
  update(stage: Stage, streets: Streets, places: Places, dt: number) {
    const p = this.root.position,
      wet = ['rain', 'snow', 'storm'].includes(stage.weather);
    this.root.visible = stage.lens.sees(this.home, 6) && !stage.lens.high;
    if (!this.root.visible) return;
    const t = this.phase + stage.time;
    if (this.kitten) {
      this.head.rotation.x = 0.31 + Math.cos(t * 2) * 0.048;
      this.body.scale.y = 0.986 + 0.043 * Math.cos(t * 2);
      const room = places.all.get(this.house);
      if (wet && room?.open) {
        const plan = room.plan;
        const place = plan.visitors.find((v) => Math.abs(v.x) > 1.24 && v.z > 0);
        if (!place) {
          this.root.visible = false;
          return;
        }
        const mat = plan.toWorld(place);
        p.set(mat.x, mat.y, mat.z);
        this.root.scale.setScalar(plan.scale);
      } else {
        p.set(this.home.x, 0, this.home.z);
        this.root.visible = !wet;
        this.root.scale.setScalar(1);
      }
      return;
    }
    const rest = wet || stage.lamps > 0.679;
    if (rest) this.to = this.home;
    const d = dist(p, this.to);
    const moving = d > 0.058 && !stage.still;
    if (moving) {
      const yaw = facing(p, this.to);
      this.root.rotation.y += turn(this.root.rotation.y, yaw) * (1 - Math.exp(-12 * dt));
      const k = Math.min(1, (dt * 1.257) / d);
      const nx = mix(p.x, this.to.x, k),
        nz = mix(p.z, this.to.z, k);
      if (streets.open(at(nx, nz), 0.21)) {
        this.step += Math.hypot(nx - p.x, nz - p.z) * 10.28;
        p.set(nx, 0, nz);
      } else {
        this.to = this.home;
        p.set(this.home.x, 0, this.home.z);
      }
    } else if (!rest && !stage.still && (this.delay -= dt) < 0) {
      this.delay = 1.427 + 3.49 * this.random();
      const q = at(this.home.x + this.random() * 3.658 - 1.829, this.home.z + this.random() * 1.913 - 0.956);
      const clear = [0, 0.25, 0.5, 0.75, 1].every((f) => streets.open(at(mix(p.x, q.x, f), mix(p.z, q.z, f)), 0.31));
      if (clear) this.to = q;
    }
    const peck = moving || rest ? 0 : Math.max(0, Math.sin(t * 4.123)) ** 3;
    henPose(this.body, this.head, this.feet, peck, rest, moving, this.step);
  }
}

function ducks(parent: T.Group, x: number, z: number, span: number, axis: number, radius: number) {
  const flock = group(parent, x, -0.159, z, axis);
  const birds = Array.from({ length: 3 }, (_, i) => duck(flock, i));
  const fish = [minnow(flock, 0), minnow(flock, 1)];
  return (stage: Stage) => {
    flock.visible = stage.lens.sees(flock.position, span + 2);
    if (!flock.visible) return;
    const time = stage.time;
    for (const [i, move] of fish.entries()) {
      const t = time * 0.54 + x + 1.28 * i;
      move(
        time,
        0.445 * Math.cos(t),
        -0.012,
        span * Math.sin(t),
        Math.atan2(-0.445 * Math.sin(t), span * Math.cos(t))
      );
    }
    for (const [i, { root, swim }] of birds.entries()) {
      // Follow around an oval at nearly constant speed, including at a turn.
      const arc = span * 2 + radius * pi;
      const d = (((time * 0.618 + x + z - i * 1.116) % (2 * arc)) + 2 * arc) % (2 * arc);
      const way = d > arc ? -1 : 1,
        q = d % arc;
      const angle = clamp((q - span * 2) / radius, 0, pi);
      root.position.set(
        radius * Math.cos(angle) * way,
        0,
        way * (Math.min(q, 2 * span) - span + radius * Math.sin(angle))
      );
      root.rotation.y = (way === 1 ? 0 : pi) - angle;
      swim(time, stage.night);
    }
  };
}

/** Non-interactive garden life. Duck loops are inscribed in actual,
 * contiguous runs of water. A road or bridge ends a run. */
export class Yard {
  private yard: T.Group;
  private pets: Neighbour[] = [];
  private streams: ((stage: Stage) => void)[] = [];
  private key = '';
  constructor(
    private stage: Stage,
    private w: World,
    private streets: Streets,
    private places: Places
  ) {
    this.yard = group(stage.scene);
    const courses: { x: number; z: number; length: number; axis: number; radius: number }[] = [];
    for (const horizontal of [true, false]) {
      const rows = horizontal ? w.height : w.width,
        cols = horizontal ? w.width : w.height;
      for (let y = 0; y < rows; y++) {
        let first = 0;
        for (let x = 0; x <= cols; x++) {
          if (x < cols && w.terrain[horizontal ? y * w.width + x : x * w.width + y] === 'water') continue;
          if (x - first >= 4) {
            // Use the middle of the channel when a second lane of water
            // runs alongside it, keeping the entire turn off dry land.
            const mid = ((x + first) * TILE) / 2,
              count = Math.min(x - first, 6);
            const clear = (row: number) => {
              if (row < 0 || row >= rows) return false;
              for (let k = Math.floor((first + x - count) / 2); k < Math.ceil((first + x + count) / 2); k++) {
                if (w.terrain[horizontal ? row * w.width + k : k * w.width + row] !== 'water') return false;
              }
              return true;
            };
            const l = clear(y - 1),
              r = clear(y + 1);
            const row = (y + 0.5 + (Number(r) - Number(l)) * 0.5) * TILE;
            const radius = l || r ? 0.642 : 0.295;
            courses.push({
              x: horizontal ? mid : row,
              z: horizontal ? row : mid,
              length: (count * TILE) / 2 - radius - 0.708,
              radius,
              axis: horizontal ? pi * 0.5 : 0,
            });
          }
          first = x + 1;
        }
      }
    }
    const market = w.buildings.find((b) => b.kind === 'market');
    const heart = market ? lot(w.sizes, market) : at(w.width * TILE * 0.5, w.height * TILE * 0.5);
    const free: Point[] = [];
    // Prefer water near the square. Space flocks by the entire swim
    // distance, not just their resting positions.
    for (const p of courses.sort(
      (a, b) => dist(a, heart) - a.length - 5 * a.radius - (dist(b, heart) - b.length - 5 * b.radius)
    )) {
      if (free.some((q) => dist(q, p) < 16)) continue;
      this.streams.push(ducks(this.yard, p.x, p.z, p.length, p.axis, p.radius));
      free.push(p);
      if (free.length === 8) break;
    }
  }
  sync(buildings: Place[]) {
    const homes = buildings.filter((b) => b.kind === 'house' && !b.site && b.condition > 0).slice(0, 7);
    const key = JSON.stringify([this.streets.version, homes.map((b) => b.id)]);
    if (key === this.key) return;
    this.key = key;
    for (const p of this.pets) release(p.root);
    this.pets = [];
    for (const [i, b] of homes.entries()) {
      const box = lot(this.w.sizes, b);
      const kitten = i % 3 === 2;
      const count = i % 3 === 0 ? 3 : 1;
      for (let n = 0; n < count; n++) {
        const place = at(
          box.x + (n - (count - 1) / 2) * 1.129 + (kitten ? 1.381 : 0),
          box.z + box.d / 2 + (kitten ? 0.629 : 1.86)
        );
        if (this.streets.open(place, 0.342)) this.pets.push(new Neighbour(this.yard, place, b.id, kitten, n));
      }
    }
  }
  update(dt: number) {
    for (const flock of this.streams) flock(this.stage);
    for (const p of this.pets) p.update(this.stage, this.streets, this.places, dt);
  }
  dispose() {
    release(this.yard);
  }
}
