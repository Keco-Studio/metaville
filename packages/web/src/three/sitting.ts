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
  /** Whom they look at. */
  company?: Point;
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
  streets.open(p, 0.25) && !streets.soft(p, 0.2) && !streets.workAreas.some((b) => within(p, b, 0.3));
/** Is there room for the legs of somebody who sits here, and do they keep out of the way to a door? */
export const legroom = (p: Point, yaw: number, streets: Streets) =>
  !streets.doorway(p, 0.2) &&
  LEGS.every((d) => {
    const q = along(p, yaw, d);
    return (
      streets.open(q, 0.14) &&
      !streets.soft(q, 0.05) &&
      !streets.doorway(q, 0.1) &&
      !streets.workAreas.some((b) => within(q, b, 0.05))
    );
  });

/** Somebody who stays where they are, and how far they reach along the way they turn. */
export type Body = { spot: Point; yaw: number; reach: readonly number[] };
export const STOOD = [0],
  SAT = [0, 0.3, 0.5, 0.7, 0.9],
  LAIN = [0, 0.4, 0.8, -0.4, -0.8];
/** How far apart they have to be: two people, the legs of one beside the coat and the arms of the other, or only legs. */
const apart = (d: number, e: number) => (!d && !e ? 0.45 : !d || !e ? 0.43 : 0.34);
/** Would one of them be on the legs of the other, or in their lap? */
const clash = (a: Body, b: Body) =>
  dist(a.spot, b.spot) < 2.1 &&
  a.reach.some((d) => {
    const p = along(a.spot, a.yaw, d);
    return b.reach.some((e) => dist(p, along(b.spot, b.yaw, e)) < apart(d, e));
  });
/** What others have to keep out of: their middle, and the legs of those who sit. */
export const outline = (spot: Point, yaw?: number): Point[] =>
  yaw === undefined ? [spot] : [spot, along(spot, yaw, 0.45), along(spot, yaw, 0.85)];
/** On the same side of a wall, a counter or the water. */
const beside = (a: Point, b: Point, streets: Streets) =>
  [0.25, 0.5, 0.75].every((k) => streets.open(at(mix(a.x, b.x, k), mix(a.z, b.z, k)), 0.1));

/** Before they sit down they turn a little, or take a step, so that there is room for all of them, also beside others.
 * Whoever has sat down stays as they are for as long as that is so, and makes room only for those at work. Where nobody
 * can sit they stand. `fixed` are those who have to be where they are, `idle` those who could step aside. */
export function seat<S extends Sitter>(
  all: readonly S[],
  fixed: readonly Body[],
  idle: readonly Body[],
  pairs: readonly Point[],
  streets: Streets
) {
  const seats = new Map<S, Seat>(),
    placed: Body[] = [...fixed],
    handing = pairs.map((spot) => ({ spot, yaw: 0, reach: STOOD }));
  const take = (s: S, spot: Point, yaw: number, up = false) => {
    const { task: t, company } = s;
    seats.set(s, { spot: at(spot.x, spot.z), yaw, stands: up, asked: at(t.spot.x, t.spot.z), wish: t.yaw, company });
    placed.push({ spot: at(spot.x, spot.z), yaw, reach: up ? STOOD : SAT });
    t.spot = xyz(spot);
    t.yaw = yaw;
    t.stands = up;
  };
  const fits = (spot: Point, yaw: number, others: readonly Body[]) =>
    stands(spot, streets) && legroom(spot, yaw, streets) && !others.some((o) => clash({ spot, yaw, reach: SAT }, o));
  const keeps = (s: S) => {
    const { seat: had, task: t } = s;
    // When somebody crosses their tile they make way, as everybody does.
    const same = had && (dist(had.asked, t.spot) < 0.05 || dist(had.spot, t.spot) < 0.05);
    return same && !had.stands && pairs.every((p) => dist(p, had.spot) > 0.6) ? had : undefined;
  };
  for (const s of all) {
    if (!s.stays) continue;
    const { seat: had, task: t } = s;
    if (had && dist(had.spot, t.spot) < 0.05) take(s, had.spot, had.yaw, had.stands);
    else placed.push({ spot: t.spot, yaw: t.yaw, reach: STOOD });
  }
  // First those who are on the ground, then those who have chosen a place.
  const rest = all.filter((s) => !s.stays);
  for (const down of [true, false])
    for (const s of rest) {
      const had = s.down === down ? keeps(s) : undefined;
      if (!had) continue;
      const wish = s.task.yaw;
      if (!down && turned(wish, had.wish) > 0.01 && fits(had.spot, wish, placed)) take(s, had.spot, wish);
      else if (fits(had.spot, had.yaw, placed)) take(s, had.spot, had.yaw);
    }
  for (const s of rest) {
    if (seats.has(s)) continue;
    const { task: t, company } = s,
      wish = t.yaw,
      own = t.spot,
      others = [...placed, ...idle, ...handing];
    if (fits(own, wish, others)) {
      take(s, own, wish);
      continue;
    }
    const clear = streets.open(own, 0.1),
      // Nor do they take the place of somebody who has yet to choose.
      taken = [...others.map((o) => o.spot), ...rest.filter((o) => o !== s && !seats.has(o)).map((o) => o.task.spot)];
    let best: { spot: Point; yaw: number } | undefined,
      least = Infinity,
      standing: Point | undefined,
      near = Infinity;
    for (const far of STEPS)
      for (let i = 0; i < (far ? 12 : 1); i++) {
        const spot = along(own, (i * Math.PI) / 6, far);
        if (!stands(spot, streets) || (far && taken.some((p) => dist(p, spot) < 0.65))) continue;
        if (clear && !beside(own, spot, streets)) continue;
        const way = far + 0.2 * dist(s.from, spot);
        if (way < near && !others.some((o) => clash({ spot, yaw: 0, reach: STOOD }, o))) {
          near = way;
          standing = spot;
        }
        // Whoever is on the ground already gets up before they turn.
        if (way >= least || (s.down && dist(s.from, spot) < 0.3)) continue;
        const front = company && dist(company, spot) > 0.3 ? facing(spot, company) : wish;
        for (let j = 0; j < 12; j++) {
          const yaw = front + ((j % 2 ? 1 : -1) * Math.ceil(j / 2) * Math.PI) / 6,
            cost = way + (company ? 0.7 : 0.35) * turned(yaw, front);
          if (cost >= least || !fits(spot, yaw, others)) continue;
          least = cost;
          best = { spot, yaw };
        }
      }
    if (best) take(s, best.spot, best.yaw);
    else take(s, standing ?? own, wish, true);
  }
  return { seats, placed };
}

/** Whoever stops where somebody sits with their legs out stands beside them. */
export function stepAside(
  comers: Pick<Guest, 'task' | 'from' | 'had'>[],
  placed: readonly Body[],
  standing: readonly Point[],
  streets: Streets
) {
  const down = placed.filter((b) => b.reach.length > 1);
  for (const { task: t, from, had } of comers) {
    const own = t.spot,
      free = (spot: Point) => !down.some((b) => clash({ spot, yaw: 0, reach: STOOD }, b));
    if (free(own)) continue;
    const ok = (p: Point) => stands(p, streets) && free(p) && beside(own, p, streets);
    if (had && dist(had, own) < 1.5 && ok(had)) {
      t.spot = xyz(had);
      continue;
    }
    let least = Infinity;
    for (const far of STEPS.slice(1))
      for (let i = 0; i < 12; i++) {
        const p = along(own, (i * Math.PI) / 6, far),
          cost = far + 0.35 * dist(from, p);
        if (cost >= least || !ok(p) || standing.some((o) => o !== own && dist(o, p) < 0.6)) continue;
        least = cost;
        t.spot = xyz(p);
      }
  }
}
