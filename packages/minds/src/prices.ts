export type Usage = { hit: number; miss: number; out: number };
export type Message = { role: 'system' | 'user' | 'assistant'; content: string };
export type Model = 'deepseek-flash' | 'deepseek-v4-pro';

/** Dollars per million tokens off-peak, from api-docs.deepseek.com/quick_start/pricing, 2026-12-25. Peak is double. */
const PRICES: Record<Model, Usage> = {
  'deepseek-flash': { hit: 0.003, miss: 0.15, out: 0.6 },
  'deepseek-v4-pro': { hit: 0.022, miss: 0.66, out: 1.98 },
};
const PEAK = 2;
const MAX_OUTPUT = 384_000;
/** Room for the markers the chat format puts around the text. */
const FRAMING = 256;
const FRAMING_EACH = 16;

export function checkModel(model: string): asserts model is Model {
  if (!Object.hasOwn(PRICES, model)) throw new Error(`There is no price for the model "${model}". Known: ${Object.keys(PRICES).join(', ')}`);
}

/** 01:00 to 04:00 and 06:00 to 10:00 UTC on weekdays. Chinese holidays are cheaper, which we ignore. */
function isPeak(at: Date): boolean {
  const day = at.getUTCDay(), h = at.getUTCHours();
  return day >= 1 && day <= 5 && ((h >= 1 && h < 4) || (h >= 6 && h < 10));
}
const dollars = (p: Usage, u: Usage): number => (u.hit * p.hit + u.miss * p.miss + u.out * p.out) / 1e6;

export function costOf(u: Usage, at: Date, model: Model = 'deepseek-flash'): number {
  checkModel(model);
  return dollars(PRICES[model], u) * (isPeak(at) ? PEAK : 1);
}

/**
 * The most a call can cost: nothing cached, all the output, at peak. DeepSeek's tokenizer works on bytes,
 * so a token is never less than one byte of text. Real use is about a third of this.
 */
export function worstCost(messages: Message[], maxTokens: number, model: Model): number {
  checkModel(model);
  if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > MAX_OUTPUT) throw new Error(`The output limit must be a whole number from 1 to ${MAX_OUTPUT}, not ${maxTokens}`);
  const input = messages.reduce((n, m) => n + new TextEncoder().encode(m.content).length + FRAMING_EACH, FRAMING);
  return dollars(PRICES[model], { hit: 0, miss: input, out: maxTokens }) * PEAK;
}
