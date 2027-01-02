import type { Streets } from './paths';
import { at, dist, mix, within, type Point } from './space';

/** How far ahead people look, in seconds, and how finely. */
const BEAT = 0.08,
  BEATS = 11;
/** Shoulder to shoulder, with a little to spare. */
const SPACE = 0.6;
/** Too close, how many beats before that somebody slows down, and how much. Whoever runs is late and does not. */
const TOUCH = 0.44,
  SOON = 4,
  SLOW = 0.15,
  HURRY = 7;
/** The beats on which there has to be room beside their way. */
const NEXT = [0, 1, 2, 3, 4];
/** Steps to the side. None leaves the tile somebody walks on. */
const SIDES = [0, 0.13, -0.13, 0.26, -0.26, 0.39, -0.39, 0.52, -0.52, 0.65, -0.65];

/** Somebody out of doors, as others see them. */
export type Passer = {
  id: string;
  /** Where they are on each beat if they keep to their way. Whoever stays has only the places they take up. */
  route: readonly Point[];
  /** How far beside their way they walk now. */
  lean: Point;
  /** How far to the side they were going. */
  side: number;
  /** The way they went when they chose that. */
  chosen: number;
  walks: boolean;
  /** The way they go, and how fast. */
  yaw: number;
  speed: number;
};
/** Where somebody is on each of the next beats. Beyond the last corner they know of they go `on`, or stop. */
export function foresee(from: Point, queue: readonly Point[], yaw: number, speed: number, on: boolean): Point[] {
  const route = [at(from.x, from.z)];
  let p = route[0],
    next = 0,
    dx = Math.sin(yaw),
    dz = Math.cos(yaw);
  for (let k = 1; k <= BEATS; k++) {
    let left = speed * BEAT;
    while (left > 0 && next < queue.length) {
      const q = queue[next],
        d = dist(p, q);
      if (d > 0.01) [dx, dz] = [(q.x - p.x) / d, (q.z - p.z) / d];
      if (d <= left) {
        p = at(q.x, q.z);
        next++;
      } else p = at(mix(p.x, q.x, left / d), mix(p.z, q.z, left / d));
      left -= d;
    }
    if (left > 0 && on) p = at(p.x + dx * left, p.z + dz * left);
    route.push(p);
  }
  return route;
}
/** How close they come between two beats, squared, if they are this far apart on each. */
const nearest = (x: number, z: number, u: number, v: number) => {
  const dx = u - x,
    dz = v - z,
    l = dx * dx + dz * dz,
    t = l ? Math.max(0, Math.min(1, -(x * dx + z * dz) / l)) : 0;
  return (x + dx * t) ** 2 + (z + dz * t) ** 2;
};

/** How far to the side somebody goes to pass the others, and how fast they go on. They keep right, do not change sides
 * for little, and slow down when somebody is too close to step aside in time. */
export function pass(
  me: Passer,
  all: readonly Passer[],
  streets: Streets
): { side: number; slow: number; chosen: number } {
  const { route, lean, yaw, speed } = me,
    far = Math.max(speed * BEAT * BEATS, 1),
    // To their right.
    nx = -Math.cos(yaw),
    nz = Math.sin(yaw),
    near: { o: Passer; first: boolean }[] = [];
  for (const o of all) {
    if (o === me) continue;
    const reach = far + 1.2 + (o.walks ? o.speed * BEAT * BEATS : 0),
      dx = o.route[0].x - route[0].x,
      dz = o.route[0].z - route[0].z;
    if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
    // Side by side on the same way one goes to the left.
    near.push({ o, first: o.walks && dx * dx + dz * dz < 1 && Math.cos(o.yaw - yaw) > 0.7 && me.id < o.id });
  }
  if (!near.length) return { side: 0, slow: 1, chosen: yaw };
  // After a corner the same place is on another side of them.
  const held = Math.cos(yaw - me.chosen) > 0.9 ? me.side : lean.x * nx + lean.z * nz;
  const right = near.some((n) => n.first) ? -1 : 1,
    over = drift(speed);
  const room = (k: number, b: number) => {
    const p = at(route[b].x + nx * k, route[b].z + nz * k);
    return streets.open(p, 0.22) && !streets.soft(p, 0.08) && !streets.workAreas.some((w) => within(p, w, 0.1));
  };
  let best = 0,
    least = Infinity,
    slow = 1;
  for (const k of SIDES) {
    // Back to their own way is always fine. Further out, or round the other side, takes more.
    const more = k * held < 0 ? Math.abs(k - held) : Math.max(0, Math.abs(k) - Math.abs(held));
    let cost = 0.3 * Math.abs(k) + (k * right < 0 ? 0.04 : 0) + 0.3 * more;
    if (cost >= least) continue;
    const ex = nx * k - lean.x,
      ez = nz * k - lean.z,
      way = Math.hypot(ex, ez);
    let soon = 1;
    for (const { o } of near) {
      if (cost >= least) break;
      const places = o.walks ? 1 : o.route.length;
      for (let i = 0; i < places; i++) {
        let x = 0,
          z = 0;
        for (let b = 0; b <= BEATS; b++) {
          const t = way ? Math.min(1, (over * b * BEAT) / way) : 0,
            q = o.route[o.walks ? b : i],
            u = route[b].x + lean.x + ex * t - q.x - o.lean.x,
            v = route[b].z + lean.z + ez * t - q.z - o.lean.z;
          if (b) {
            const d = nearest(x, z, u, v);
            if (d < SPACE * SPACE) cost += 3 * (1 - Math.sqrt(d) / SPACE) ** 2;
            // They are about to touch somebody in front of them.
            if (b <= SOON && speed < HURRY && d < TOUCH * TOUCH && d < x * x + z * z - 0.001 && x * nz - z * nx < 0)
              soon = SLOW;
          }
          x = u;
          z = v;
        }
      }
    }
    if (k && cost < least) {
      // There is time to come back before a wall that is further on.
      if (!NEXT.every((b) => room(k, b))) continue;
      if (!room(k, 8)) cost += 0.15;
    }
    if (cost < least) {
      least = cost;
      best = k;
      slow = soon;
    }
  }
  return { side: best, slow, chosen: yaw };
}
/** How fast somebody who walks moves over to the side. */
export const drift = (speed: number) => Math.max(1.6, speed * 0.38);
