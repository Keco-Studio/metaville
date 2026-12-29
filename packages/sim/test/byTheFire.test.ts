import type { Action, Character, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { actionError, applyTick, audit, createItem, createWorld, deserialize, distance, footprint, hashState, isWalkable, optionsFor, routinePlan, serialize, bringUpToDate } from '../src/index';

const bake: Action = { type: 'craft', recipe: 'bread_by_hand', targetId: null }, split: Action = { type: 'craft', recipe: 'plank_by_hand', targetId: null };
/** Somebody with grain and wood, some way from their home, and nobody else about. */
function away(land: 'wild' | 'settled' = 'wild') {
  const s = createWorld(7, 11, land), c = Object.values(s.characters).find(x => x.homeId && s.buildings[x.homeId])!, at = footprint(s.rules, s.buildings[c.homeId!]!); for (const o of Object.values(s.characters)) { o.driver = 'human'; o.plan = []; o.current = null; }
  s.creatures = {}; c.needs = { fed: 90, energy: 100, health: 100 }; createItem(s, { kind: 'character', id: c.id }, 'grain', 4); createItem(s, { kind: 'character', id: c.id }, 'wood', 2); return { s, c, at };
}
function made(s: WorldState, c: Character, a: Action): { x: number; y: number } | undefined { for (let t = 0; t < 4000; t++) for (const e of applyTick(s, t ? [] : [{ kind: 'plan', characterId: c.id, actions: [a] }])) if (e.type === 'item_crafted' && e.actorId === c.id) return { ...c.pos }; return undefined; }
const stray = (s: WorldState, c: Character): void => { applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [{ type: 'move', to: { x: 48, y: 44 } }] }]); for (let t = 0; t < 2500; t++) applyTick(s, []); };

test('bread is baked over the fire at home, not in the middle of a field; a plank is split anywhere', () => {
  const t = away(); stray(t.s, t.c); expect(distance(t.c.pos, t.at)).toBeGreaterThan(1); const from = { ...t.c.pos }; expect(distance(made(t.s, t.c, split)!, { ...from, w: 1, h: 1 })).toBeLessThan(3);
  expect(distance(made(t.s, t.c, bake)!, t.at)).toBe(1); expect(audit(t.s)).toEqual([]);
});
test('whoever has no home bakes where they are', () => {
  const t = away(); stray(t.s, t.c); t.c.homeId = null; const from = { ...t.c.pos }; expect(distance(made(t.s, t.c, bake)!, { ...from, w: 1, h: 1 })).toBeLessThan(3);
});
test('by habit nobody sets out to bake who cannot pay for the way home', () => {
  const t = away(); stray(t.s, t.c); t.s.nodes = {}; t.s.offers = {}; t.s.treasury += t.c.coins - 5; t.c.coins = 5; t.c.driver = 'routine'; const plans = () => Array.from({ length: 40 }, () => routinePlan(t.s, t.c.id)).some(p => p.some(a => a.type === 'craft' && a.recipe === 'bread_by_hand'));
  expect(plans()).toBe(true); t.s.rules.actions.move = { ...t.s.rules.actions.move, coins: 5 }; expect(plans()).toBe(false);
});
test('naming some building changes nothing: it is the fire at home, and for the homeless their own', () => {
  for (const home of [true, false]) for (const nth of [0, 1, 2]) {
    const t = away(); stray(t.s, t.c); const from = { ...t.c.pos, w: 1, h: 1 }, target = [t.c.homeId!, ...Object.keys(t.s.buildings).filter(b => b !== t.c.homeId)][nth]!; if (!home) t.c.homeId = null;
    const a = { ...bake, targetId: target } as Action; expect(actionError(t.s, t.c.id, a)).toBeNull(); expect(distance(made(t.s, t.c, a)!, home ? t.at : from)).toBeLessThan(home ? 2 : 3);
  }
});
test('nobody sets out to bake who cannot pay for the way home, and the menu says how far it is and what the way costs', () => {
  for (const [coins, far] of [[0, true], [4, true], [31, true], [32, true], [80, true], [0, false]] as const) {
    const t = away(); if (far) stray(t.s, t.c); else made(t.s, t.c, bake); t.s.treasury += t.c.coins - coins; t.c.coins = coins; t.s.rules.actions.move = { ...t.s.rules.actions.move, coins: 1 }; const way = distance(t.c.pos, t.at) - 1, can = coins >= way;
    const o = optionsFor(t.s, t.c.id).find(o => o.action?.type === 'craft' && o.action.recipe === 'bread_by_hand')!; expect(o.label).toBe(far ? `Make 1 Bread · takes 2 grain · over a fire of twigs at home, ${way + 1} tiles, ${way} coins for the way` : 'Make 1 Bread · takes 2 grain · over a fire of twigs at home'); expect(o.why).toBe(can ? undefined : 'You do not have enough coins for the way home.');
    const from = { ...t.c.pos }, at = made(t.s, t.c, bake); if (can) expect(distance(at!, t.at)).toBe(1); else { expect(at).toBeUndefined(); expect(t.c.pos).toEqual(from); expect(t.c.coins).toBe(coins); } expect(audit(t.s)).toEqual([]);
  }
});
test('where walking is forbidden they bake where they are, and a ruined home still has its fire', () => {
  const t = away(); stray(t.s, t.c); const from = { ...t.c.pos, w: 1, h: 1 }; t.s.rules.actions.move = { ...t.s.rules.actions.move, enabled: false }; expect(distance(made(t.s, t.c, bake)!, from)).toBeLessThan(3);
  const r = away(); r.s.buildings[r.c.homeId!]!.condition = 0; stray(r.s, r.c); expect(distance(made(r.s, r.c, bake)!, r.at)).toBe(1);
});
test('a town of before goes on as it was until it is brought up to date, and a loaf begun by then is finished where it was begun', () => {
  const t = away(); delete t.s.homeFires; stray(t.s, t.c); const from = { ...t.c.pos, w: 1, h: 1 }; applyTick(t.s, [{ kind: 'plan', characterId: t.c.id, actions: [bake, bake] }]); for (let i = 0; i < 900; i++) applyTick(t.s, []); expect(t.c.current?.phase).toBe('doing'); expect(distance(t.c.pos, from)).toBeLessThan(3); const left = t.c.current!.ticksLeft;
  const again = deserialize(serialize(t.s)); expect(hashState(again)).toBe(hashState(t.s)); bringUpToDate(again); const once = hashState(again); bringUpToDate(again); expect(hashState(again)).toBe(once);
  const c = again.characters[t.c.id]!, loaves: { after: number; far: number }[] = []; let w = again; for (let i = 1; i < 6000; i++) { if (i === 20) { w = deserialize(serialize(w)); bringUpToDate(w); } for (const e of applyTick(w, [])) if (e.type === 'item_crafted' && e.actorId === c.id) loaves.push({ after: i, far: distance(w.characters[c.id]!.pos, t.at) }); }
  expect(loaves).toHaveLength(1); expect(loaves[0]!.after).toBeLessThanOrEqual(left + 1); expect(loaves[0]!.far).toBeGreaterThan(1); expect(audit(w)).toEqual([]);
});
test('a loaf only planned before, or still on the way to where it was to be made, is let go, and costs no walk; one chosen now is baked at home', () => {
  const move: Action = { type: 'move', to: { x: 50, y: 44 } }, wait: Action = { type: 'wait', ticks: 200 };
  for (const walking of [false, true]) {
    const t = away(); delete t.s.homeFires; stray(t.s, t.c); t.s.rules.actions.move = { ...t.s.rules.actions.move, coins: 1 }; const coins = t.c.coins;
    t.c.current = walking ? { action: bake, path: [{ x: 49, y: 44 }], phase: 'walking', ticksLeft: 5, repaths: 0 } : { action: wait, path: [], phase: 'doing', ticksLeft: 100, repaths: 0 }; t.c.plan = [bake, split, { ...bake, targetId: t.c.homeId } as Action, move];
    bringUpToDate(t.s); expect(t.c.plan).toEqual([split, move]); expect(t.c.current?.action).toEqual(walking ? undefined : wait); const s = deserialize(serialize(t.s)), c = s.characters[t.c.id]!; bringUpToDate(s); const got: unknown[] = [];
    for (let i = 0; i < 3000; i++) for (const e of applyTick(s, [])) if (e.type === 'item_crafted' && e.actorId === c.id) got.push(e.data.item); expect(got).toEqual(['plank']); expect(coins - c.coins).toBe(2); expect(distance(made(s, c, bake)!, t.at)).toBe(1); expect(audit(s)).toEqual([]);
  }
});
test('the price quoted for the way home is the price paid, whichever way they take, and from behind the house too', () => {
  const t = away(); t.s.travel = true; t.c.homeId = Object.keys(t.s.buildings)[0]!; const at = footprint(t.s.rules, t.s.buildings[t.c.homeId]!), x0 = at.x + 1, y0 = at.y + at.h; let round = 0, quoted = 0; const ways = new Set<number>();
  // Four rows of a field before the door: the quick way goes round it, the short way through.
  for (let x = x0 - 3; x <= x0 + 3; x++) for (let y = y0 + 2; y <= y0 + 5; y++) if (isWalkable(t.s, { x, y })) t.s.terrain[y * t.s.width + x] = 'soil';
  t.s.rules.actions.move = { ...t.s.rules.actions.move, coins: 1 };
  for (const pos of [{ x: x0, y: y0 + 8 }, { x: x0 - 3, y: y0 + 7 }, { x: at.x - 1, y: at.y }, { x: at.x + at.w, y: at.y }, { x: at.x, y: at.y - 1 }, { x: at.x + 1, y: at.y - 1 }]) if (isWalkable(t.s, pos)) for (const coins of [6, 7, 8, 9, 10, 11, 12, 13, 14, 40]) {
    const s = deserialize(serialize(t.s)), c = s.characters[t.c.id]!; c.pos = { ...pos }; s.treasury += c.coins - coins; c.coins = coins; const o = optionsFor(s, c.id).find(o => o.action?.type === 'craft' && o.action.recipe === 'bread_by_hand')!; if (o.why) continue;
    const say = Number(/(\d+) coins? for the way/.exec(o.label)?.[1] ?? 0); if (distance(pos, at) <= 1 && say > 0) round++; expect(made(s, c, bake)).toBeDefined(); expect([pos, coins, coins - c.coins]).toEqual([pos, coins, say]); quoted++; if (pos.y === y0 + 8) ways.add(say);
  }
  expect(quoted).toBeGreaterThan(10); expect(round).toBeGreaterThan(0); expect(ways.size).toBe(2);
});
test('while an old loaf is finished where it was begun, a new one is quoted, refused and baked as any other', () => {
  for (const coins of [4, 31, 32, 80]) {
    const t = away(); delete t.s.homeFires; stray(t.s, t.c); t.s.rules.actions.move = { ...t.s.rules.actions.move, coins: 1 }; t.s.treasury += t.c.coins - coins; t.c.coins = coins; applyTick(t.s, [{ kind: 'plan', characterId: t.c.id, actions: [bake] }]); for (let i = 0; i < 400; i++) applyTick(t.s, []);
    bringUpToDate(t.s); const s = deserialize(serialize(t.s)), c = s.characters[t.c.id]!; expect(c.current).toMatchObject({ anywhere: true, phase: 'doing' }); const way = distance(c.pos, t.at) - 1, can = coins >= way;
    const o = optionsFor(s, c.id).find(o => o.action?.type === 'craft' && o.action.recipe === 'bread_by_hand')!; expect(o.label).toContain(`${way} coins for the way`); expect(o.why).toBe(can ? undefined : 'You do not have enough coins for the way home.'); expect(actionError(s, c.id, bake)).toBe(can ? null : 'no_coins');
    const got: number[] = []; c.plan = [bake]; for (let i = 0; i < 4500; i++) for (const e of applyTick(s, [])) if (e.type === 'item_crafted' && e.actorId === c.id) got.push(distance(c.pos, t.at)); expect(got).toEqual(can ? [way + 1, 1] : [way + 1]); expect(coins - c.coins).toBe(can ? way : 0); expect(audit(s)).toEqual([]);
  }
});
