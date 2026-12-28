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
/** The least and the most of something they made that habit puts up for sale at once. */
export const loads = (s: WorldState, item: string): [least: number, most: number] => [own(SLOW, item) ? 1 : SPARE_TO_SELL + 1, enough(s, item)];
