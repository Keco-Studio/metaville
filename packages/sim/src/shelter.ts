import { own, type Action, type Building, type Character, type Pos, type WorldState } from '@metaville/shared';
import { usable } from './kinds';
import { distance, footprint, isWalkable } from './path';
import { int, pick } from './rng';

export const isWet = (s: WorldState): boolean => ['rain', 'storm', 'snow'].includes(s.weather.kind);

/** Where someone may sit out the weather: their own home, and any inn. */
const roofs = (s: WorldState, ch: Character): Building[] => {
  const home = own(s.buildings, ch.homeId);
  return [...(home ? [home] : []), ...Object.values(s.buildings).filter(b => b.kind === 'inn' && b !== home && usable(s, b))];
};
const roofBy = (s: WorldState, ch: Character): Building | undefined => roofs(s, ch).find(b => distance(ch.pos, footprint(s.rules, b)) <= 1);

/** The building someone is in until the rain or snow is over, resting or having a bite. */
export const shelterOf = (s: WorldState, ch: Character): Building | undefined =>
  isWet(s) && ch.status === 'awake' && !ch.lodged && ch.current?.phase === 'doing' && ['wait', 'eat'].includes(ch.current.action.type) ? roofBy(s, ch) : undefined;

/** Habit: with nothing to do in wet weather, go in, and look out again after a while. */
export function shelter(s: WorldState, ch: Character): Action[] | null {
  if (!isWet(s)) return null;
  const wait: Action = { type: 'wait', ticks: int(s.rng, 100, 250) }, all = roofs(s, ch);
  if (all.length === 0) return null;
  if (roofBy(s, ch)) return [wait];
  const r = footprint(s.rules, pick(s.rng, all)), free: Pos[] = [];
  for (let x = r.x; x < r.x + r.w; x++) { const p = { x, y: r.y + r.h }; if (isWalkable(s, p)) free.push(p); }
  return free.length > 0 ? [{ type: 'move', to: pick(s.rng, free) }, wait] : null;
}
