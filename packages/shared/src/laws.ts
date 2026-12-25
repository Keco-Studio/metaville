import { z } from 'zod';
import type { Id } from './world';

export const RULE_SECTIONS = ['values', 'items', 'nodes', 'recipes', 'buildings', 'species', 'actions', 'triggers'] as const;
export type RuleSection = (typeof RULE_SECTIONS)[number];
/** Replaces one whole entry of the rules. `to: null` removes it. */
export const RuleChangeSchema = z.strictObject({
  in: z.enum(RULE_SECTIONS), key: z.string().min(1).max(60), to: z.unknown(),
  /** Where a new trigger goes in the order. At the end if left out. */
  at: z.number().int().min(0).max(100).optional(),
});
export type RuleChange = { in: RuleSection; key: string; to: unknown; at?: number };

export type Petition = { by: Id; stance: 'for' | 'against'; text: string; tick: number };
/** A change to the rules that has been announced and waits to take effect. */
export type Law = {
  id: Id; title: string; reason: string; prediction: string;
  changes: RuleChange[];
  /** As first announced; never altered. */
  announced: RuleChange[];
  major: boolean;
  announcedTick: number; effectTick: number;
  petitions: Petition[];
  /** Moved back once already. */
  delayed: boolean;
};

const lawId = z.string().min(1).max(40), reason = z.string().min(1).max(300);
const changes = z.array(RuleChangeSchema).min(1).max(10) as unknown as z.ZodType<RuleChange[]>;
export const LAW_INPUTS = [
  z.strictObject({ kind: z.literal('announce_law'), title: z.string().min(1).max(60), reason, prediction: z.string().min(1).max(200), changes }),
  z.strictObject({ kind: z.literal('amend_law'), lawId, changes, reason }),
  z.strictObject({ kind: z.literal('withdraw_law'), lawId, reason }),
  z.strictObject({ kind: z.literal('delay_law'), lawId }),
  z.strictObject({ kind: z.literal('enact_law'), lawId }),
] as const;
