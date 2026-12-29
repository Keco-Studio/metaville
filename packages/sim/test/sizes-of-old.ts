import type { WorldState } from '@metaville/shared';
import { defaultRules } from '../src/defaultRules';

/** Gives a wild town the smaller buildings of the settled one, for a test in which people and houses stand at places written down for those. */
export function smaller(s: WorldState): WorldState { for (const [kind, { w, h }] of Object.entries(defaultRules().buildings)) Object.assign(s.rules.buildings[kind]!, { w, h }); return s; }
