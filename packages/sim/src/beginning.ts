import type { WorldState } from '@metaville/shared';
import { createWorld as layOut } from './worldgen';

/** The land and its people, and for those who begin with nothing one more dish: a pie gives the farmer, the miller, the forager and the baker a share in what is spent on proper food. */
export function createWorld(...of: Parameters<typeof layOut>): WorldState {
  const s = layOut(...of);
  if (of[2] !== 'wild') return s;
  s.rules.items.pie = { ...s.rules.items.bread!, name: 'Pie', feeds: 40 };
  s.rules.recipes.pie = { in: { flour: 1, berries: 2 }, out: 'pie', qty: 2, building: 'bakery', ticks: 400, skill: 'baking' };
  // A word takes five seconds, so that whoever watches can see it.
  s.rules.actions.talk = { ...s.rules.actions.talk, ticks: 25 };
  return s;
}
