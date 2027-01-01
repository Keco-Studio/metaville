import { z } from 'zod';
import { WillowBatchSchema, WillowTripSchema } from './willow/orders';
import { LAW_INPUTS, NATURE_INPUTS } from './laws';
import { RuleSetSchema } from './rules';
import { AREA_USES } from './world';

const id = z.string().min(1).max(40);
const qty = z.number().int().min(1).max(1_000_000);
const pos = z.strictObject({ x: z.number().int(), y: z.number().int() });
const bundle = z.strictObject({
  item: z.string().max(40).nullable(), qty: z.number().int().min(0).max(1_000_000), coins: z.number().int().min(0).max(1_000_000),
});
const text = z.string().min(1).max(200), use = z.enum(AREA_USES), side = z.number().int().min(1).max(100);

export const ActionSchema = z.union([
  z.strictObject({ type: z.literal('move'), to: pos }),
  z.strictObject({ type: z.literal('gather'), targetId: id, /** Out of a vein of ore, the stone it lies in. */ stone: z.literal(true).optional() }),
  z.strictObject({ type: z.literal('craft'), recipe: z.string().max(40), targetId: id.nullable() }),
  z.strictObject({ type: z.literal('build'), kind: z.string().max(40), at: pos, why: z.string().min(1).max(120).optional(), town: z.literal(true).optional() }),
  /** Ground set aside for one use, by whoever may plan the town. */
  z.strictObject({ type: z.literal('build'), area: use, at: pos, w: side, h: side, why: z.string().min(1).max(120) }),
  /** A road from the market to a building, by whoever may plan the town; and one tile of it, laid by anybody with a stone. */
  z.strictObject({ type: z.literal('build'), roadTo: id, why: z.string().min(1).max(120).optional() }),
  z.strictObject({ type: z.literal('build'), pave: z.literal(true) }),
  z.strictObject({ type: z.literal('build'), siteId: id, inviteId: id.optional() }),
  z.strictObject({ type: z.literal('build'), repairId: id }),
  // Which piece it is to be. What stands at home may change before it is done, and nobody is to be charged for another.
  z.strictObject({ type: z.literal('build'), furnishId: id, piece: z.number().int().min(0).max(5).optional() }),
  /** The next step of building on to their own house: an upper floor, and then more room. */
  z.strictObject({ type: z.literal('build'), enlargeId: id }),
  /** Their own garden, beside their house: dug, sown or tended, whichever comes next. */
  z.strictObject({ type: z.literal('build'), gardenId: id }),
  /** The flowers before their own house: a clump dug up in the meadow, planted, or all of them watered, whichever comes next. */
  z.strictObject({ type: z.literal('build'), flowersId: id }),
  /** The snowman beside their own home, while snow lies. */
  z.strictObject({ type: z.literal('build'), snowmanId: id }),
  z.strictObject({ type: z.literal('eat'), item: z.string().max(40) }),
  z.strictObject({ type: z.literal('sleep') }),
  z.strictObject({ type: z.literal('give'), targetId: id, item: z.string().max(40), qty }),
  z.strictObject({ type: z.literal('trade'), targetId: id, give: bundle, want: bundle }),
  // Whoever sells a place says yes to what they end up with: at least so many coins more, or at most so many less.
  z.strictObject({ type: z.literal('trade'), accept: id, atLeast: z.number().int().optional() }),
  /** Coins for somebody's workplace, if they will let it go. */
  z.strictObject({ type: z.literal('trade'), buildingId: id, coins: qty }),
  z.strictObject({ type: z.literal('post_offer'), side: z.enum(['sell', 'buy']), item: z.string().max(40), qty, unitPrice: qty }),
  z.strictObject({ type: z.literal('take_offer'), offerId: id, qty }),
  z.strictObject({ type: z.literal('talk'), targetId: id, text }),
  z.strictObject({ type: z.literal('work_for'), employerId: id, wage: qty }),
  z.strictObject({ type: z.literal('befriend'), targetId: id }),
  z.strictObject({ type: z.literal('hunt'), targetId: id }),
  z.strictObject({ type: z.literal('petition'), lawId: id, stance: z.enum(['for', 'against']), text }),
  /** Whom they want in an office, and why. */
  z.strictObject({ type: z.literal('petition'), officeId: id, choiceId: id, text }),
  /** What they think of ground that was set aside. */
  z.strictObject({ type: z.literal('petition'), area: use, stance: z.enum(['for', 'against']), text }),
  /** What they think of the road being laid. */
  z.strictObject({ type: z.literal('petition'), road: z.literal(true), stance: z.enum(['for', 'against']), text }),
  z.strictObject({ type: z.literal('wait'), ticks: z.number().int().min(1).max(3000), /** Behind this counter meanwhile, to sell what is there. */ shopId: id.optional(), /** With a tune on their flute, or carving one if they have none. */ flute: z.literal(true).optional(), /** With their skittles, or carving a set if they have none. */ skittles: z.literal(true).optional() }),
]);
export type Action = z.infer<typeof ActionSchema>;

export type ActionError =
  | 'not_enabled' | 'not_allowed' | 'unreachable' | 'bad_target' | 'no_item' | 'no_coins' | 'no_tool' | 'empty' | 'asleep' | 'invalid' | 'blocks_way' | 'no_reason' | 'busy' | 'planned' | 'closed';

export const MAX_PLAN = 5;

const colour = z.string().regex(/^#[0-9a-f]{6}$/i), character = { personality: z.string().min(1).max(200), goals: z.array(z.string().min(1).max(100)).min(1).max(3) };
/** Everything that can reach the world from outside it. */
export const InputSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('plan'), characterId: id, actions: z.array(ActionSchema).max(MAX_PLAN), thought: text.optional(), face: z.enum(['up', 'down', 'left', 'right']).optional() }),
  z.strictObject({ kind: z.literal('set_driver'), characterId: id, driver: z.enum(['ai', 'human', 'routine']) }),
  z.strictObject({ kind: z.literal('set_rules'), rules: RuleSetSchema }),
  /** By the server only, which also chooses the ID and what is given. */
  z.strictObject({
    kind: z.literal('arrive'), characterId: id, grant: z.strictObject({ kit: z.boolean(), coinLimit: z.number().int().min(0).max(50) }),
    name: z.string().min(1).max(30), look: z.strictObject({ hair: colour, shirt: colour }), ...character, job: z.string().min(1).max(30),
  }),
  z.strictObject({ kind: z.literal('lodge'), characterId: id, on: z.boolean() }),
  z.strictObject({ kind: z.literal('edit_character'), characterId: id, ...character }),
  z.strictObject({ kind: z.literal('leave'), characterId: id }),
  /** By the owner: takes back something they said, wherever the world still holds it. */
  z.strictObject({ kind: z.literal('hush'), characterId: id, text }),
  z.strictObject({ kind: z.literal('willow'), batch: WillowBatchSchema }),
  z.strictObject({ kind: z.literal('journey'), trip: WillowTripSchema }),
  ...LAW_INPUTS,
  ...NATURE_INPUTS,
]);
export type Input = z.infer<typeof InputSchema>;
