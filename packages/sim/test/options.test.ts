import { expect, test } from 'vitest';
import { ACTION_NAMES, ActionSchema, type ActionError, type Driver, type Pos } from '@metaville/shared';
import { actionError, applyTick, audit, beside, createWorld, footprint, explain, hashState, optionsFor } from '../src';
import { field, give, plan, testWorld } from './helpers';

test('options are pure and every enabled choice passes the simulation check', () => {
  const s = createWorld(1, 10);
  for (let i = 0; i < 200; i++) {
    applyTick(s, []);
    const id = Object.keys(s.characters)[i % 10]!, before = hashState(s);
    const options = optionsFor(s, id);
    expect(options.length).toBeGreaterThan(1);
    for (const o of options) if (!o.why) expect(actionError(s, id, ActionSchema.parse(o.action))).toBeNull();
    expect(hashState(s)).toBe(before);
  }
});
test('new food and forbidden work show up with the right explanations', () => {
  const s = testWorld();
  s.rules.items.stew = { ...s.rules.items.bread!, name: 'Bean stew' };
  give(s, 'c1', 'stew', 1); s.nodes.n1 = field('n1', 2, 3, 2); s.rules.actions.gather.enabled = false;
  const menu = optionsFor(s, 'c1');
  expect(menu.find(o => o.action.type === 'gather')?.why).toMatch(/law/i);
  expect(menu.find(o => o.action.type === 'eat')?.label).toContain('Bean stew');
});
test('renewing short walks preserves the countdown and pays per tile', () => {
  const s = testWorld(), c = s.characters.c1!;
  s.rules.actions.move.coins = 5;
  for (let t = 0; t <= 8; t++) applyTick(s, [plan('c1', { type: 'move', to: { x: c.pos.x + 3, y: 2 } })]);
  expect(c.pos.x).toBe(6); expect(c.coins).toBe(80); expect(audit(s)).toEqual([]);
});

test('the controls cover the ordinary action types available to inhabitants', () => {
  const s = testWorld(), c = s.characters.c1!;
  s.rules.actions.petition.enabled = true;
  s.buildings.b1 = { id: 'b1', kind: 'market', pos: { x: 3, y: 3 }, ownerId: null, condition: 75 };
  s.buildings.b2 = { id: 'b2', kind: 'mill', pos: { x: 5, y: 1 }, ownerId: 'c1', condition: 100 };
  s.nodes.n1 = { ...field('n1', 2, 4, 5), ownerId: 'c2' };
  s.creatures.a1 = { id: 'a1', ownerId: null, species: 'mossling', pos: { x: 2, y: 1 } };
  s.creatures.a2 = { id: 'a2', ownerId: null, species: 'tusker', pos: { x: 4, y: 5 } };
  s.laws.l1 = { id: 'l1', title: 'More tools', reason: 'Let people work', prediction: '', changes: [], announced: [], major: false, announcedTick: 0, delayed: false, effectTick: 72000, petitions: [] };
  for (const item of ['bread', 'berries', 'grain', 'plank', 'stone']) give(s, c.id, item, 20);
  s.offers.o1 = { id: 'o1', by: 'c2', side: 'sell', item: 'bread', qty: 1, unitPrice: 2, coins: 0, items: [], postedTick: 0, expiresTick: 100 };
  // The same actions are reachable from the bag, town, market and nearby people. Ground taps also move.
  c.pos = { x: 2, y: 3 };
  const near = optionsFor(s, c.id);
  c.pos = { x: 1, y: 3 };
  const away = optionsFor(s, c.id);
  expect([...new Set([...near, ...away].map(o => o.action.type))].sort()).toEqual([...ACTION_NAMES].sort());
  delete s.offers.o1;
  expect(actionError(s, c.id, { type: 'take_offer', offerId: 'o1', qty: 1 })).toBe('bad_target');
});

test('an unaffordable step stops before entry and preserves the ledger', () => {
  const s = testWorld(), c = s.characters.c1!;
  s.rules.actions.move.coins = 5; s.ledger.coins -= c.coins - 15; c.coins = 15;
  applyTick(s, [plan('c1', { type: 'move', to: { x: 6, y: 2 } })]);
  for (let t = 0; t < 10; t++) applyTick(s, []);
  expect(c.pos).toEqual({ x: 5, y: 2 }); expect(c.coins).toBe(0); expect(audit(s)).toEqual([]);
});

test('every failure has a sentence', () => {
  const all: Record<ActionError, true> = { not_enabled: true, not_allowed: true, unreachable: true, bad_target: true, no_item: true, no_coins: true, no_tool: true, empty: true, asleep: true, invalid: true, blocks_way: true, no_reason: true, busy: true, planned: true, closed: true };
  for (const e of Object.keys(all) as ActionError[]) expect(explain(e), e).toMatch(/^[A-Z][^_]+\.$/);
});
test('walking costs and takes the same for every driver, however it is asked for', () => {
  const walk = (driver: Driver, how: 'whole' | 'held'): { trail: Pos[]; coins: number; treasury: number } => {
    const s = testWorld(), c = s.characters.c1!, trail: Pos[] = []; s.rules.actions.move.coins = 5; c.driver = driver;
    for (let t = 0; t < 9; t++) { applyTick(s, how === 'held' ? [plan('c1', { type: 'move', to: { x: Math.min(6, c.pos.x + 3), y: 2 } })] : t === 0 ? [plan('c1', { type: 'move', to: { x: 6, y: 2 } })] : []); trail.push({ ...c.pos }); }
    expect(audit(s)).toEqual([]); return { trail, coins: c.coins, treasury: s.treasury };
  };
  const ai = walk('ai', 'whole'); expect(ai).toMatchObject({ coins: 80 }); expect(ai.trail.at(-1)).toEqual({ x: 6, y: 2 }); for (const d of ['ai', 'human', 'routine'] as const) for (const how of ['whole', 'held'] as const) expect(walk(d, how), `${d} ${how}`).toEqual(ai);
  // One tile at a time takes a moment more to decide, but costs no more.
  const s = testWorld(), c = s.characters.c1!; s.rules.actions.move.coins = 5; applyTick(s, [plan('c1', ...[3, 4, 5, 6].map(x => ({ type: 'move' as const, to: { x, y: 2 } })))]); for (let t = 0; t < 20; t++) applyTick(s, []); expect(c.pos.x).toBe(6); expect(c.coins).toBe(80);
});
test('at the market one may take back what one offered', () => {
  const s = createWorld(1, 11), c = Object.values(s.characters)[0]!, m = Object.values(s.buildings).find(b => b.kind === 'market')!, r = footprint(s.rules, m); c.pos = beside(s, r)!;
  s.offers.o1 = { id: 'o1', by: c.id, side: 'sell', item: 'grain', qty: 3, unitPrice: 5, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 9000 };
  expect(optionsFor(s, c.id)).toContainEqual(expect.objectContaining({ label: 'Take back Grain · 5 coins each · 3 left', action: { type: 'take_offer', offerId: 'o1', qty: 1 } }));
});
test('the menu says what a recipe takes, counts coins properly, and is honest when there is no work', () => {
  const s = testWorld(), c = s.characters.c1!, label = (r: RegExp) => optionsFor(s, c.id).find(o => r.test(o.label));
  s.buildings.b1 = { id: 'b1', kind: 'inn', pos: { x: 3, y: 3 }, ownerId: null, condition: 100 };
  expect(label(/^Make 1 /)!.label).toMatch(/ · takes 1 fish and 1 berries$/i); expect(label(/^Make 2 /)!.label).toMatch(/ · takes 2 meat and 1 berries$/i);
  give(s, 'c2', 'meal', 2); s.characters.c2!.pos = { x: 1, y: 3 };
  applyTick(s, [plan('c2', { type: 'trade', targetId: 'c1', give: { item: 'meal', qty: 2, coins: 0 }, want: { item: null, qty: 0, coins: 1 } })]);
  for (let i = 0; i < 100 && !Object.keys(s.proposals).length; i++) applyTick(s, []);
  expect(label(/^Accept from /)!.label).toMatch(new RegExp(`receive 2 ${s.rules.items.meal!.name}, pay 1 coin$`, 'i'));
  expect(label(/^Ask .* for work/)!.why).toBe('They have no work to give right now.');
  expect(label(/^Build House/)!.label).toMatch(/ · takes \d+ [a-z]+( and \d+ [a-z]+)*$/);
  expect(label(/^Work for the town/)!.why).toBe('Nothing in town needs repair.');
});
test('an offer starts at what the thing goes for, and never above what is in the purse', () => {
  const s = testWorld(), c = s.characters.c1!; s.buildings.b1 = { id: 'b1', kind: 'market', pos: { x: 3, y: 3 }, ownerId: null, condition: 100 }; c.pos = { x: 2, y: 3 }; give(s, 'c1', 'bread', 3);
  const offer = (side: string) => { const o = optionsFor(s, 'c1').find(o => o.action.type === 'post_offer' && o.action.side === side && o.action.item === 'bread')!; return { label: o.label, price: (o.action as { unitPrice: number }).unitPrice, why: o.why }; };
  // Nobody has sold any yet: what a baker would first ask.
  expect(offer('sell')).toEqual({ label: 'Offer to sell Bread', price: 8, why: undefined });
  s.sales.push({ tick: 0, item: 'bread', qty: 2, unitPrice: 4 }, { tick: 0, item: 'bread', qty: 2, unitPrice: 5 });
  expect(offer('sell')).toEqual({ label: 'Offer to sell Bread · sold lately for about 5 coins', price: 5, why: undefined });
  c.coins = 3; expect(offer('buy')).toMatchObject({ price: 3, why: undefined });
});
