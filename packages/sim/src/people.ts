import type { WorldState } from '@metaville/shared';
import { RESIDENTS } from './residents';
import { int, pick } from './rng';

export const NAMES = [
  'Alba', 'Ansel', 'Aya', 'Bela', 'Bryn', 'Calla', 'Cato', 'Cleo', 'Dara', 'Deniz', 'Edan', 'Elin',
  'Ember', 'Enzo', 'Esme', 'Finn', 'Flora', 'Gale', 'Hana', 'Hugo', 'Ilya', 'Imani', 'Iris', 'Jasper',
  'Jo', 'Jun', 'Kai', 'Kira', 'Lark', 'Leif', 'Lin', 'Luca', 'Mae', 'Malik', 'Moss', 'Nadia',
  'Nico', 'Nola', 'Olive', 'Otis', 'Pax', 'Quinn', 'Rafi', 'Reed', 'Remi', 'Rosa', 'Rowan', 'Rune',
  'Sage', 'Samir', 'Sol', 'Sorrel', 'Tala', 'Theo', 'Uma', 'Vale', 'Vera', 'Will', 'Yara', 'Zuri',
];
const WISHES = [
  'Keep a spare meal ready for anyone passing through', 'Become the first person neighbours ask for help',
  'Save a hundred coins before buying anything for comfort', 'Find a neighbour to work alongside on a building',
  'Find a reliable trading partner', 'Convince a neighbour to teach me a second trade',
];

/** Keep the original cast for the reference seed. For other towns retain the trade-specific
 * ambitions and rewrite rivalries together so nobody pursues a stranger from another village. */
export function founders(s: WorldState, seed: number): void {
  if (seed === 1) return;
  const rng = { s: seed ^ 0x412fe }, names = [...NAMES], traits = RESIDENTS.map(r => r.personality);
  const people = Object.values(s.characters), renamed = new Map<string, string>();
  for (const c of people) {
    const [name] = names.splice(int(rng, 0, names.length - 1), 1);
    renamed.set(c.name, name!);
    c.name = name!;
    // The colour a villager wears belongs to that person, independent of their trade.
    c.look.shirt = pick(rng, ['#a34f42', '#448199', '#9160a0', '#d09332', '#388873', '#ad5279', '#5a6e97', '#71873c']);
    c.personality = traits.splice(int(rng, 0, traits.length - 1), 1)[0]!;
  }
  for (const c of people) {
    c.goals = c.goals.map(g => g.replace(/\b[A-Z][a-z]+\b/g, word => renamed.get(word) ?? word));
    if (int(rng, 0, 1)) c.goals[1] = pick(rng, WISHES);
  }
}
