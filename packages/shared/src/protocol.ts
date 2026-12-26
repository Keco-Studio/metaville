import { z } from 'zod';
import type { Disaster, Law, Season, Weather } from './laws';
import type { Look } from './rules';
import type { Building, Character, Creature, Id, Pile, ResourceNode, Terrain, WorldEvent } from './world';

/** What everyone can see of a character. */
export type CharacterView = Pick<Character, 'id' | 'name' | 'look' | 'pos' | 'facing' | 'status' | 'driver' | 'job' | 'thought'> & { doing: string };

/** Whom the town's camera is on, and one line on why. */
export type Scene = { id: Id; caption: string };

export type ServerMessage =
  /** Everything, on connecting. */
  | {
    t: 'world'; tick: number; width: number; height: number; terrain: Terrain[]; sizes: Record<string, { name: string; w: number; h: number; look?: Look }>;
    /** How to draw plants and creatures that were invented later. */
    looks: { nodes: Record<string, Look>; species: Record<string, Look> };
    buildings: Building[]; nodes: ResourceNode[]; characters: CharacterView[]; creatures: Creature[]; piles: Pile[]; events: WorldEvent[];
  }
  /** Those that changed since the last frame. */
  | { t: 'frame'; tick: number; characters: CharacterView[]; creatures: Creature[] }
  /** Full lists, at most once a second. */
  | { t: 'things'; nodes: ResourceNode[]; buildings: Building[]; piles: Pile[] }
  | { t: 'events'; events: WorldEvent[] }
  /** On connecting, and when any of it changes. */
  | { t: 'laws'; laws: Law[]; weather: Weather; season: Season; disasters: Disaster[] }
  /** On connecting, and when it changes. */
  | { t: 'scene'; scene: Scene }
  /** Every second while the world stands still, and once when it goes on. */
  | { t: 'paused'; paused: boolean }
  /** Once a second for the character being followed. */
  | { t: 'detail'; character: Character };

export const ClientMessageSchema = z.strictObject({ t: z.literal('follow'), id: z.string().min(1).max(40).nullable() });
export type ClientMessage = z.infer<typeof ClientMessageSchema>;
