import { own, type Character, type WorldState } from '@metaville/shared';

// What people first ask for things, and how much of them they keep and bring to market.

/** First asking prices, before the market has an opinion. */
export const FIRST_PRICE: Record<string, number> = {
  grain: 2, flour: 5, bread: 8, pie: 11, berries: 3, fish: 4, meal: 12, wood: 3, plank: 3, stone: 3, ore: 5, tool: 15, herbs: 2, medicine: 10, meat: 6,
};
export const SPARE_TO_SELL = 4;
export const ENOUGH_STOCK = 16;
/** What sells slowly: a few are enough, and even one is worth offering. */
export const SLOW: Record<string, number> = { tool: 3, medicine: 4 };
/** Of what they make themselves, this much is a pile: people are told so, and habit stops there as well. */
export const A_PILE = 12;
export const enough = (s: WorldState, item: string): number => own(SLOW, item) ?? (own(s.rules.buildings, 'hut') !== undefined && Object.values(s.rules.recipes).some(r => r.out === item && r.building) ? A_PILE : ENOUGH_STOCK);
export const askingPrice = (ch: Character, item: string): number => own(ch.asking, item) ?? own(FIRST_PRICE, item) ?? 5;
export type Job = { gather?: string[]; craft?: string[]; hunt?: true };
export const JOBS: Record<string, Job> = {
  farmer: { gather: ['field'] }, miller: { craft: ['flour'] }, baker: { craft: ['bread', 'pie'] },
  fisher: { gather: ['fishing_spot'] }, woodcutter: { gather: ['tree'] }, miner: { gather: ['ore_vein', 'rock'] },
  carpenter: { craft: ['tool', 'plank'] }, cook: { craft: ['stew', 'meal'] }, healer: { gather: ['herb_patch'], craft: ['medicine'] },
  forager: { gather: ['berry_bush', 'herb_patch'] }, hunter: { hunt: true },
};
export const OWN_FOOD = 3;
/** What whoever lives by this trade keeps back for themselves: something to eat, and planks that a carpenter still needs for tools. */
export const reserve = (s: WorldState, job: string, item: string): number => ((own(s.rules.items, item)?.feeds ?? 0) > 0 ? OWN_FOOD : (own(JOBS, job)?.craft ?? []).some(r => own(own(s.rules.recipes, r)?.in ?? {}, item)) ? 2 : 0);
/** The least and the most of something that anybody puts up for sale at once, whatever they live by. */
export const loads = (s: WorldState, item: string): [least: number, most: number] => (own(SLOW, item) ? [1, enough(s, item) * 2] : [SPARE_TO_SELL + 1, ENOUGH_STOCK]);
/** With fewer coins than this somebody has next to nothing, and it is worth a walk to the market with only a few of what they made. */
export const BROKE = 20, FEW = 2;
/** The least and the most that this person would put up at once, as one who lives by this trade. */
export function lots(s: WorldState, ch: Character, item: string, job = ch.job): [least: number, most: number] {
  const [least, most] = loads(s, item); return [s.trueCounts && s.smallLots && ch.coins < BROKE && (own(JOBS, job)?.craft ?? []).some(r => own(s.rules.recipes, r)?.out === item) ? Math.min(least, FEW) : least, most];
}
