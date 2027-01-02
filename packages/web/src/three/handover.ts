import { clamp, mix, type Point } from './space';

/** How somebody holds out a hand, in metres of their own size. */
export type Gesture = {
  /** Whom or what they turn to. */
  toward: Point;
  /** From the hanging arm (0) up to the chest (1). */
  raise: number;
  /** From the chest (0) out to the other (1). */
  out: number;
  /** How far from the body the thing is when the arm is out. */
  far: number;
  /** How far they bend forward for it, in radians. */
  lean: number;
  /** Goods are held with both hands, coins with one. */
  both: boolean;
  /** How high it lies where they reach for it, if not in a hand. */
  high?: number;
};
/** As far as an arm reaches at the height of the chest, with a slight bow. */
const ARM = 0.64;
/** How much further it reaches when they lean over a counter. */
const BEND = 0.2;
/** The widest gap over which something is put down and taken up again. */
const GAP = 0.4;
const ease = (k: number, from: number, to: number) => {
  const t = clamp((k - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Can it be handed over at this distance by people of these sizes? */
export const handy = (gap: number, a: number, b: number) => gap > 0.3 && gap <= (ARM + BEND) * (a + b) + GAP;
/** What each of the two does when part `k` of the time has gone. */
export function gesture(
  k: number,
  gives: boolean,
  gap: number,
  mine: number,
  other: number,
  toward: Point,
  both: boolean
): Gesture {
  const far = Math.min(ARM + BEND, gap / (mine + other)),
    lean = 0.11 + Math.max(0, far - ARM) * 1.3;
  return gives
    ? {
        toward,
        both,
        far,
        lean,
        raise: ease(k, 0, 0.18) - ease(k, 0.78, 1),
        out: ease(k, 0.16, 0.4) - ease(k, 0.58, 0.8),
      }
    : {
        toward,
        both,
        far,
        lean,
        raise: ease(k, 0.08, 0.26) - ease(k, 0.84, 1),
        out: ease(k, 0.2, 0.42) - ease(k, 0.58, 0.82),
      };
}
/** Somebody by themselves puts something away: up before the chest, a look at it, and into the bag. */
export const pocket = (k: number, toward: Point, both: boolean): Gesture => ({
  toward,
  both,
  far: 0.36,
  lean: 0,
  raise: ease(k, 0, 0.35) - ease(k, 0.6, 1),
  out: 0,
});
/** How far it has gone from the one hand to the other. */
export const passed = (k: number) => ease(k, 0.42, 0.58);
/** It comes out of a pocket or a bag, and goes into one. */
export const shown = (k: number) => ease(k, 0.05, 0.17) - ease(k, 0.85, 0.97);
/** Where the hands are, in the frame of whoever holds them out. */
export function palms(g: Gesture) {
  const chest = Math.min(0.3, g.far * 0.8);
  return {
    x: mix(0.24, g.both ? 0.1 : 0.05, g.raise),
    y: mix(0.82, mix(1.09, g.high ?? 1.2, g.out), g.raise),
    z: mix(0.08, mix(chest, g.far, g.out), g.raise),
  };
}
