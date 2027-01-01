import { own, type CharacterView } from '@metaville/shared';

/** Whether somebody out of doors who has stood still for so many milliseconds has sat down: only to rest, and where it is dry. */
export const sitsDown = (
  v: Pick<CharacterView, 'status' | 'driver' | 'doing'>,
  still: number,
  weather: string,
  /** They sat until now. */ sat = false,
  season = 'summer'
): boolean =>
  season !== 'winter' &&
  v.status === 'awake' &&
  v.driver !== 'human' &&
  still > 1500 &&
  (/^resting\b/.test(v.doing) ||
    (sat && v.doing === 'pausing') ||
    (/^(keeping .+ company|listening to .+ play)$/.test(v.doing) && (sat || still > 7000))) &&
  !['rain', 'storm', 'snow'].includes(weather);
/** What someone is putting in their mouth, if anything. Whoever takes wood back from the market is not eating it. */
export const eaten = (doing: string): string | null =>
  /^(eating|taking) (?!back )(.+ )?(\S+)$/.exec(doing)?.[3] ?? null;
export type Tool =
  | 'hands'
  | 'axe'
  | 'pick'
  | 'rod'
  | 'sickle'
  | 'hammer'
  | 'spoon'
  | 'peel'
  | 'saw'
  | 'bow'
  | 'spade'
  | 'hoe'
  | 'trowel'
  | 'can';
/** What somebody holds who works the ground. Null if they do not. */
export const busyWith = (doing: string): Tool | null => own(GROUND, doing.split(' ')[0]!) ?? null;
const GROUND: Record<string, Tool> = {
  digging: 'spade',
  planting: 'trowel',
  watering: 'can',
  tending: 'hoe',
  sowing: 'hands',
};
/** What somebody holds who makes this, at this stage of it. Dough is kneaded by hand and slid off with a peel. */
export const toolFor = (item: string, part: 0 | 1 | 2): Tool =>
  item === 'bread' || item === 'pie'
    ? part === 2
      ? 'peel'
      : 'hands'
    : /* The boards are cut, and only have to be stacked. */ item === 'plank' && part === 2
      ? 'hands'
      : (own(CRAFTS, item) ?? 'hands');
const CRAFTS: Record<string, Tool> = { meal: 'spoon', medicine: 'spoon', plank: 'saw', tool: 'hammer' };
