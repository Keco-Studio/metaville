import { z } from 'zod';
import type { Stack } from '../world';
import type { VillageSave } from './village';

// The client sends the controls it used, never a balance, completed task,
// path, save file or a new inventory. Positions are in metres on the green.
const person = z.number().int().min(0).max(4);
const order = z.union([
  z.strictObject({ site: z.enum(['field', 'mill', 'bakery', 'orchard', 'jetty', 'well', 'inn', 'eat']) }),
  z.strictObject({
    site: z.literal('market'),
    side: z.enum(['buy', 'sell']),
    item: z.enum(['grain', 'flour', 'bread', 'apple', 'fish']),
    qty: z.number().int().min(1).max(1),
  }),
  z.strictObject({
    site: z.literal('walk'),
    point: z.strictObject({ x: z.number().min(-22).max(22), z: z.number().min(-17).max(17) }),
  }),
]);
const axis = z.number().min(-1.000001).max(1.000001);
const intent = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('take'), person: person.nullable() }),
  z.strictObject({ op: z.literal('order'), order }),
  z.strictObject({ op: z.literal('walk'), x: axis, z: axis }).refine((d) => Math.hypot(d.x, d.z) <= 1.000001),
  z.strictObject({ op: z.literal('skip') }),
]);
export const FRAME = 1 / 30;
export const MAX_FRAMES = 60;
export const MAX_INPUTS = 80;
const frame = z.number().int().min(0).max(MAX_FRAMES);
export const WillowBatchSchema = z
  .strictObject({
    revision: z.number().int().nonnegative(),
    frames: frame,
    actions: z.array(z.strictObject({ at: frame, input: intent })).max(MAX_INPUTS),
    speed: z.union([z.literal(1), z.literal(2), z.literal(4)]),
    paused: z.boolean(),
  })
  .refine(
    (b) =>
      b.actions.every((a, i) => a.at <= b.frames && (i === 0 || a.at >= b.actions[i - 1].at)) &&
      b.actions.filter((a) => a.input.op === 'skip').length <= 1
  );
export const WillowTripSchema = z.strictObject({
  revision: z.number().int().nonnegative(),
  person: person.nullable(),
});
export type WillowIntent = z.infer<typeof intent>;
export type WillowBatch = z.infer<typeof WillowBatchSchema>;
export type WillowTrip = z.infer<typeof WillowTripSchema>;
export type WillowView = Pick<WillowBatch, 'revision' | 'speed' | 'paused'> & { village: VillageSave };
export type WillowWorld = WillowView & {
  counter: { id: string; coins: number; items: Stack[] };
  // The same resident can be in only one neighbourhood at a time.
  visitor: number | null;
};
export const willowId = (index: number) => 'j' + (index + 1);
