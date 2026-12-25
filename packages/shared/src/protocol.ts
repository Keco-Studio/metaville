import { z } from 'zod';
import type { Building, Character, Creature, Pile, ResourceNode, Terrain, WorldEvent } from './world';

/** What everyone can see of a character. */
export type CharacterView = Pick<Character, 'id' | 'name' | 'look' | 'pos' | 'facing' | 'status' | 'driver' | 'job' | 'thought'> & { doing: string };

export type ServerMessage =
  /** Everything, on connecting. */
  | {
    t: 'world'; tick: number; width: number; height: number; terrain: Terrain[]; sizes: Record<string, { name: string; w: number; h: number }>;
    buildings: Building[]; nodes: ResourceNode[]; characters: CharacterView[]; creatures: Creature[]; piles: Pile[]; events: WorldEvent[];
  }
  /** Those that changed since the last frame. */
  | { t: 'frame'; tick: number; characters: CharacterView[]; creatures: Creature[] }
  /** Full lists, at most once a second. */
  | { t: 'things'; nodes: ResourceNode[]; buildings: Building[]; piles: Pile[] }
  | { t: 'events'; events: WorldEvent[] }
  /** Once a second for the character being followed. */
  | { t: 'detail'; character: Character };

export const ClientMessageSchema = z.strictObject({ t: z.literal('follow'), id: z.string().min(1).max(40).nullable() });
export type ClientMessage = z.infer<typeof ClientMessageSchema>;
