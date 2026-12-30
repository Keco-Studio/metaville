import { dayOf, hourOf, own, type Character, type Creature, type Pos, type WorldState } from '@metaville/shared';
import { fieldRect } from './plan';
import { leaveBare } from './bare';
import { SPEAR, nearHouses, preyOf } from './beasts';
import { distance, isWalkable, tile } from './path';
import { int, next, pick } from './rng';

// What goes on in a beast's head. It has a den and sleeps there for part of the day. Otherwise it is on its way somewhere:
// to food, over its ground, or home. It creeps up on people, and runs from a hunter who has missed it.

/** From when to when each kind sleeps. The cat hunts at dusk and dawn; others sleep at night. */
const SLEEPS: Record<string, [from: number, to: number]> = { cragcat: [9, 16] }, AT_NIGHT: [number, number] = [22, 5];
/** How far from its den a beast ranges, how long it stays at its food, and how long it runs. */
const RANGE = 14, STAYS = [120, 500] as const, RUNS = 90;
/** How close somebody has to come to wake it. */
const WAKES = 4;

export function mood(a: Creature, m: Creature['mood'] | null): void { if (m !== 'feeding') delete a.food; if (m) a.mood = m; else delete a.mood; }
/** It has been shot at and runs for it. */
export function bolt(s: WorldState, a: Creature): void { mood(a, 'fleeing'); a.until = s.tick + RUNS; delete a.to; }

const asleepAt = (species: string, hour: number): boolean => { const [from, to] = own(SLEEPS, species) ?? AT_NIGHT; return from < to ? hour >= from && hour < to : hour >= from || hour < to; };
const round = (p: Pos): Pos[] => [{ x: p.x, y: p.y - 1 }, { x: p.x + 1, y: p.y }, { x: p.x, y: p.y + 1 }, { x: p.x - 1, y: p.y }];
/** Which way somebody looks. Whoever is at work outdoors is turned sideways to it, as they are drawn: nothing that stands to their left or right escapes them. */
export function gazeOf(s: WorldState, c: Character): string {
  const a = c.status === 'awake' && c.current?.phase === 'doing' ? c.current.action : undefined, n = a?.type === 'gather' ? own(s.nodes, a.targetId) : undefined; if (!n) return c.facing;
  const { x, y } = n.pos, r = n.kind === 'field' ? fieldRect(n.pos) : { x, y, w: 1, h: 1 }, to = Math.max(r.x, Math.min(r.x + r.w - 1, c.pos.x));
  // On top of what they pick they are drawn to the left of it.
  if (n.kind !== 'field' && c.pos.x === x && c.pos.y === y) return s.surer ? 'right' : c.facing;
  return ['tree', 'rock', 'ore_vein'].includes(n.kind) ? (c.pos.x < x ? 'right' : 'left') : c.pos.x > to ? 'left' : 'right';
}
/** Whether they pick something with somebody else on the same tile. Then they are drawn on one side of it or the other, as there is room. */
const inCompany = (s: WorldState, c: Character): boolean => { const a = c.status === 'awake' && c.current?.phase === 'doing' ? c.current.action : undefined, n = a?.type === 'gather' ? own(s.nodes, a.targetId) : undefined; return !!n && n.kind !== 'field' && same(n.pos, c.pos) && Object.values(s.characters).some(o => o !== c && same(o.pos, c.pos)); };
const same = (p: Pos, q: Pos): boolean => p.x === q.x && p.y === q.y;
/** Whether somebody is turned towards it. */
const looksAt = (c: { pos: Pos; facing: string }, p: Pos): boolean => { const dx = p.x - c.pos.x, dy = p.y - c.pos.y; return Math.abs(dx) >= Math.abs(dy) ? c.facing === (dx < 0 ? 'left' : 'right') : c.facing === (dy < 0 ? 'up' : 'down'); };

export function prowl(s: WorldState, a: Creature): void {
  const habitat = own(s.rules.species, a.species)?.habitat, land = (p: Pos): boolean => s.terrain[p.y * s.width + p.x] === habitat, here = land(a.pos);
  const open = round(a.pos).filter(p => isWalkable(s, p) && (!here || land(p)) && !nearHouses(s, p));
  const go = (rank: (p: Pos) => number, better = true): boolean => {
    const to = [...open].sort((p, q) => rank(p) - rank(q))[0]; if (!to || (better && rank(to) >= rank(a.pos))) return false;
    a.pos = to; return true;
  };
  a.den ??= { ...a.pos };
  if (a.mood === 'fleeing') {
    if (s.tick >= (a.until ?? 0)) { mood(a, null); delete a.until; return; }
    const from = Object.values(s.characters).filter(c => c.status === 'awake').sort((c, d) => distance(a.pos, tile(c.pos)) - distance(a.pos, tile(d.pos)))[0]; if (from) go(p => -distance(p, tile(from.pos))); return;
  }
  // Creeping up: still as a stone while they look its way, and never past the last leap.
  const prey = preyOf(s, a); if (prey && (a.mood !== 'asleep' || distance(a.pos, tile(prey.pos)) <= WAKES)) {
    mood(a, 'stalking'); delete a.to; delete a.until; const off = (p: Pos): number => Math.abs(distance(p, tile(prey.pos)) - SPEAR);
    if (off(a.pos) > 0 && !(s.sharper ? looksAt({ pos: prey.pos, facing: gazeOf(s, prey) }, a.pos) || (!!s.eitherSide && inCompany(s, prey) && looksAt({ pos: prey.pos, facing: 'left' }, a.pos)) : looksAt(prey, a.pos) && next(s.rng) < 0.6)) go(off); return;
  }
  if (a.mood === 'stalking' || a.mood === 'bay') mood(a, null);
  const sleepy = asleepAt(a.species, hourOf(s.tick)) || (a.calmUntil ?? 0) > s.tick;
  if (sleepy) { if (distance(a.pos, tile(a.den)) === 0) return mood(a, 'asleep'); a.to = { ...a.den }; } else if (a.mood === 'asleep') mood(a, null);
  if (!sleepy && a.until !== undefined) { if (s.tick < a.until) return; delete a.until; mood(a, null); }
  if (!a.to) a.to = somewhere(s, a, land);
  // An easy walk, a step and a breath.
  if ((s.tick / 5) % 2 !== 0) return;
  const to = tile(a.to); if (distance(a.pos, to) > 1 && go(p => distance(p, to))) return;
  // It is there, or something is in the way.
  if (sleepy) { a.den = { ...a.pos }; delete a.to; return mood(a, 'asleep'); }
  if (!s.sharper) { delete a.to; a.until = s.tick + int(s.rng, ...STAYS); return mood(a, 'feeding'); }
  // One meal a day, and only of what grows right beside it. Elsewhere it stops to look about.
  delete a.to; a.until = s.tick + int(s.rng, ...STAYS); const eats = own(s.rules.species, a.species)?.eats, day = dayOf(s.tick);
  const food = a.ate === day ? undefined : Object.values(s.nodes).find(n => n.amount > 0 && own(s.rules.nodes, n.kind)?.item === eats && distance(a.pos, tile(n.pos)) <= 1); if (!food) return mood(a, null);
  a.ate = day; food.amount--; leaveBare(s, food); mood(a, 'feeding'); a.food = { ...food.pos };
}
/** Where to next: mostly to what it eats, and else to some other part of its ground. */
function somewhere(s: WorldState, a: Creature, land: (p: Pos) => boolean): Pos {
  const eats = own(s.rules.species, a.species)?.eats, den = tile(a.den!);
  const food = next(s.rng) < (!s.sharper ? 0.6 : a.ate === dayOf(s.tick) ? 0.2 : 0.8) ? Object.values(s.nodes).filter(n => n.amount > 0 && own(s.rules.nodes, n.kind)?.item === eats && distance(n.pos, den) <= RANGE && !nearHouses(s, n.pos)).map(n => n.pos) : []; if (food.length > 0) return { ...pick(s.rng, food) };
  for (let i = 0; i < 12; i++) { const p = { x: a.den!.x + int(s.rng, -RANGE, RANGE), y: a.den!.y + int(s.rng, -RANGE, RANGE) }; if (p.x >= 0 && p.y >= 0 && p.x < s.width && p.y < s.height && land(p) && isWalkable(s, p) && !nearHouses(s, p)) return p; }
  return { ...a.den! };
}
