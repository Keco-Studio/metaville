import type { Action, Expr, Option, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { actionError, applyTick, audit, bringUpToDate, createItem, createWorld, deserialize, distance, footprint, isWalkable, optionsFor, placeFor, serialize, tile } from '../src/index';
import { field, marketWorld, testWorld } from './helpers';

const tenth: Expr = { op: '/', a: { stat: 'coins', of: 'actor' }, b: 10 };
function town(coins: number, move: number, fee: Expr) {
  const s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0]!, me = { kind: 'character' as const, id: c.id }; for (const o of Object.values(s.characters)) { o.driver = 'human'; o.plan = []; o.current = null; } s.creatures = {};
  for (const i of ['grain', 'wood', 'stone', 'plank', 'berries', 'bread']) createItem(s, me, i, 12); c.needs = { fed: 60, energy: 60, health: 100 }; s.treasury += c.coins - coins; c.coins = coins;
  for (const [k, r] of Object.entries(s.rules.actions)) r.coins = k === 'move' ? move : fee; return { s, id: c.id };
}
/** What doing it really takes from the purse. */
function paid(from: WorldState, id: string, a: Action): number | null {
  const s = deserialize(serialize(from)), c = s.characters[id]!, had = c.coins; applyTick(s, [{ kind: 'plan', characterId: id, actions: [a] }]);
  for (let t = 0; t < 60000 && (c.current || c.plan.length); t++) for (const e of applyTick(s, [])) if (e.type === 'action_failed' && e.actorId === id) { expect([a, e.data.error]).not.toEqual([a, 'no_coins']); return null; } expect(audit(s)).toEqual([]); return had - c.coins;
}
const quoted = (o: Option): number => [...o.label.matchAll(/(\d+) coins? (?:for the way|by law)/g)].reduce((n, m) => n + Number(m[1]), 0);
const TRIED = (o: Option): boolean => !o.why && !o.needs && ['craft', 'gather', 'eat', 'build', 'move', 'wait', 'befriend', 'sleep'].includes(o.action.type);

test('what the menu says a thing costs is what it costs: the fee by law and the way there', () => {
  for (const [coins, move, fee] of [[2, 1, 2], [4, 1, 0], [6, 1, 2], [9, 1, 2], [20, 2, 3], [90, 0, 3], [90, 1, 0], [90, 2, 3], [90, 0, tenth], [90, 1, tenth]] as const) {
    const { s, id } = town(coins, move, fee), all = optionsFor(s, id).filter(TRIED); let n = 0;
    for (const o of all) { const p = paid(s, id, o.action); if (p === null) continue; n++; expect([o.label, p]).toEqual([o.label, quoted(o)]); } expect(n).toBeGreaterThan(coins > 9 ? 4 : 1);
  }
});
test('without such laws the menu speaks of none, and who cannot pay for the way is told so', () => {
  const free = town(90, 0, 0); for (const o of optionsFor(free.s, free.id)) expect(o.label).not.toMatch(/by law|for the way/);
  const poor = town(1, 2, 0), all = optionsFor(poor.s, poor.id), far = all.filter(o => o.action.type === 'gather' && !/ [01] tiles/.test(o.label)); expect(far.length).toBeGreaterThan(0); for (const o of far) expect(o.why).toMatch(/coins for the way|Nothing is left/);
  expect(all.find(o => o.label.startsWith('Sleep'))!.why).toBeUndefined();
});
test('a fee that hangs on what is still to be filled in is not guessed', () => {
  const { s, id } = town(90, 0, { op: '*', a: { arg: 'qty' }, b: 2 }), c = s.characters[id]!, near = Object.values(s.characters).find(x => x !== c)!; near.pos = { x: c.pos.x + 1, y: c.pos.y };
  const all = optionsFor(s, id).filter(o => o.needs === 'qty'); expect(all.length).toBeGreaterThan(0); for (const o of all) { expect(o.label).toContain('the law may take a fee for it'); expect(quoted(o)).toBe(0); }
});
test('who cannot pay for the way to bed or to a table and for what it costs there, does it where they are', () => {
  for (const [coins, fee] of [[0, 0], [4, 0], [4, 2], [6, 2]] as const) {
    const { s, id } = town(coins, 1, 0), c = s.characters[id]!; s.rules.actions.sleep.coins = fee; c.pos = { x: 48, y: 44 }; expect(optionsFor(s, id).find(o => o.action.type === 'sleep')!.label).toBe(fee ? `Sleep · ${fee} coins by law` : 'Sleep');
    applyTick(s, [{ kind: 'plan', characterId: id, actions: [{ type: 'sleep' }] }]); applyTick(s, []); expect(c.pos).toEqual({ x: 48, y: 44 }); expect(c.status).toBe('asleep');
  }
  for (const [coins, there] of [[4, false], [9, false], [30, true]] as const) {
    const s = createWorld(3, 11, 'settled'), c = Object.values(s.characters)[0]!, inn = Object.values(s.buildings).find(b => b.kind === 'inn')!, r = footprint(s.rules, inn); bringUpToDate(s); for (const o of Object.values(s.characters)) { o.driver = 'human'; o.plan = []; o.current = null; } s.creatures = {};
    c.pos = Array.from({ length: r.h }, (_, i) => ({ x: r.x - 9, y: r.y + i })).find(p => isWalkable(s, p))!; const from = { ...c.pos }; c.needs = { fed: 60, energy: 60, health: 100 }; createItem(s, { kind: 'character', id: c.id }, 'meal', 1); s.treasury += c.coins - coins; c.coins = coins; s.rules.actions.move.coins = 1; s.rules.actions.eat.coins = 2;
    const o = optionsFor(s, c.id).find(o => o.action.type === 'eat' && o.action.item === 'meal')!, p = paid(s, c.id, o.action); expect(p).toBe(quoted(o)); if (!there) expect(p).toBe(2); else expect(p).toBeGreaterThan(5); expect(from).toEqual(c.pos);
  }
});
test('a trip that cannot be paid to its end is refused before the first step, but a town of before replays as it was', () => {
  for (const old of [false, true]) {
    const { s, id } = town(6, 1, 0), c = s.characters[id]!; s.rules.actions.gather.coins = 2; c.pos = { x: 48, y: 44 }; if (old) delete s.sureTrips; const from = { ...c.pos };
    const n = Object.values(s.nodes).filter(n => n.kind === 'berry_bush' && n.amount > 0).sort((a, b) => distance(from, tile(a.pos)) - distance(from, tile(b.pos))).find(n => distance(from, tile(n.pos)) === 6 || distance(from, tile(n.pos)) === 7)!, a: Action = { type: 'gather', targetId: n.id };
    expect(actionError(s, id, a)).toBe(old ? null : 'no_coins'); applyTick(s, [{ kind: 'plan', characterId: id, actions: [a] }]); for (let i = 0; i < 1500; i++) applyTick(s, []); expect(c.pos.x === from.x && c.pos.y === from.y).toBe(!old); expect(c.coins < 6).toBe(old);
  }
});
test('the fee is named for work and for accepting an offer as well', () => {
  const s = marketWorld(), a = s.characters.c1!, b = s.characters.c2!, id = a.id; s.nodes.n1 = { ...field('n1', 2, 5, 5), ownerId: b.id }; s.rules.actions.work_for.coins = 3; s.rules.actions.trade.coins = 3; const look = (who: string, start: string) => optionsFor(s, who).find(o => o.label.startsWith(start))!;
  expect(look(id, `Ask ${b.name} for work`).label).toContain('3 coins by law'); let had = a.coins; applyTick(s, [{ kind: 'plan', characterId: id, actions: [{ type: 'work_for', employerId: b.id, wage: 6 }] }]); for (let i = 0; i < 2000 && (i < 5 || a.current); i++) applyTick(s, []); expect(had - a.coins).toBe(3);
  const yes = look(b.id, `Hire ${a.name}`); expect(yes.label).toBe(`Hire ${a.name} for 6 coins · 3 coins by law`); had = b.coins; applyTick(s, [{ kind: 'plan', characterId: b.id, actions: [yes.action] }]); for (let i = 0; i < 2000 && (i < 5 || b.current); i++) applyTick(s, []); expect(had - b.coins).toBe(9);
  expect(look(id, 'Finish hired work').label).toContain('3 coins by law');
});
test('on the way too, nobody pays for steps towards what they can no longer pay for: after a rise in the price, or in a town of before', () => {
  for (const how of ['law', 'old'] as const) for (const kind of ['sleep', 'move'] as const) {
    const { s, id } = town(how === 'law' ? 40 : 6, 1, 0), c = s.characters[id]!; c.pos = { x: 48, y: 44 }; s.rules.actions.sleep.coins = 2; if (how === 'old') delete s.sureTrips;
    applyTick(s, [{ kind: 'plan', characterId: id, actions: [kind === 'sleep' ? { type: 'sleep' } : { type: 'move', to: { x: 31, y: 35 } }] }]); for (let i = 0; i < 2000 && c.pos.x + c.pos.y > 89; i++) applyTick(s, []); expect(c.current?.phase).toBe('walking');
    if (how === 'law') s.rules.actions.move.coins = 30; else bringUpToDate(s); const at = { ...c.pos }, had = c.coins; for (let i = 0; i < 60; i++) applyTick(s, []);
    expect(c.pos).toEqual(at); expect(c.status).toBe(kind === 'sleep' ? 'asleep' : 'awake'); expect(c.current?.phase).toBe(kind === 'sleep' ? 'doing' : undefined); expect(c.coins).toBe(had); expect(audit(s)).toEqual([]);
  }
});
test('whoever stands on the plot pays for the steps off it: counted before, and the menu warns that another place may cost more', () => {
  for (const [coins, can] of [[2, false], [3, true]] as const) {
    const s = testWorld(), c = s.characters.c1!; s.sureTrips = true; c.pos = { x: 4, y: 4 }; s.rules.actions.move.coins = 1; s.rules.actions.build.coins = 2; s.treasury += c.coins - coins; c.coins = coins; createItem(s, { kind: 'character', id: c.id }, 'plank', 30); createItem(s, { kind: 'character', id: c.id }, 'stone', 30);
    const a: Action = { type: 'build', kind: 'house', at: { x: 4, y: 4 } }; expect(actionError(s, c.id, a)).toBe(can ? null : 'no_coins'); const all: string[] = []; applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [a] }]).forEach(e => all.push(String(e.data.error ?? e.type)));
    for (let i = 0; i < 3000 && c.current; i++) for (const e of applyTick(s, [])) if (e.actorId === c.id) all.push(String(e.data.error ?? e.type)); expect(all).not.toContain('unreachable'); expect(coins - c.coins).toBe(can ? 3 : 0);
    const o = optionsFor(s, c.id).find(o => o.needs === 'site'); if (o) expect(o.label).toContain('each step there costs 1 coin');
  }
});
test('by habit nobody tries one place after another that they cannot pay to get to, and short ways that can be paid are still gone', () => {
  for (const [coins, most] of [[0, 3], [3, 40]] as const) {
    const s = createWorld(7, 11, 'wild'); s.rules.actions.move.coins = 1; for (const c of Object.values(s.characters)) { s.treasury += c.coins - coins; c.coins = coins; } let failed = 0, walked = 0; const from = Object.values(s.characters).map(c => ({ c, p: { ...c.pos } }));
    for (let i = 0; i < 3000; i++) { for (const e of applyTick(s, [])) if (e.type === 'action_failed' && e.data.error === 'no_coins') failed++; for (const f of from) if (f.c.pos.x !== f.p.x || f.c.pos.y !== f.p.y) { walked++; f.p = { ...f.c.pos }; } }
    expect(failed).toBeLessThanOrEqual(most); if (coins) expect(walked).toBeGreaterThan(0); expect(audit(s)).toEqual([]);
  }
});
test('it says whose purse is short: their own, or that of the town', () => {
  for (const [mine, towns, why] of [[2, 250, 'You do not have enough coins.'], [3, 250, undefined], [3, 0, 'The town does not have enough coins to pay for that now.']] as const) {
    const s = marketWorld(), c = s.characters.c1!; s.sureTrips = true; s.buildings.b1!.condition = 40; s.ledger.coins += towns - s.treasury + mine - c.coins; s.treasury = towns; c.coins = mine; s.rules.actions.work_for.coins = 3;
    expect(optionsFor(s, c.id).find(o => o.label.startsWith('Work for the town'))!.why).toBe(why);
  }
});
test('whoever cannot pay for the steps to a plot does not have every plot looked at closely, with or without a plan of the town', () => {
  const poorer: Expr = { op: 'max', a: 0, b: { op: '-', a: 1, b: { stat: 'coins', of: 'actor' } } };
  for (const planned of [false, true]) for (const move of [1, poorer]) {
    const { s, id } = town(0, 0, 0), c = s.characters[id]!, home = s.buildings[c.homeId!]!.pos; c.troubles = { rough_night: 9 }; s.rules.actions.move.coins = move; s.sureTrips = true;
    if (planned) s.plan = { areas: { homes: { x: home.x - 12, y: home.y - 12, w: 26, h: 26, by: id, why: 'x', against: [] } } };
    // Every close look at a plot asks first whether building is allowed at all.
    let looks = 0; Object.defineProperty(s.rules.actions.build, 'enabled', { get: () => (looks++, true) });
    const near = placeFor(s, c, 'house'); if (near) expect(actionError(s, id, { type: 'build', kind: 'house', at: near, why: '-' })).toBeNull(); expect(looks).toBeLessThan(60);
    c.coins = 200; s.treasury -= 200; const at = placeFor(s, c, 'house'); expect(at).toBeDefined(); expect(actionError(s, id, { type: 'build', kind: 'house', at: at!, why: '-' })).toBeNull();
  }
});
