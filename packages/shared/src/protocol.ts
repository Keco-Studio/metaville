import { ActionSchema, type Action } from './actions';
import { z } from 'zod';
import type { Disaster, Law, Season, Weather } from './laws';
import type { Look } from './rules';
/** A building as it is shown: what it has for sale, and whether somebody is there to sell it. */
export type Place = Building & { sale?: { wares: string; open: boolean }; /** In a shop that is somebody's own: all that can be bought there, and nothing else. Empty while nothing is for sale. */ goods?: { item: string; qty: number }[]; /** What lies on the counters of a market, the most of it first. In a workplace: what is there of the things made in it and what they are made of. */ stock?: { item: string; qty: number }[] };
import type { AreaUse, Building, Character, Creature, Id, Pile, ResourceNode, Terrain, WorldEvent } from './world';

/** What everyone can see of a character. */
export type CharacterView = Pick<Character, 'id' | 'name' | 'look' | 'pos' | 'facing' | 'status' | 'driver' | 'job' | 'thought'> & { visiting?: true; /** The shop or market they buy or fetch something at, or are about to. */ buys?: Id; /** What they have their hands on: a tile, the wall of a building, or a beast. */ works?: { x: number; y: number; /** What grows there, by itself. */ node?: Id } | { building: Id; /** The flowers before it, not its wall. */ flowers?: true } | { creature: Id }; /** The things left on the ground that they are picking up just now. */ takes?: Id; /** They are playing the flute. */ plays?: true; /** They carry wild flowers home. */ posy?: true; /** They keep a shop or the stall, and turn to those who come. */ serves?: Id; /** They have come to look at something, and stand turned to it. */ gazes?: true; /** They are skipping pebbles on the water before them. */ skips?: true; /** They are bowling at skittles, which stand to the right of them. */ bowls?: true; /** Somebody has stopped on the lane, so that nothing is thrown for now. */ laneHeld?: true; /** Whom they are speaking with at this moment, or listening to. */ talks?: Id; doing: string; /** The building they are asleep or at work in. */ indoors?: Id; /** The hut before which they cook over the fire. */ atFire?: Id; /** The tree they cut from behind or from its side, where it may hide them. The side is where they stand, absent right behind it. */ felling?: { tree: Id; /** A rock or a vein, which is wider than a trunk. */ rock?: true; side?: 'left' | 'right' }; /** They gather with bare hands what others have a tool for. */ bare?: true; /** What they are making, and whether that has just begun, is under way or is nearly done. */ making?: { item: Id; part: 0 | 1 | 2 }; ill?: true; /** Wounded, and bandaged for it. */ hurt?: true };

/** What anyone may know of someone they follow. Named one by one, so that anything added to a character later stays private until someone decides otherwise. */
export type PublicCharacter = Pick<Character, 'id' | 'name' | 'job' | 'driver' | 'status' | 'needs' | 'items' | 'coins' | 'skills' | 'goals' | 'thought'> & { /** What they are like, in a sentence. */ personality?: string; ill?: true; hurt?: true };
export type Detail = {
  character: PublicCharacter;
  /** What they mean to do after what they are doing, such as "buy bread". */
  plan: string[];
  /** What is paid for and waits for them to come: they ordered it, or the town bought it for them. */
  waiting?: { item: Id; qty: number; /** In which kind of place. */ at: string; gift?: true }[];
  feelings: { name: string; how: string }[];
  /** Their own words about their last days, oldest first. */
  diary: string[];
  /** The latest things that happened to them, oldest first. */
  past: WorldEvent[];
};

/** Whom the town's camera is on, and one line on why. */
export type Scene = { id: Id; caption: string };

export type Direction = Character['facing'];
export type Option = {
  group: 'here' | 'people' | 'market' | 'bag' | 'town';
  label: string; action: Action; why?: string;
  /** Item shown on an illustrated action, derived from the live recipe, resource or offer. */
  product?: string;
  /** The only numbers that the law allows, where it does not allow them all. */
  lots?: number[];
  /** What is still to be filled in, or that it is asked once more. */
  needs?: 'text' | 'qty' | 'price' | 'trade' | 'wage' | 'site' | 'sure';
};
export type ControlStatus = {
  t: 'control'; state: 'yours' | 'ended' | 'elsewhere' | 'free'; id?: Id; /** To come back with after the line was lost. */ lease?: string; /** Milliseconds until control ends without input. Not a time of day: clocks differ. */ idleIn?: number; message?: string;
};
export type Dashboard = {
  t: 'options'; options: Option[]; items: string[]; bag: Record<string, number>; coins: number;
  needs: Character['needs']; doing: string; remaining: number; idleIn: number;
};
export type AreaView = { use: AreaUse; x: number; y: number; w: number; h: number; why: string; against: number };
/** Tiles by number: those that are paved, and those where stones are still to be laid, or lie loose. */
export type RoadView = { laid: number[]; coming: number[]; worn?: number[] };
export type ServerMessage =
  | ControlStatus | Dashboard | { t: 'feedback'; message: string }
  /** Everything, on connecting. */
  | {
    t: 'world';
    /** Names this course of events. It changes when the world is taken back. */
    world: string;
    tick: number; width: number; height: number; terrain: Terrain[]; sizes: Record<string, { name: string; w: number; h: number; look?: Look }>;
    /** How to draw plants and creatures that were invented later. */
    looks: { nodes: Record<string, Look>; species: Record<string, Look> };
    season: Season;
    /** Disasters of the last day, whose traces can still be seen. */
    scars: { kind: Disaster['kind']; tick: number }[];
    buildings: Place[]; nodes: ResourceNode[]; characters: CharacterView[]; creatures: Creature[]; piles: Pile[]; road?: RoadView; events: WorldEvent[];
  }
  /** Those that changed since the last frame. */
  | { t: 'frame'; tick: number; characters: CharacterView[]; creatures: Creature[] }
  /** Someone has left town for good. */
  | { t: 'gone'; id: Id }
  /** Something they said or thought is not to be shown any more. */
  | { t: 'hidden'; id: Id; tick: number; what: 'talked' | 'petitioned' | 'thought' }
  /** Full lists, at most once a second. */
  | { t: 'things'; nodes: ResourceNode[]; buildings: Place[]; piles: Pile[]; road?: RoadView }
  | { t: 'events'; events: WorldEvent[] }
  /** On connecting, and when any of it changes. */
  | { t: 'laws'; laws: Law[]; weather: Weather; season: Season; disasters: Disaster[]; /** Who decides for the town, and how many want whom. */ offices?: { name: string; holders: Id[]; until: number; votes: [Id, number][] }[]; /** Ground set aside, and how many speak against it. */ areas?: AreaView[] }
  /** On connecting, and when it changes. */
  | { t: 'scene'; scene: Scene }
  /** Every second while the world stands still, and once when it goes on. */
  | { t: 'paused'; paused: boolean }
  /** Once a second for the character being followed. */
  | ({ t: 'detail' } & Detail);

export const ClientMessageSchema = z.discriminatedUnion('t', [
  z.strictObject({ t: z.literal('follow'), id: z.string().min(1).max(40).nullable() }),
  z.strictObject({ t: z.literal('take'), resume: z.string().max(64).optional() }),
  z.strictObject({ t: z.literal('release') }),
  z.strictObject({ t: z.literal('walk'), dir: z.enum(['up', 'down', 'left', 'right']).nullable() }),
  z.strictObject({ t: z.literal('act'), action: ActionSchema }),
]);
export type ClientMessage = z.infer<typeof ClientMessageSchema>;
