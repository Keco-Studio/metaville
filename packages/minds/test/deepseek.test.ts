import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { costOf, deepseek, worstCost, type Message, type Model } from '../src/index';
import { fakeDeepSeek, type Fake } from './fake';

let fake: Fake;
beforeEach(async () => { fake = await fakeDeepSeek(); });
afterEach(() => fake.close());
const say: Message[] = [{ role: 'system', content: 'Reply in json.' }, { role: 'user', content: 'Hello' }];
const ask = (timeoutMs = 2000) => deepseek({ key: 'test-key', url: fake.url, timeoutMs });

test('a call costs what the price list says, and double at peak', () => {
  const u = { hit: 2000, miss: 1000, out: 300 };
  expect(costOf(u, new Date('2026-12-26T12:00:00Z'))).toBeCloseTo(0.000336, 9);
  expect(costOf(u, new Date('2026-12-28T02:00:00Z'))).toBeCloseTo(0.000672, 9);  // Monday, peak
  expect(costOf(u, new Date('2026-12-26T02:00:00Z'))).toBeCloseTo(0.000336, 9);  // Saturday
  expect(costOf(u, new Date('2026-12-28T04:00:00Z'))).toBeCloseTo(0.000336, 9);  // the hour peak ends
  expect(costOf(u, new Date('2026-12-28T09:59:59Z'), 'deepseek-v4-pro')).toBeCloseTo(2 * (2000 * 0.022 + 1000 * 0.66 + 300 * 1.98) / 1e6, 9);
});
test('the worst case covers uncached Unicode, emoji, JSON, chat framing and the full output at peak', () => {
  for (const text of ['plain words', '市场上的面包', '🧑‍🌾🍞'.repeat(50), '{"a":["\\n"]}']) {
    const tokens = Buffer.byteLength(text) + 256 + 16;
    expect(worstCost([{ role: 'user', content: text }], 500, 'deepseek-flash')).toBeCloseTo((tokens * 0.3 + 500 * 1.2) / 1e6, 12);
  }
});
test('a full 14,000-character thought reserves under $0.006, so a $0.10 daily limit allows it', () => {
  expect(worstCost([{ role: 'user', content: 'x'.repeat(14_000) }], 500, 'deepseek-flash')).toBeLessThan(0.006);
});
test('Pro is priced as Pro, and an unknown model or a bad limit is refused before anything is sent', () => {
  expect(worstCost(say, 100, 'deepseek-v4-pro')).toBeGreaterThan(worstCost(say, 100, 'deepseek-flash') * 3);
  expect(() => worstCost(say, 100, 'toString' as Model)).toThrow('toString');
  expect(() => deepseek({ key: 'k', model: 'deepseek-chat' as Model })).toThrow('deepseek-chat');
  for (const n of [0, -1, 1.5, NaN, Infinity, 384_001]) expect(() => worstCost(say, n, 'deepseek-flash')).toThrow('output');
});
test('the request asks for json, without thinking and without naming the character', async () => {
  await ask()(say, 500);
  expect(fake.bodies).toEqual([{
    model: 'deepseek-flash', messages: say, max_tokens: 500, stream: false,
    thinking: { type: 'disabled' }, response_format: { type: 'json_object' },
  }]);
  expect(fake.auth).toEqual(['Bearer test-key']);
});
test('blank lines before the reply do no harm', async () => {
  fake.reply({ text: '{"a":1}', blankLines: 5 });
  expect(await ask()(say, 500)).toEqual({ ok: true, text: '{"a":1}', usage: { hit: 2000, miss: 1000, out: 300 } });
});
test.each([[401, 'key'], [402, 'balance'], [400, 'request'], [422, 'request'], [429, 'busy'], [500, 'down'], [503, 'down'], [504, 'down']])('status %i is %s', async (status, failure) => {
  fake.reply({ status });
  expect(await ask()(say, 500)).toEqual({ ok: false, failure, usage: null });
});
test('a blank reply and a cut-off one still report what they used', async () => {
  const usage = { hit: 0, miss: 10, out: 5 };
  fake.reply({ text: '  \n ', usage }); fake.reply({ text: '{"tho', finish: 'length', usage });
  expect(await ask()(say, 500)).toEqual({ ok: false, failure: 'blank', usage });
  expect(await ask()(say, 500)).toEqual({ ok: false, failure: 'cut', usage });
});
test('a usage report that makes no sense counts as none', async () => {
  fake.reply({ usage: null }); fake.reply({ usage: { hit: -5, miss: 10, out: 1 } });
  expect(await ask()(say, 500)).toMatchObject({ ok: false, usage: null });
  expect(await ask()(say, 500)).toMatchObject({ ok: false, usage: null });
});
test('no answer in time is a timeout, and rubbish or no server is down; neither throws', async () => {
  fake.reply({ hang: true }); fake.reply({ raw: '<html>' }); fake.reply({ raw: 'null' });
  expect(await ask(100)(say, 500)).toEqual({ ok: false, failure: 'timeout', usage: null });
  expect(await ask()(say, 500)).toEqual({ ok: false, failure: 'down', usage: null });
  expect(await ask()(say, 500)).toEqual({ ok: false, failure: 'down', usage: null });
  expect(await deepseek({ key: 'test-key', url: 'http://127.0.0.1:1' })(say, 500)).toEqual({ ok: false, failure: 'down', usage: null });
});
test('the key is in no failure and nothing printed', async () => {
  const spies = (['log', 'error', 'warn', 'info'] as const).map(k => vi.spyOn(console, k).mockImplementation(() => {}));
  for (const status of [400, 401, 402, 429, 500]) fake.reply({ status });
  const got = [];
  for (let i = 0; i < 5; i++) got.push(await ask()(say, 500));
  got.push(await deepseek({ key: 'bad\nkey test-key', url: fake.url })(say, 500));
  expect(JSON.stringify(got)).not.toContain('test-key');
  for (const s of spies) { expect(s).not.toHaveBeenCalled(); s.mockRestore(); }
});
