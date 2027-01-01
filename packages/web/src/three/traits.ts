import type { CharacterView } from '@metaville/shared';
import { hash, seedOf } from '../noise';

const SKINS = ['#fac79e', '#eeb284', '#d79a6c', '#b67b56', '#8f5c4c'];
const EYES = ['#5a9a5a', '#5b86d6', '#a8713c', '#8a62c8', '#c0843c', '#4aa0a0'];
const CUTS = ['long', 'short', 'bob', 'braid', 'bun', 'short'] as const;

/** Saved residents keep the same features across visits and changes of trade. */
export function outfit(c: Pick<CharacterView, 'id' | 'name' | 'hurt'>) {
  // A visitor can be previewed before the server assigns their id.
  const seed = seedOf(c.name + (c.id.startsWith('j') ? '' : c.id));
  const n = (k: number) => hash(k, 3, seed);
  const pick = <T>(k: number, choices: readonly T[]) => choices[Math.floor(n(k) * choices.length)]!;
  const style = pick(1, CUTS);
  return {
    seed,
    style,
    curl: n(2) < 0.25,
    beard: style === 'short' && n(3) < 0.4,
    part: pick(4, [-3, 3, -1]),
    skin: pick(5, SKINS),
    eye: pick(6, EYES),
    hurt: !!c.hurt,
  };
}
