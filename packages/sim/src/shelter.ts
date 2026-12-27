import { hourOf, own, type Action, type Building, type Character, type Pos, type WorldState } from '@metaville/shared';
import { usable } from './kinds';
import { distance, footprint, isWalkable } from './path';
import { int, pick } from './rng';

export const isWet = (s: WorldState): boolean => ['rain', 'storm', 'snow'].includes(s.weather.kind);

/** Where someone may sit out the weather: their own home, and any inn. */
const roofs = (s: WorldState, ch: Character): Building[] => {
  const home = own(s.buildings, ch.homeId);
  return [...(home ? [home] : []), ...Object.values(s.buildings).filter(b => b.kind === 'inn' && b !== home && usable(s, b))];
};

/** After work and before dark, when people sit together at the inn. */
const isEvening = (s: WorldState): boolean => { const h = hourOf(s.tick); return h >= 17 && h < 21; };
const PLACES = 4;
const at = (s: WorldState, p: Pos, b: Building): boolean => distance(p, footprint(s.rules, b)) <= 1;
/** Whether an inn is full without them, counting whoever is on the way there and not whoever is on the way out. A home always has room. */
function full(s: WorldState, ch: Character, b: Building): boolean {
  if (b.kind !== 'inn') return false;
  const bound = (c: Character): Pos => [c.current?.action, ...c.plan].reduce<Pos>((p, a) => (a?.type === 'move' ? a.to : p), c.pos);
  return Object.values(s.characters).filter(c => c.id !== ch.id && c.status === 'awake' && at(s, bound(c), b)).length >= PLACES;
}

/** Whoever stands there of an evening is in the inn, so nobody goes there only for a stroll. */
export const atInn = (s: WorldState, p: Pos): boolean => isEvening(s) && Object.values(s.buildings).some(b => b.kind === 'inn' && at(s, p, b));

/** The building someone is resting, thinking or having a bite in: until the rain or snow is over, or of an evening at the inn. */
export const shelterOf = (s: WorldState, ch: Character): Building | undefined =>
  (isWet(s) || isEvening(s)) && ch.status === 'awake' && !ch.lodged && (ch.current ? ch.current.phase === 'doing' && ['wait', 'eat'].includes(ch.current.action.type) : ch.plan.length === 0)
    ? roofs(s, ch).find(b => at(s, ch.pos, b) && (isWet(s) || b.kind === 'inn')) : undefined;

/** Habit: with nothing to do in wet weather, go in, and look out again after a while. */
export function shelter(s: WorldState, ch: Character): Action[] | null {
  if (!isWet(s)) return null;
  const wait: Action = { type: 'wait', ticks: int(s.rng, 100, 250) }, all = roofs(s, ch).filter(b => !full(s, ch, b));
  if (all.length === 0) return null;
  if (all.some(b => at(s, ch.pos, b))) return [wait];
  return goIn(s, pick(s.rng, all), wait);
}

/** Habit: over to the inn after work, if there is a place left, and home or about again later on. */
export function evening(s: WorldState, ch: Character): Action[] | null {
  if (!isEvening(s)) return null;
  const wait: Action = { type: 'wait', ticks: int(s.rng, 100, 250) }, inns = roofs(s, ch).filter(b => b.kind === 'inn'), here = inns.find(b => at(s, ch.pos, b));
  if (here) return int(s.rng, 1, 6) > 1 ? [wait] : null;
  const free = inns.filter(b => !full(s, ch, b));
  return free.length > 0 && int(s.rng, 1, 2) === 1 ? goIn(s, pick(s.rng, free), wait) : null;
}

function goIn(s: WorldState, b: Building, wait: Action): Action[] | null {
  const r = footprint(s.rules, b), free: Pos[] = [];
  for (let x = r.x; x < r.x + r.w; x++) { const p = { x, y: r.y + r.h }; if (isWalkable(s, p)) free.push(p); }
  return free.length > 0 ? [{ type: 'move', to: pick(s.rng, free) }, wait] : null;
}
