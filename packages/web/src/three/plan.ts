import { own, piecesOf, type Place, type Look } from '@metaville/shared';
import { Bedrolls } from './bedrolls';
import { at, dist, lot, within, xyz, type Point, type Lot, type Position, type World } from './space';

// For unowned homes keep the order and frequency of the original house variants.
// This determines which houses in an older town have stairs, even before anyone moves in.
const HOUSE_TRADES = [
  'farmer',
  'farmer',
  'farmer',
  'fisher',
  'fisher',
  'fisher',
  'woodcutter',
  'woodcutter',
  'hunter',
  'miner',
  'miner',
  'forager',
  'forager',
  'miller',
  'baker',
  'carpenter',
  'cook',
  'healer',
];
const TWO_STOREYS = new Set(['miller', 'baker', 'carpenter', 'cook']);

export function hasUpstairs(kind: string, seed: number, trade?: string, custom = false, floors?: 1 | 2): boolean {
  if (kind === 'inn') return true;
  if (custom) return floors === 2;
  if (['bakery', 'workshop', 'healer', 'mill'].includes(kind)) return false;
  if (floors !== undefined) return floors === 2;
  const owner = trade && HOUSE_TRADES.includes(trade) ? trade : HOUSE_TRADES[seed % HOUSE_TRADES.length]!;
  return TWO_STOREYS.has(owner);
}

export const SLAB = 0.165,
  UP = 2.51,
  STEP_COUNT = 11,
  MATTRESS = 0.482,
  /** Top of the iron stand over the coals on an inn's desk. */
  TRIVET = 0.985;
export type Furniture =
  | 'stairs'
  | 'stove'
  | 'oven'
  | 'kiln'
  | 'grindstone'
  | 'bench'
  | 'table'
  | 'chair'
  | 'cot'
  | 'clock'
  | 'drawers'
  | 'shelf'
  | 'chest'
  | 'barrel'
  | 'couch'
  | 'desk'
  | 'books'
  | 'plant';
export type Piece = Lot & { kind: Furniture; rotation: number; y: number };
export type Stop = Position & {
  face: number;
  pose: 'bed' | 'roll' | 'chair' | 'work' | 'stand';
  via: Position;
  aim?: Position;
  mat?: Lot;
};
export function waypoint(p: Point, y = 0, face = 0, pose: Stop['pose'] = 'stand'): Stop {
  return { ...xyz(p, y), pose, via: xyz(p, y), face };
}

/** A footprint in metres, an inner room and its furniture, all from the
 * dimensions in the save. The smallest law-made rooms are scale models.
 * Actors and their tools inherit the same scale while inside them. */
export class Plan {
  lot: Lot;
  shell: Lot;
  look?: Look;
  seed: number;
  trade?: string;
  kind: string;
  home: boolean;
  stall: boolean;
  hut: boolean;
  two: boolean;
  scale: number;
  w: number;
  d: number;
  pieces: number[];
  left: number;
  right: number;
  back: number;
  front: number;
  fittings: Piece[] = [];
  beds: Stop[] = [];
  seats: Stop[] = [];
  visitors: Stop[] = [];
  rolls: Stop[] = [];
  fire?: Piece;
  work?: Stop;
  oven?: Stop;
  stove?: Stop;
  stairs?: { x: number; top: number; bottom: number; edge: number };
  threshold: Point;
  door: Point;
  stoveOutside?: Point;
  counter?: Lot;
  loftLeft = 0;
  get wall() {
    return this.two ? UP + 2.58 : this.kind === 'mill' ? 3.23 : this.hut ? 2.48 : 2.83;
  }
  get peak() {
    return Math.min(this.hut ? 1.82 : 2.61, this.d * 0.5 * (this.hut ? 0.87 : 0.76));
  }
  constructor(sizes: World['sizes'], b: Place, trade?: string) {
    this.kind = b.kind;
    this.trade = trade;
    const pos = b.first ?? b.pos;
    this.seed = pos.x * 7 + pos.y * 3;
    const look = own(sizes, b.kind)?.look;
    this.look =
      look?.shape === 'stall' && b.kind === 'house' && (b.grade || b.works) ? { ...look, shape: 'cottage' } : look;
    this.hut = b.kind === 'hut';
    this.home = this.hut || b.kind === 'house';
    this.stall = b.kind === 'market' || (this.look?.shape === 'stall' && b.kind !== 'inn');
    this.two =
      !this.hut &&
      !this.stall &&
      b.kind !== 'well' &&
      hasUpstairs(b.kind, this.seed, trade, !!this.look, b.grade === undefined ? undefined : b.grade ? 2 : 1);
    this.pieces = piecesOf(b);
    const l = (this.lot = lot(sizes, b));
    const yard = this.hut ? Math.min(1.12, l.d * 0.218) : 0;
    this.shell = {
      x: l.x,
      z: l.z - yard * 0.5,
      w: l.w - Math.min(l.w * 0.19, this.stall ? 0.2 : this.hut ? 1.09 : 0.658),
      d: l.d - yard - Math.min(l.d * 0.16, this.stall ? 0.21 : 0.693),
    };
    const scale = (this.scale = Math.min(
      1,
      this.shell.w / (b.kind === 'inn' ? 8 : 6.28),
      this.shell.d / (this.stall ? 3.3 : 4.64)
    ));
    this.w = this.shell.w / scale;
    this.d = this.shell.d / scale;
    this.right = this.w * 0.5;
    this.left = -this.right;
    this.front = this.d * 0.5;
    this.back = -this.front;
    this.threshold = at(0, this.front - 0.46);
    this.door = this.toWorld(xyz(at(0, this.front + 0.62)));
    if (this.hut) this.stoveOutside = this.toWorld(xyz(at(this.left + 1.04, this.front + 1.04)));
    if (this.stall) this.counter = { x: 0, z: this.front - 0.518, w: this.w - 2.67, d: 0.926 };
    else if (b.kind !== 'well') this.furnish();
  }
  toWorld(p: Position): Position {
    return { x: this.shell.x + p.x * this.scale, z: this.shell.z + p.z * this.scale, y: (p.y + SLAB) * this.scale };
  }
  interior(p: Position): Position {
    return { x: (p.x - this.shell.x) / this.scale, z: (p.z - this.shell.z) / this.scale, y: p.y / this.scale - SLAB };
  }
  private piece(kind: Furniture, x: number, z: number, w: number, d: number, rotation = 0, height = 0) {
    const o = { kind, x, z, w, d, rotation, y: height };
    this.fittings.push(o);
    return o;
  }
  private sleep(p: Point, across: boolean, up: boolean) {
    const h = up ? UP : 0;
    const yaw = across ? -Math.PI * 0.5 : 0;
    this.piece('cot', p.x, p.z, across ? 2.28 : 1.16, across ? 1.16 : 2.28, yaw, h);
    this.beds.push({
      ...waypoint(p, h + MATTRESS, yaw, 'bed'),
      via: xyz(across ? at(p.x - 0.42, p.z + 1.109) : at(p.x, p.z + 1.685), h),
    });
  }
  private chair(x: number, z: number, side: number) {
    this.piece('chair', x, z, 0.487, 0.51, (side * Math.PI) / 2);
    this.seats.push({ ...waypoint(at(x, z), 0.482, (side * Math.PI) / 2, 'chair'), via: xyz(at(x, z + 0.616)) });
  }
  private furnish() {
    const { left: l, right: r, front: f, back: b, kind: k, two } = this;
    const inn = k === 'inn',
      workshop = k === 'workshop',
      baker = k === 'bakery',
      healer = k === 'healer',
      mill = k === 'mill';
    const home = this.home;
    if (two) {
      const x = r - 0.758,
        top = b + 2.075,
        bottom = f - 0.698,
        edge = b + 2.465;
      this.stairs = { x, top, bottom, edge };
      this.loftLeft = l + 1.884;
      this.piece('stairs', x, (top + bottom) * 0.5, 1.14, bottom - top);
      const span = r - 1.45 - this.loftLeft;
      const count = inn ? Math.max(1, Math.floor(span / 2.34)) : 1;
      for (let i = 0; i < count; i++)
        this.sleep(at(this.loftLeft + ((i + 0.5) * span) / count, b + 0.738), true, true);
    }
    if (!this.hut && !mill && k !== 'well' && (home || inn || baker || workshop)) {
      const px = l + 0.973,
        pz = b + 0.797;
      this.fire = this.piece(baker ? 'oven' : workshop ? 'kiln' : 'stove', px, pz, 1.628, 1.19);
      const stop = waypoint(
        at(px + (baker ? 0.691 : 0), pz + (inn || home ? 1.033 : 1.487)),
        0,
        baker ? -Math.PI + 0.668 : Math.PI,
        'work'
      );
      stop.aim = xyz(at(px, pz + 0.61), 0.96);
      this.oven = stop;
    }
    if (home) {
      if (!two) this.sleep(at(r - 0.874, b + 1.391), false, false);
      const tz = f - 1.634;
      this.piece('table', l + 0.942, tz, 1.259, 0.819);
      this.chair(l + 2.057, tz, -1);
      if (this.pieces.includes(1)) this.piece('drawers', r - 2.106, b + 0.575, 1.066, 0.786);
      if (this.pieces.includes(5)) this.piece('plant', l + 0.493, f - 0.474, 0.674, 0.683);
      if (this.pieces.includes(4)) this.piece('clock', l + 2.196, b + 0.434, 0.585, 0.493);
      const p = waypoint(at(l + 0.942, tz - 0.936), 0, 0, 'work');
      p.aim = xyz(at(l + 0.942, tz - 0.101), 0.93);
      this.work = p;
    } else {
      const plus = this.w >= 10;
      if (inn) {
        const x = l + 1.663,
          z = f - 1.431;
        this.piece('table', x, z, 1.046, 1.84);
        for (const side of [-1, 1]) {
          this.chair(x + side * 1.017, z + 0.434, -side);
          this.chair(x + side * 1.017, z - 0.458, -side);
        }
        if (this.d > 6.25 && this.w > 10.64) {
          const px = r - 3.263;
          this.piece('table', px, z, 0.942, 1.632);
          for (const side of [-1, 1]) this.chair(px + side * 0.984, z, -side);
        }
      } else if (healer) {
        const couch = this.piece('couch', r - 0.902, b + 1.774, 1.24, 2.811);
        this.beds.push({ ...waypoint(couch, MATTRESS, 0, 'bed'), via: xyz(at(couch.x, couch.z + 1.843)) });
        this.piece('books', l + 0.97, b + 0.499, 1.48, 0.654);
      }
      let px = inn ? 0.657 : healer ? -0.374 : mill ? 0.074 : 0.358,
        pz = inn ? Math.min(0.548, f - 1.65) : 0.325;
      const width = inn ? 1.62 : plus ? 3.22 : 1.996;
      if (inn && this.stairs) {
        // The cook stands a metre behind the middle of the desk, and the loft
        // must not hang over their head. In a shallow room that brings the
        // desk as far forward as the door, so there it stands beside the way in.
        pz = Math.max(pz, this.stairs.edge + 1.192);
        if (pz + 0.433 > this.threshold.z - 0.42) px = 0.575 + width / 2;
      }
      const obj = this.piece(mill ? 'grindstone' : workshop ? 'bench' : 'desk', px, pz, width, mill ? 1.348 : 0.865);
      const approach = workshop ? -0.532 : inn ? -0.269 : healer ? 0.277 : mill ? 0.313 : -0.292;
      const p = waypoint(at(px + approach, pz - obj.d * 0.5 - 0.559), 0, Math.atan2(-approach, 0.854), 'work');
      p.aim = xyz(at(px, pz - obj.d * 0.5 + 0.295), mill ? 1.05 : inn ? TRIVET : 0.941);
      this.work = p;
      const start = mill ? l + 0.277 : l + 1.967,
        end = r - (two ? 1.523 : healer ? 1.76 : 0.323);
      if (end - start > 0.83) this.piece('shelf', (start + end) / 2, b + 0.435, end - start, 0.471);
      if (mill) this.piece('barrel', l + 0.816, b + 1.774, 0.724, 0.724);
      if (this.d > 6.49 && !inn) {
        this.piece('chest', r - 1.151, f - 0.732, 1.81, 0.858);
        this.piece('barrel', l + 0.814, f - 1.082, 0.879, 0.879);
        if (plus) this.piece('table', l + 1.076, 0.109, 1.318, 1.628);
      }
    }
    this.freeSpaces();
  }
  private freeSpaces() {
    const clear = (p: Point, r = 0.41) => this.fittings.every((f) => f.y > 0 || !within(p, f, r));
    for (let z = this.front - 0.741; z > this.back + 0.526; z -= 1.056) {
      for (let x = this.left + 0.668; x < this.right - 0.49; x += 1.082) {
        const p = at(x, z);
        if (
          !clear(p) ||
          (Math.abs(x) < 0.72 && z > this.front - 1) ||
          (this.work && dist(p, this.work) < 1.05) ||
          (this.oven && dist(p, this.oven) < 0.972)
        )
          continue;
        this.visitors.push(waypoint(p, 0, Math.atan2(-x, -z)));
      }
    }
    if (this.kind === 'inn') {
      // Put overflow sleepers on real, full-length mats. Try both directions
      // against furniture edges before giving up on a narrow room.
      const avoid: Lot[] = this.fittings.filter((f) => f.y === 0);
      avoid.push({ ...this.threshold, w: 1.15, d: 1.232 });
      if (this.stairs) avoid.push({ x: this.right * 0.5, z: this.front - 0.412, w: this.right, d: 0.695 });
      const around = [...avoid];
      for (const post of [this.work, this.oven]) if (post) avoid.push({ ...post, w: 0.81, d: 0.81 });
      const options: { mat: Lot; face: number }[] = [];
      for (const across of [false, true]) {
        const w = across ? 2.08 : 1.07,
          d = across ? 1.07 : 2.08;
        const first = this.left + 0.158 + w / 2,
          last = this.right - 0.158 - w / 2;
        const back = this.back + 0.158 + d / 2,
          front = this.front - 0.158 - d / 2;
        const xs = new Set([first, last]),
          zs = new Set([back, front]);
        for (const f of avoid)
          for (const sign of [-1, 1]) {
            xs.add(f.x + sign * ((f.w + w) * 0.5 + 0.056));
            zs.add(f.z + sign * ((f.d + d) * 0.5 + 0.056));
          }
        for (let x = first; x < last; x += w + 0.126) xs.add(x);
        for (let z = back; z < front; z += d + 0.126) zs.add(z);
        for (const x of xs)
          for (const z of zs) {
            if (x < first || x > last || z < back || z > front) continue;
            if (
              avoid.some(
                (f) => Math.abs(x - f.x) < (f.w + w) * 0.5 + 0.046 && Math.abs(z - f.z) < (f.d + d) * 0.5 + 0.046
              )
            )
              continue;
            options.push({ mat: { x, z, w, d }, face: across ? (x > 0 ? 0.5 : -0.5) * Math.PI : Math.PI });
          }
      }
      const goals: Point[] = this.seats.map((s) => s.via);
      for (const post of [this.work, this.oven]) if (post) goals.push(post);
      if (this.stairs) goals.push(at(this.stairs.x, Math.min(this.front - 0.227, this.stairs.bottom + 0.396)));
      const solids = this.fittings.filter((f) => f.y === 0);
      const score = (f: Lot) => f.z + Math.abs(f.x) * 0.108;
      const lay = (order: typeof options, squeeze = false) => {
        const floor = new Bedrolls(at(this.right, this.front), this.threshold, solids, goals, this.visitors, squeeze);
        const laid: typeof options = [];
        for (const option of order) {
          const m = option.mat;
          const close = laid.some(
            ({ mat: t }) =>
              Math.abs(m.x - t.x) < (m.w + t.w) * 0.5 + 0.1 && Math.abs(m.z - t.z) < (m.d + t.d) * 0.5 + 0.1
          );
          if (close || !floor.add(m)) continue;
          laid.push(option);
          if (laid.length >= 24) break;
        }
        return { laid, floor };
      };
      options.sort((a, b) => score(a.mat) - score(b.mat));
      let best = lay(options),
        room = this.standingRoom(best.floor, around);
      // In a small room the first mat can take the place of two others, or of
      // the guests who would stand in view.
      if (best.laid.length < 5 || room.clear < 3) {
        const orders = [
          options,
          [...options].reverse(),
          [...options].sort((a, b) => a.mat.w - b.mat.w),
          [...options].sort((a, b) => b.mat.w - a.mat.w),
        ];
        for (const squeeze of [false, true])
          for (const order of orders) {
            const other = lay(order, squeeze);
            const more = other.laid.length - best.laid.length;
            if (more < 0 || (!more && room.clear >= 3)) continue;
            const left = this.standingRoom(other.floor, around);
            if (more || left.clear > room.clear) [best, room] = [other, left];
          }
      }
      for (const { mat, face } of best.laid) this.rolls.push({ ...waypoint(mat, 0.163, face, 'roll'), mat });
      if (room.places.length) this.visitors = room.places;
    }
  }
  /** Places to stand that stay free however many go to bed, so that nobody
   * is moved on by a sleeper or has to leave across one. Each has room for an
   * adult beside the furniture, the seats, the cook and everybody else. */
  private standingRoom(floor: Bedrolls, around: readonly Lot[]) {
    const { mats } = floor;
    const open = (p: Point) => !around.some((f) => within(p, f, 0.3)) && !mats.some((m) => within(p, m, 0.4));
    const spots: Point[] = [];
    // A hall needs no finer search than a few thousand spots.
    const step = Math.max(0.14, Math.sqrt((this.w * this.d) / 6000));
    for (let z = this.back + 0.4; z <= this.front - 0.4; z += step)
      for (let x = this.left + 0.4; x <= this.right - 0.4; x += step) spots.push(at(x, z));
    const all = [...this.visitors.filter(open), ...floor.reachable(spots.filter(open))];
    // Keep out of the way first: off the straight lines from the door to the
    // beds, the seats, the stairs and the cook, and off the way round the
    // back of the dining table to its far side and the stove.
    const door = this.threshold,
      [, far, , near] = this.seats;
    const goals: Point[] = [...this.seats, ...this.seats.map((s) => s.via), ...mats];
    for (const post of [this.work, this.oven]) if (post) goals.push(post);
    if (this.stairs) goals.push(at(this.stairs.x, this.front - 0.3));
    const lanes: [Point, Point][] = goals.map((g) => [door, g]);
    if (far && near) {
      const corner = at(near.x + 0.65, near.z - 0.6);
      lanes.push([door, corner], [corner, at(far.x, far.z - 0.85)]);
    }
    const aside = (p: Point) => {
      let least = 0.5;
      for (const [a, b] of lanes) {
        const x = b.x - a.x,
          z = b.z - a.z;
        const k = Math.min(1, Math.max(0, ((p.x - a.x) * x + (p.z - a.z) * z) / (x * x + z * z || 1)));
        least = Math.min(least, dist(p, at(a.x + k * x, a.z + k * z)));
      }
      return least;
    };
    const ranked = all
      .map((p) => ({ p, room: aside(p) }))
      .sort((a, b) => b.room - a.room)
      .map((o) => o.p);
    // From above, the beam of the loft cuts off the face of anybody well behind
    // it. Right under it there is still a narrow strip in view.
    const seen = (under: number) =>
      ranked.filter((p) => !this.stairs || p.z >= this.stairs.edge - under || p.x < this.loftLeft - 0.4);
    const found: Stop[] = [];
    let clear = 0;
    for (const places of [seen(0), seen(0.15), ranked]) {
      for (const p of places) {
        const close = (o: Point) => dist(o, p) < 0.8;
        if (found.some(close) || this.seats.some(close)) continue;
        // The cook works at the desk all day, and only now and then at the stove.
        if ((this.work && dist(this.work, p) < 0.9) || (this.oven && dist(this.oven, p) < 0.75)) continue;
        found.push(waypoint(p, 0, Math.atan2(-p.x, -p.z)));
      }
      if (places !== ranked) clear = found.length;
    }
    return { places: found, clear };
  }
}
