import { own, sizeOf, type Action, type Building, type Character, type WorldState } from '@metaville/shared';
import { USEFUL_PIECES, plainHome, usefulIn, wantsPiece } from './furnish';
import { isNewLand } from './needs';
import { grow, groundFor } from './roomier';

/** So many steps there are to each stage, and what every one of them takes. */
export const STAGE_STEPS = 3;
const TAKES: Record<1 | 2, [item: string, n: number][]> = { 1: [['plank', 3], ['stone', 1]], 2: [['plank', 4], ['stone', 2]] };
/** Coins from which people spend some on it. A better house comes before fine things, so they do not wait until they have plenty. */
export const BUILDS_ON = 90;
export const STAGES = { 1: 'an upper floor', 2: 'a larger house' } as const;
/** What a house measures once it has been made larger. */
const LARGE: [w: number, h: number] = [6, 5];
/** Trades whose houses were built with an upper floor before anybody could add one. */
const TWO_FLOORS = ['miller', 'baker', 'carpenter', 'cook'];

/** The stage a house could be brought to next, or null. There has to be ground for a larger one, and it is taken with the first step. */
export function nextStage(s: WorldState, b: Building): 1 | 2 | null {
  if (!s.homesGrow || !isNewLand(s) || b.kind !== 'house' || b.site || b.condition <= 0) return null;
  // An upper floor needs walls long enough for the stairs, and a stall has none. What is paid for in part is finished whatever a law says since.
  const { w, h } = sizeOf(s.rules.buildings, b); if (!b.grade) return b.works || (w >= 4 && h >= 3 && own(s.rules.buildings, b.kind)?.look?.shape !== 'stall') ? 1 : null;
  return b.grade === 1 && (b.works || groundFor(s, b, LARGE, true)) ? 2 : null;
}
export const stageLacks = (stage: 1 | 2, holds: (item: string) => number): [item: string, n: number][] => TAKES[stage].map(([i, n]): [string, number] => [i, n - holds(i)]).filter(([, n]) => n > 0);
export const stageTakes = (stage: 1 | 2): readonly [item: string, n: number][] => TAKES[stage];
export const stageParts = (stage: 1 | 2): string => TAKES[stage].map(([i, n]) => `${n} ${i}${n > 1 ? 's' : ''}`).join(' and ');
/** Their own house, if it can be built on to. */
export function homeToRaise(s: WorldState, ch: Character): { b: Building; stage: 1 | 2 } | undefined {
  const b = own(s.buildings, ch.homeId), stage = b && b.ownerId === ch.id ? nextStage(s, b) : null; return b && stage ? { b, stage } : undefined;
}
/** One step further. What it takes has been paid. */
export function buildOn(s: WorldState, b: Building, stage: 1 | 2): { stage: string; done: 0 | 1 } {
  if (stage === 2 && !b.works) { const to = groundFor(s, b, LARGE, true); if (to) grow(s, b, to); }
  b.works = (b.works ?? 0) + 1; const done = b.works >= STAGE_STEPS; if (done) { b.grade = stage; delete b.works; } return { stage: STAGES[stage], done: done ? 1 : 0 };
}
/** What they would do for their home next: something to sit and sleep by, then more house, then fine things. What is begun is finished first. */
export function homeWish(s: WorldState, ch: Character): { b: Building; stage?: 1 | 2; action: Action } | undefined {
  const plain = plainHome(s, ch), home = own(s.buildings, ch.homeId), more = home?.works || usefulIn(home) >= USEFUL_PIECES - 1 ? homeToRaise(s, ch) : undefined;
  if (more) return { ...more, action: { type: 'build', enlargeId: more.b.id } };
  const b = plain && wantsPiece(s, ch); return b ? { b, action: { type: 'build', furnishId: b.id } } : undefined;
}
/** More room and thicker walls: a little less sleep is needed, and a cold is less likely. */
export const restful = (b: Building | undefined): number => 1 - (b?.grade ?? 0) * 0.05;
export const warmer = (b: Building | undefined): number => 1 - (b?.grade ?? 0) * 0.2;
/** For a town saved before that: houses that were drawn with an upper floor have one. */
export function useHomesGrow(s: WorldState): void {
  if (s.homesGrow || !isNewLand(s)) return; s.homesGrow = true;
  for (const b of Object.values(s.buildings)) if (b.kind === 'house' && !b.site && TWO_FLOORS.includes(own(s.characters, b.ownerId)?.job ?? '')) b.grade = 1;
}
