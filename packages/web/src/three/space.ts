import { at, clamp, dist, mix, seeded, smooth, type Point } from '../../../shared/src/willow/landmarks';
export { at, clamp, dist, mix, seeded, smooth, type Point };

import { sizeOf, type Place, type Pos, type ServerMessage } from '@metaville/shared';

export type World = Extract<ServerMessage, { t: 'world' }>;
export type Things = Pick<World, 'buildings' | 'nodes' | 'piles' | 'road'>;
export type Position = Point & { y: number };
export type Lot = Point & { w: number; d: number };
export const TILE = 1.8;
// Physical lens used in Photo mode. At the focal point it covers exactly
// the same width and height as the game's orthographic projection.
export const photoFov = 36;
export const frameDistance = (span: number) => (span * 0.5) / Math.tan((photoFov * Math.PI) / 360);
export const tile = (p: Pos): Point => at(TILE * (p.x + 0.5), TILE * (p.y + 0.5));
export const cell = (p: Point): Pos => ({ x: Math.floor(p.x / TILE), y: Math.floor(p.z / TILE) });
export const xyz = (p: Point, y = 0): Position => ({ x: p.x, z: p.z, y });
export const lot = (sizes: World['sizes'], b: Place): Lot => {
  const { w, h } = sizeOf(sizes, b);
  return { x: (b.pos.x + w / 2) * TILE, z: (b.pos.y + h / 2) * TILE, w: w * TILE, d: h * TILE };
};
export const within = (p: Point, b: Lot, r = 0) =>
  Math.abs(p.x - b.x) < b.w / 2 + r && Math.abs(p.z - b.z) < b.d / 2 + r;
export const facing = (p: Point, q: Point) => Math.atan2(q.x - p.x, q.z - p.z);
export const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
export const along = (p: Point, yaw: number, len: number) => at(p.x + Math.sin(yaw) * len, p.z + Math.cos(yaw) * len);
export function hash(s: string) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = Math.imul(h, 33) ^ s.charCodeAt(i);
  return h >>> 0;
}
export const direction = { down: 0, left: -Math.PI / 2, up: Math.PI, right: Math.PI / 2 };

/** An orthographic camera is far above and behind its subject. At portrait
 * distance use the same foreground limit as a short lens would have, but
 * exclude a whole tree at its roots instead of slicing through branches. */
export function foreground(span: number, pitch: number) {
  const low = pitch >= 0.358 ? Infinity : Math.max(3.34, 0.516 * span) + 0.119 / (0.358 - pitch);
  if (span >= 5.7) return low;
  const close = Math.max(0, span - 3.42);
  return Math.min(
    low,
    Math.max(2.38, span * 0.83) + (1.79 * close * close) / (5.7 - span) + 5 * Math.max(0, pitch - 0.44)
  );
}
