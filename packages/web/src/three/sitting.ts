import type { Guest } from './tasks';
import type { Streets } from './paths';
import { along, at, dist, facing, mix, within, xyz, type Point } from './space';

/** Where somebody sits on the ground, or stands for want of room, and which way they turn. */
export type Seat = {
  spot: Point;
  yaw: number;
  stands: boolean;
  /** Where they would be if there were room, and how they would turn. */ asked: Point;
  wish: number;
};
export type Sitter = Guest & {
  /** Where they have sat on this tile until now. */
  seat?: Seat;
  /** They are on the ground, and would have to get up to go elsewhere. */
  down: boolean;
  /** They stay for somebody who hands them something. */
  stays?: boolean;
  /** Whom they keep company, or listen to. */
  company?: Point;
};
/** From the middle of somebody who sits to their soles, with a little to spare. */
const LEGS = [0.45, 0.7, 0.85];
/** How far somebody goes for a better place. */
const STEPS = [0, 0.35, 0.7, 1.05, 1.4];
const turned = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** Is there room for somebody who stands here? */
const stands = (p: Point, streets: Streets) =>
  streets.open(p, 0.25) &&
  !streets.soft(p, 0.2) &&
  !streets.cliff(p, 0.2) &&
  !streets.workAreas.some((b) => within(p, b, 0.3));
/** Is there room for the legs of somebody who sits here, and do they keep out of the way to a door? */
export const legroom = (p: Point, yaw: number, streets: Streets) =>
  !streets.doorway(p, 0.2) &&
  LEGS.every((d) => {
    const q = along(p, yaw, d);
    return (
      streets.open(q, 0.14) &&
      !streets.soft(q, 0.05) &&
      !streets.cliff(q, 0.14) &&
      !streets.doorway(q, 0.1) &&
      !streets.workAreas.some((b) => within(q, b, 0.05))
    );
  });

/** Before they sit down they turn a little, or take a step, so that there is room for all of them. Whoever has sat down
 * stays as they are for as long as that is so. Where nobody can sit they stand. */
export function seat<S extends Sitter>(all: S[], others: readonly Point[], pairs: readonly Point[], streets: Streets) {
  const seats = new Map<S, Seat>();
  for (const s of all) {
    const { task: t, seat: had, company } = s;
    const wish = t.yaw,
      asked = at(t.spot.x, t.spot.z),
      fits = (p: Point, yaw: number) => stands(p, streets) && legroom(p, yaw, streets);
    const take = (spot: Point, yaw: number, up = false) => {
      seats.set(s, { spot: at(spot.x, spot.z), yaw, stands: up, asked, wish });
      t.spot = xyz(spot);
      t.yaw = yaw;
      t.stands = up;
    };
    if (s.stays) {
      if (had && dist(had.spot, t.spot) < 0.05) take(had.spot, had.yaw, had.stands);
      continue;
    }
    // When somebody crosses their tile they make way, as everybody does.
    const same = had && (dist(had.asked, asked) < 0.05 || dist(had.spot, asked) < 0.05);
    const keeps = same && !had.stands && pairs.every((p) => dist(p, had.spot) > 0.6) ? had : undefined;
    if (keeps && turned(wish, keeps.wish) > 0.01 && fits(keeps.spot, wish)) {
      take(keeps.spot, wish);
      continue;
    }
    if (keeps && fits(keeps.spot, keeps.yaw)) {
      take(keeps.spot, keeps.yaw);
      continue;
    }
    if (fits(t.spot, wish)) {
      take(t.spot, wish);
      continue;
    }
    const own = t.spot,
      clear = streets.open(own, 0.1),
      taken = [...others.filter((p) => p !== own), ...pairs];
    let best: { spot: Point; yaw: number } | undefined,
      least = Infinity,
      standing: Point | undefined,
      near = Infinity;
    for (const far of STEPS)
      for (let i = 0; i < (far ? 12 : 1); i++) {
        const spot = along(own, (i * Math.PI) / 6, far);
        if (!stands(spot, streets) || (far && taken.some((p) => dist(p, spot) < 0.65))) continue;
        // On the same side of a wall, a counter or the water.
        if (
          clear &&
          ![0.25, 0.5, 0.75].every((k) => streets.open(at(mix(own.x, spot.x, k), mix(own.z, spot.z, k)), 0.1))
        )
          continue;
        const way = far + 0.2 * dist(s.from, spot);
        if (way < near) {
          near = way;
          standing = spot;
        }
        // Whoever is on the ground already gets up before they turn.
        if (s.down && far < 0.3) continue;
        const front = company && dist(company, spot) > 0.3 ? facing(spot, company) : wish;
        for (let j = 0; j < 12; j++) {
          const yaw = front + ((j % 2 ? 1 : -1) * Math.ceil(j / 2) * Math.PI) / 6,
            cost = way + (company ? 0.7 : 0.35) * turned(yaw, front);
          if (cost >= least || !legroom(spot, yaw, streets)) continue;
          if (taken.some((p) => LEGS.some((d) => dist(p, along(spot, yaw, d)) < 0.3))) continue;
          least = cost;
          best = { spot, yaw };
        }
      }
    if (best) take(best.spot, best.yaw);
    else take(standing ?? own, wish, true);
  }
  return seats;
}
