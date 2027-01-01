import { own } from './own';
import type { Disaster, Law, Season, Weather } from './laws';
import type { Action, ActionError } from './actions';
import type { RuleSet } from './rules';

/** Always prefixed: c1 resident, j1 someone who was sent in (never used twice), b1 building, n1 node, a1 creature, o1 offer, p1 proposal, g1 pile. */
export type Id = string;
export type Pos = { x: number; y: number };
export type Driver = 'ai' | 'human' | 'routine';
export const TERRAINS = ['grass', 'tall_grass', 'path', 'water', 'forest', 'hill', 'soil', 'wall'] as const;
export type Terrain = (typeof TERRAINS)[number];
export type Stack = { item: string; qty: number; bornDay: number; wear: number };
/** Each 0 to 100, where 100 is best. */
export type Needs = { fed: number; energy: number; health: number };

export type Character = {
  id: Id;
  name: string;
  look: { hair: string; shirt: string };
  personality: string;
  goals: string[];
  /** What they last said to themselves, for everyone to read. Empty if nothing yet. */
  thought: string;
  job: string;
  /** They took up this trade later in life: the name alone proves nothing, and they have to learn it. When that was, and what the town was short of. */ late?: { at: number; for: string };
  homeId: Id | null;
  pos: Pos;
  facing: 'up' | 'down' | 'left' | 'right';
  needs: Needs;
  items: Stack[];
  coins: number;
  /** What they last asked for each thing they sell; it drifts with how well it sold. */
  asking: Record<string, number>;
  /** The day each price was last raised after selling out. */
  raised?: Record<string, number>;
  skills: Record<string, number>;
  /** They were only passing the time with what they did last. */
  idle?: true;
  /** The order for which they are out fetching something. */
  errand?: Id;
  /** They carry a clump of wild flowers, to be planted at home. */
  posy?: true;
  /** What they last went to look at, and when. */
  saw?: { id: Id; tick: number };
  /** They have a flute, good for this many tunes. */
  flute?: number;
  /** They have a set of skittles, good for this many games. */
  skittles?: number;
  /** Steps of building they did with their own hands. */
  built?: number;
  relationships: Record<Id, number>;
  /** When those who live by habit last had a word with each other. */ spoke?: Record<Id, number>;
  /** The last day on which one of them bought something from the other. */ dealt?: Record<Id, number>;
  status: 'awake' | 'asleep' | 'collapsed';
  driver: Driver;
  plan: Action[];
  current: ActiveAction | null;
  lastError: ActionError | null;
  /** What failed lately, and the tick from which habit may try it again. */
  avoid: Record<string, number>;
  /** Put to bed at the inn until their owner wakes them. They neither act nor go hungry. */
  lodged: boolean;
  /** Sent in by someone, rather than born here. */
  joined: boolean;
  /** A traveller on a short visit, with no account or claim on a house. */
  visit?: { until: number; gate: Pos; greeted: boolean };
  /** Has a cold until this tick, or until they take medicine. */
  illUntil?: number;
  /** Wounded by a beast until this tick, or until they take medicine. */
  hurtUntil?: number;
  /** What has gone badly for them, and how often: their only reasons to build. */
  troubles?: Record<string, number>;
  /** The food they ate last. A change does them more good. */
  ate?: string;
};
export type ActiveAction = { action: Action; path: Pos[]; phase: 'walking' | 'doing'; ticksLeft: number; repaths: number;
  /** For so long the game has waited for the lane to be clear. */
  held?: number;
  /** The agreed job being done, for hired work. Set by the engine when the work begins. */
  agreementId?: Id;
  /** Where they set out from, while the ways people go are counted. */
  from?: Pos;
  /** Begun before food was made at home: it is finished where it was begun. */
  anywhere?: true;
  /** Somebody else has taken the last of it: they come away with nothing, even if more grows in that very moment. */
  bare?: true;
};

/** Which pieces stand in a home. Towns saved before pieces had a date know only how many, and they came in order. */
export const piecesOf = (b: Pick<Building, 'comfort' | 'pieces'>): number[] => (b.pieces ? Object.keys(b.pieces).map(Number).sort((x, y) => x - y) : Array.from({ length: b.comfort ?? 0 }, (_, i) => i));
/** ownerId null means public. */
export type Building = { id: Id; kind: string; pos: Pos; ownerId: Id | null; condition: number; /** How many pieces of furniture beyond the plainest there are, in a home. */ comfort?: number; /** Which ones, and the tick each was put up: -1 if nobody knows. */ pieces?: Record<string, number>; /** A log burns here until this tick. */ fire?: number;
  /** The bed they have dug beside a house: 1 dug, 2 sown, 3 green, 4 in full growth, and when it was last worked in. */ garden?: { step: number; at: Pos; tick: number };
  /** The clumps of flowers before the house, and when they were last seen to. */ flowers?: { n: number; tick: number };
  /** The snowman beside the house, and how far it has got. */ snowman?: { step: number; at: Pos };
  /** Still being built: how many steps are done, and what has been brought. Gone once it is finished. */ site?: { step: number; has: Record<string, number>; /** The builder who was asked to raise it. */ builder?: Id; /** Who has brought something for it. */ hands?: Id[] };
  /** The ground it takes up, where the laws have since given its kind another size: what stands stays as it was built. */ size?: { w: number; h: number };
  /** How far a house has been built on: 1 with an upper floor, 2 larger as well. The page is told 0 for one as it was built. And how many steps of the next stage are done. */ grade?: 0 | 1 | 2; works?: number;
  /** Where its corner lay before it grew: what it looks like goes by that. */ first?: Pos;
  /** What made somebody begin it. */ why?: string;
  /** When something was last made in it. */ used?: number;
  /** Built for everyone, at the word of whoever decides for the town. */ forTown?: true };
/** The tiles a building takes up, going by a table of kinds. */
export const sizeOf = (kinds: Record<string, { w: number; h: number }>, b: Pick<Building, 'kind' | 'size'>): { w: number; h: number } => { const { w, h } = b.size ?? own(kinds, b.kind) ?? { w: 1, h: 1 }; return { w, h }; };
export type ResourceNode = { id: Id; kind: string; pos: Pos; amount: number; ownerId: Id | null; /** A plot that is still grass, or dug and not sown. Nothing grows there yet. */ tilled?: 'grass' | 'dug' };
export type Creature = { id: Id; species: string; pos: Pos; ownerId: Id | null; /** A beast that has just struck keeps its distance until this tick. */ calmUntil?: number;
  /** Where a beast sleeps, where it is going, and until when it stays at what it does. */ den?: Pos; to?: Pos; until?: number; /** The day of its last meal, and where it is having it. */ ate?: number; food?: Pos;
  /** What a beast is about. Left out while it only walks. */ mood?: 'asleep' | 'feeding' | 'stalking' | 'bay' | 'fleeing' };
/** `day` is when it was dropped. */
export type Pile = { id: Id; pos: Pos; items: Stack[]; day: number };
export type Offer = {
  id: Id; by: Id; /** Kept: it has been paid for, and waits at that counter until they come for it. They ordered it, or the town bought it for them. */ side: 'sell' | 'buy' | 'kept'; item: string; qty: number; unitPrice: number;
  items: Stack[]; coins: number; postedTick: number; expiresTick: number;
  /** How many have gone already. */
  sold?: number;
  /** The building it is sold in. Older offers are at the market. */
  shop?: Id;
  /** The town has paid for it. */
  gift?: true;
};
export type Bundle = { item: string | null; qty: number; coins: number };
export type Proposal = {
  id: Id; kind: 'trade' | 'work'; from: Id; to: Id; give: Bundle; want: Bundle;
  items: Stack[]; coins: number; expiresTick: number;
  /** The building that the coins are offered for. */
  place?: Id;
  /** The work that was agreed on, and where: something to make, nothing but selling (null), or, without either, a field. */
  job?: { at: Id; recipe?: string | null };
};
export type Sale = { tick: number; item: string; qty: number; unitPrice: number };

/** Who holds an office, until when, and whom people want in it. */
export type OfficeState = { holders: Id[]; until: number; votes: Record<Id, Id> };

/** What ground can be set aside for. */
export const AREA_USES = ['square', 'homes', 'works', 'farms'] as const;
export type AreaUse = (typeof AREA_USES)[number];
export const AREA_NAMES: Record<AreaUse, string> = { square: 'the town square', homes: 'homes', works: 'workshops', farms: 'fields' };
/** Ground set aside for one use, why, by whom, and who speaks against it. */
export type Area = { x: number; y: number; w: number; h: number; by: Id; why: string; against: Id[] };
export type TownPlan = { areas: Partial<Record<AreaUse, Area>>; /** What the town would not have, and until when it is not marked out again. */ rest?: Partial<Record<AreaUse, number>> };

/** A way somebody went to work or to trade, and did so there. */
export type Journey = { by: Id; from: Pos; to: Pos; tick: number; /** It was to buy, sell or trade. */ trade?: true };
/** A road being laid: the tiles still to come, out of how many, to which building, why, at whose word, and who speaks against it. */
export type RoadWork = { to: Id; tiles: Pos[]; of: number; by: Id; why: string; against: Id[] };
/** The tiles people have paved, by number. Older paths are not among them. */
export type Roads = { laid: number[]; going?: RoadWork; /** How many steps have gone over each since it was laid. */ steps?: Record<string, number>; /** Those worn through, to be laid again. */ worn?: number[]; /** Until when the town will hear of no other. */ rest?: number };

export type WorldState = {
  schema: 1;
  /** Only the local Willowbrook map has a playable village square. */
  willow?: import('./willow/orders').WillowWorld;
  tick: number;
  rng: { s: number };
  nextId: number;
  width: number;
  height: number;
  /** index = y * width + x */
  terrain: Terrain[];
  /** Absent when replaying old saves from before travellers. */
  travel?: true;
  /** Fine furniture is made of its own things. Absent in settled towns, and when replaying saves from when every piece cost the same planks. */
  ownParts?: true;
  /** Food that takes no workshop is made over the fire at home. Absent in settled towns, and when replaying saves from when it was made anywhere. */
  homeFires?: true;
  /** Nobody sets out who cannot pay for the way and for what they go there to do. Absent when replaying saves from when people walked until their coins ran out. */
  sureTrips?: true;
  /** Nobody who goes by habit begins another piece of work after nightfall. */
  byDaylight?: true;
  /** Nobody makes by hand, to sell, more than there is room for on the board. Absent when replaying saves from when only the price was looked at. */
  roomFirst?: true;
  /** Whoever gathers where somebody else has just taken the last of it stops there. Absent when replaying saves from when they went on to the end. */
  leaveBare?: true;
  /** Gardens are dug by those who live there. Absent when replaying saves from when the page drew one beside most houses. */
  ownGardens?: true;
  /** Whoever waits for an answer when it rains does so under a roof close by. */
  dryWait?: true;
  /** Whoever rests in the open when it rains goes in; a ruin is no shelter; and nobody goes out of call of whom they wait for. */
  dryHomes?: true;
  /** Beds keep off stone roads, and are gone once their ground is taken. */
  bedsClear?: true;
  /** Whoever has nothing to do stays for a while where they are, and goes to places they have something to do with. */
  lingers?: true;
  /** Whoever has goods in a shop of their own minds it when they have nothing else to do, and nobody cuts more grain than they can sell. */
  minds?: true;
  /** People carve skittles and play with them by day, and others come to play along. */
  games?: true;
  /** Whoever minds their own shop leaves it once there is no more reason to: they are hurt or ill, all is sold, or it is closing time. */
  attends?: true;
  /** Stone can be broken out of a vein of ore, and is where no rock has any left. */
  quarries?: true;
  /** Nobody comes to rest where the ball rolls, and a game waits while somebody is there. */
  lanes?: true;
  /** Whoever has next to no coins sells the little they have made, and does not wait for a full load. */
  smallLots?: true;
  /** Whether a trade is open to somebody is asked with the small lots too, and work at a vein counts for what is really broken out of it. */
  trueCounts?: true;
  /** Logs are bought as food is: for tonight, and more for later nights for a third of what they have at most. */
  logByLog?: true;
  /** Nobody stands about in a garden bed, as nobody does in a field. */
  offBeds?: true;
  /** What is bought in hunger is eaten before more is bought, as many are taken as the law allows, and an order draws no more work than it asks for. */
  soundPlans?: true;
  /** Garden beds leave room to stand all round the places where people work and trade. */
  clearDoors?: true;
  /** Whoever begins something where somebody else is busy already moves over a step or two. */
  elbowRoom?: true;
  /** The price, the fee, the law and what they owe are weighed together, for the very number they buy or bring. */
  trueTerms?: true;
  /** People bring wild flowers home and plant them before the house. */
  posies?: true;
  /** A sale is judged, charged and weighed by the number that really changes hands, and by what each side has in the end. */
  trueLots?: true;
  /** Whoever has time to spare goes to see what others have made. */
  outings?: true;
  /** Whoever takes up another trade sells what is left of the old one. */
  clearOut?: true;
  /** In the snow, people make snowmen beside their homes, and leave their gardens alone. */
  snowmen?: true;
  /** What something costs is all that it takes: at the sale, on the way there, and for each step until it is done. */
  fullCost?: true;
  /** Whoever calls on a friend goes to where the friend is, and nobody waits at an empty house. */
  findFriends?: true;
  /** Where wild flowers were dug up lately. */
  picked?: { x: number; y: number; tick: number }[];
  /** One meal is bought for now, and more for later for a third of what they have at most. */
  forLater?: true;
  /** What a game of skittles comes to is settled before anybody's turn in its last tick, and nobody plays from a bed or a field. */
  fairGames?: true;
  /** People carve flutes and play them of an evening, and others come to listen. */
  music?: true;
  /** Beasts have a den, a time to sleep and somewhere to go. */
  wits?: true;
  /** People live as who they are: they keep their own hours, take a day for something else, and change trades because they would like to. */
  selves?: true;
  /** Beasts hold quite still under somebody's eyes and eat what is there; people lie in at home, sit late at the inn, and take up only a trade that the laws leave them. */
  sharper?: true;
  /** Nobody takes up a trade that they could not begin on: with the tool it takes, at what it costs, and by a way they may go. Whoever stands right on what they pick is turned to the right of it, as they are drawn. */
  surer?: true;
  /** Buildings have the room for all that belongs in them. Absent in settled towns, and when replaying saves from when they were smaller. */
  roomier?: true;
  /** What still stands as small as it was built, and grows as soon as nobody is at work and nothing in the way on the ground it needs. */
  toGrow?: Id[];
  /** Those who do well build on to their house. Absent in settled towns, and when replaying saves from when a house stayed as it was built. */
  homesGrow?: true;
  /** Whoever picks something in company may stand on either side of it, and beasts reckon with both. */
  eitherSide?: true;
  characters: Record<Id, Character>;
  buildings: Record<Id, Building>;
  nodes: Record<Id, ResourceNode>;
  creatures: Record<Id, Creature>;
  piles: Record<Id, Pile>;
  offers: Record<Id, Offer>;
  proposals: Record<Id, Proposal>;
  /** Announced and not yet in force. */
  laws: Record<Id, Law>;
  /** By the key of the rule. Left out while there are none. */
  offices?: Record<string, OfficeState>;
  /** Left out while no ground is set aside. */
  plan?: TownPlan;
  /** Left out while nobody may plan the town. */
  journeys?: Journey[];
  /** Left out until somebody has a road laid. */
  roads?: Roads;
  /** The last 500. */
  sales: Sale[];
  treasury: number;
  /** What the town has spent on food and repairs today, and whom and what it has seen to. */
  shopping?: { day: number; spent: number; done: string[] };
  /** What the totals should be, kept by the inventory functions and checked by audit. */
  ledger: { coins: number; items: Record<string, number> };
  rules: RuleSet;
  ruleVersion: number;
  weather: Weather;
  season: Season;
  /** On their way. */
  disasters: Record<Id, Disaster>;
  /** When the last one struck. */
  lastDisaster: number | null;
};

export type WorldEvent = {
  tick: number; type: string; actorId?: Id; targetId?: Id; data: Record<string, string | number>;
};
