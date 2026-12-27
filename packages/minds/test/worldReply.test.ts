import * as fc from 'fast-check';
import { InputSchema, RULE_SECTIONS, type Law, type RuleChange } from '@metaville/shared';
import { applyTick, createWorld, defaultRules, measure } from '@metaville/sim';
import { expect, test } from 'vitest';
import { EXAMPLES, decisionPrompt, readDecision, readProposal, reviewPrompt } from '../src/index';

const world = () => createWorld(1, 10), rules = defaultRules(), read = (x: unknown, s = world()) => readProposal(s, typeof x === 'string' ? x : JSON.stringify(x));
const why = (x: unknown): string => { const r = read(x); return r.ok ? `ok: ${JSON.stringify(r.proposal)}` : r.why; };
const law = (...changes: unknown[]) => ({ do: 'law', title: 'T', reason: 'R', prediction: 'P', changes });
const content = (...changes: unknown[]) => ({ ...law(...changes), do: 'content' });
const empty = { now: measure(world()), dayAgo: null, threeDaysAgo: null, events: [], pending: [], past: [], lastReviews: [], rhythm: '' };
const item = { name: 'Mushroom', tags: ['food'], feeds: 10, heals: 0, wearLimit: null };

test.each(EXAMPLES.map(e => [`${e.do} ${e.do === 'nature' ? e.input.kind : ''}`, e] as const))('reads %s, as shown in the instructions', (_, e) => {
  expect(read(e)).toEqual({ ok: true, proposal: e }); expect(reviewPrompt(world(), empty)[0]!.content).toContain(JSON.stringify(e));
});
test('small slips are forgiven', () => {
  expect(read(`Here:\n\`\`\`json\n${JSON.stringify({ ...law({ in: 'values', key: 'tax.sale_percent', to: 8, note: 'x' }), title: 'a\nb', mood: 1 })}\n\`\`\``)).toEqual({ ok: true, proposal: { ...law({ in: 'values', key: 'tax.sale_percent', to: 8 }), title: 'a b' } });
  expect(read({ do: 'nature', reason: 'Dry.', input: { kind: 'warn_disaster', disaster: 'blight' } })).toMatchObject({ proposal: { input: { reason: 'Dry.' } } });
  // Something new that grows has to be put somewhere.
  expect(read(content({ in: 'nodes', key: 'reeds', to: { ...rules.nodes.herb_patch } }))).toMatchObject({ proposal: { place: { count: 4 } } });
});
test.each<[string, unknown]>([
  ['feeds: at most 60', { in: 'items', key: 'mushroom', to: { ...item, feeds: 61 } }], ['heals: at most 60', { in: 'items', key: 'mushroom', to: { ...item, heals: 61 } }],
  ['qty: at most 5', { in: 'recipes', key: 'loaves', to: { ...rules.recipes.bread, qty: 6 } }], ['ticks: at least 50', { in: 'recipes', key: 'loaves', to: { ...rules.recipes.bread, ticks: 49 } }],
  ['max: at most 24', { in: 'nodes', key: 'reeds', to: { ...rules.nodes.field, max: 25 } }], ['regrowPerDay: at most 12', { in: 'nodes', key: 'reeds', to: { ...rules.nodes.field, regrowPerDay: 13 } }],
  ['w: at most 6', { in: 'buildings', key: 'castle', to: { ...rules.buildings.inn, w: 7 } }], ['h: at most 4', { in: 'buildings', key: 'castle', to: { ...rules.buildings.inn, h: 5 } }],
])('content past the limits is refused with the limit named: %s', (limit, change) => { expect(why(content(change))).toContain(limit); expect(why(law(change))).toContain(limit); });
test('there is a limit to how many kinds of things there are', () => {
  const s = world(); while (Object.keys(s.rules.items).length < 60) s.rules.items[`i${Object.keys(s.rules.items).length}`] = item;
  expect(read(content({ in: 'items', key: 'mushroom', to: item }), s)).toMatchObject({ ok: false, why: expect.stringContaining('at most 60 items') });
  expect(read(law({ in: 'items', key: 'bread', to: { ...rules.items.bread, feeds: 20 } }), s).ok).toBe(true);
});
test('content cannot quietly change something that exists', () => {
  expect(why(content({ in: 'items', key: 'bread', to: { ...rules.items.bread, feeds: 5 } }))).toContain('items.bread');
  expect(why(content({ in: 'recipes', key: 'bread', to: null }))).toContain('recipes.bread');
  expect(why(content({ in: 'values', key: 'mood', to: 5 }))).toContain('values');
  expect(read(law({ in: 'items', key: 'bread', to: { ...rules.items.bread, feeds: 5 } })).ok).toBe(true);
});
test('nature takes its five inputs and no other', () => {
  for (const kind of ['set_rules', 'announce_law', 'enact_law', 'plan', 'set_driver', 'constructor']) expect(why({ do: 'nature', reason: 'x', input: { ...law({ in: 'values', key: 'tax.sale_percent', to: 8 }), rules, kind } })).toContain('kind');
  expect(why({ do: 'nature', reason: 'x', input: { kind: 'set_weather', weather: 'lava', hours: 3 } })).toContain('weather');
  expect(why({ do: 'nature', reason: 'x', input: { kind: 'place', what: { species: 'dragon' }, count: 3 } })).toContain('dragon');
});
test('nothing outside the rules can be named', () => {
  for (const c of [{ in: 'accounts', key: 'x', to: 1 }, { in: 'values', key: '__proto__', to: 1 }, { in: 'values', key: 'constructor', to: 1 }, { in: 'items', key: 'constructor', to: item }]) { expect(read(law(c)).ok).toBe(false); expect(read(content(c)).ok).toBe(false); }
  expect(({} as Record<string, unknown>).feeds).toBeUndefined();
});
test('a law that could not be announced is refused with the reason', () => {
  expect(why(law({ in: 'values', key: 'tax.sale_percent', to: 5 }))).toContain('changes nothing'); expect(why(law())).toContain('changes');
  expect(why({ ...law({ in: 'values', key: 'tax.sale_percent', to: 8 }), prediction: '' })).toContain('prediction'); expect(why({ do: 'dance' })).toContain('"do"');
});

const tax = (to: number): RuleChange[] => [{ in: 'values', key: 'tax.sale_percent', to }];
const announced = () => { const s = world(); applyTick(s, [{ kind: 'announce_law', title: 'T', reason: 'R', prediction: 'P', changes: tax(15) }]); return { s, l: Object.values(s.laws)[0] as Law }; };
test('a decision goes ahead, withdraws or softens', () => {
  const { s, l } = announced(), d = (x: unknown) => readDecision(s, l, JSON.stringify(x));
  expect(d({ do: 'proceed', reason: 'Fine.' })).toEqual({ ok: true, decision: { do: 'proceed', reason: 'Fine.' } }); expect(d({ do: 'withdraw', reason: 'No.' }).ok).toBe(true);
  expect(d({ do: 'soften', reason: 'Less.', changes: tax(9) })).toEqual({ ok: true, decision: { do: 'soften', reason: 'Less.', changes: tax(9) } });
  expect(d({ do: 'proceed' }).ok).toBe(false); expect(decisionPrompt(s, l, empty)[1]!.content).toContain(l.id);
});
test('a softened law that reaches further is refused', () => {
  const { s, l } = announced(), d = (changes: unknown) => readDecision(s, l, JSON.stringify({ do: 'soften', reason: 'x', changes }));
  for (const c of [tax(16), tax(4), [...tax(9), { in: 'values', key: 'work.public_wage', to: 9 }]]) expect(d(c)).toMatchObject({ ok: false, why: expect.stringContaining('further') });
  expect(d(tax(5))).toMatchObject({ ok: false, why: expect.stringContaining('nothing') });
});
test('a random answer never throws, and whatever passes is something the world takes', () => {
  const s = world(), { s: s2, l } = announced();
  const key = fc.constantFrom('do', 'title', 'reason', 'prediction', 'changes', 'input', 'kind', 'in', 'key', 'to', 'place', 'count', 'text', 'what', 'node', 'weather', 'hours');
  const word = fc.constantFrom('law', 'content', 'nature', 'idea', 'nothing', 'soften', 'proceed', 'items', 'values', 'tax.sale_percent', 'set_weather', 'rain', 'place', '__proto__', 'constructor', 3, null);
  const change = fc.record({ in: fc.constantFrom(...RULE_SECTIONS, 'x'), key: fc.oneof(word, fc.string()), to: fc.oneof(word, fc.jsonValue(), fc.constant(item)) });
  const answer = fc.oneof(fc.dictionary(key, fc.oneof(word, fc.jsonValue())), fc.record({ do: fc.constantFrom('law', 'content', 'soften'), title: fc.string(), reason: fc.string(), prediction: fc.string(), changes: fc.array(change) }));
  fc.assert(fc.property(fc.oneof(fc.string(), answer.map(x => JSON.stringify(x))), text => {
    const r = readProposal(s, text); readDecision(s2, l, text);
    if (!r.ok) return;
    const p = r.proposal, input = p.do === 'nature' ? p.input : p.do === 'law' || p.do === 'content' ? { kind: 'announce_law', title: p.title, reason: p.reason, prediction: p.prediction, changes: p.changes } : null;
    if (input) expect(InputSchema.safeParse(input).success).toBe(true);
  }), { numRuns: 500 });
});
test('a law that only sets a number no rule reads is sent back', () => {
  const cap = { in: 'values', key: 'prices.bread_max', to: 3.5 };
  expect(why(law(cap))).toMatch(/no rule reads prices\.bread_max, so it would change nothing/);
  const tide = { in: 'triggers', key: 'dear_bread', to: { id: 'dear_bread', on: 'day_start', when: { cmp: '<', a: { val: 'prices.bread_max' }, b: 9 }, effects: [{ do: 'set_value', key: 'nature.growth', to: 1 }] } };
  expect(why(law(cap, tide))).toMatch(/^ok/);
  expect(why(law({ in: 'values', key: 'nature.growth', to: 1.2 }))).toMatch(/^ok/);
});
