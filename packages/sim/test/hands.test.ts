import { TICKS_PER_DAY, type Character, type WorldEvent, type WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, createItem, createWorld, holderOf, countItem, routinePlan } from '../src/index';

// For forty days nobody in six towns hired anybody: Oren baked with nine hundred coins beside people who had none.

/** A baker with plenty and flour to bake, and somebody beside them with next to nothing and nothing to do. */
function town(purse = 5, flour = 5): { s: WorldState; boss: Character; hand: Character } {
  const s = createWorld(19, 25, 'wild'); s.tick = 12 * TICKS_PER_DAY + 9 * 3000; const all = Object.values(s.characters), boss = all.find(c => c.job === 'baker')!, hand = all.find(c => c.job === 'miner')!;
  s.buildings = { ...Object.fromEntries(Object.entries(s.buildings).filter(([, b]) => b.kind === 'hut')), b900: { id: 'b900', kind: 'market', pos: { x: 2, y: 2 }, ownerId: null, condition: 100 }, b901: { id: 'b901', kind: 'bakery', pos: { x: 10, y: 2 }, ownerId: boss.id, condition: 100 } };
  for (const c of all) { c.needs = { fed: 95, energy: 95, health: 100 }; c.status = 'awake'; c.items = []; c.troubles = {}; c.driver = 'human'; } s.ledger.items = {}; s.piles = {}; s.nodes = {};
  const set = (c: Character, n: number): void => { s.treasury += c.coins - n; c.coins = n; }; for (const c of all) set(c, 30); set(boss, 200); set(hand, purse);
  createItem(s, holderOf(boss), 'flour', flour); createItem(s, holderOf(boss), 'bread', 4); createItem(s, holderOf(hand), 'bread', 3); boss.pos = { x: 14, y: 9 }; hand.pos = { x: 16, y: 9 }; for (const c of [boss, hand]) c.driver = 'routine'; return { s, boss, hand };
}
const live = (s: WorldState, ticks: number): WorldEvent[] => { const all: WorldEvent[] = []; for (let i = 0; i < ticks; i++) all.push(...applyTick(s, [])); return all; };
const asks = (s: WorldState, c: Character): boolean => { const a = routinePlan(s, c.id)[0]; return a?.type === 'work_for' && a.employerId !== 'treasury'; };

test('whoever has next to nothing asks somebody with plenty for work, does it with what is there, and is paid a fair part of it', () => {
  const { s, boss, hand } = town(), e = live(s, 4000), done = e.find(x => x.type === 'worked'); expect(done).toMatchObject({ actorId: hand.id, targetId: boss.id });
  const wage = Number(done!.data.wage); expect(e.find(x => x.type === 'hired')).toMatchObject({ actorId: boss.id, targetId: hand.id }); expect(wage).toBeGreaterThanOrEqual(4); expect(wage).toBeLessThanOrEqual(11);
  // It was baking, not three grain from the field.
  expect(countItem(s, holderOf(boss), 'flour')).toBeLessThan(5); expect(s.buildings.b901!.used).toBeGreaterThan(12 * TICKS_PER_DAY); expect(e.filter(x => x.type === 'worked')).toHaveLength(1);
});
test('nobody asks who can do without, or asks somebody who has little, nothing to be done, or a helper already', () => {
  const t = town(); t.s.tick += 0; expect(asks(t.s, t.hand)).toBe(true);
  const no = (change: (t: ReturnType<typeof town>) => void, purse = 5, flour = 5): void => { const x = town(purse, flour); change(x); expect(asks(x.s, x.hand)).toBe(false); };
  no(() => {}, 80); no(() => {}, 5, 0); no(x => { x.s.treasury += 170; x.boss.coins = 30; }); no(x => { x.boss.status = 'asleep'; }); no(x => { x.hand.hurtUntil = x.s.tick + 9000; }); no(x => { x.s.tick += 12 * 3000; });
  // The shelf is full: more of it would help nobody.
  no(x => { createItem(x.s, holderOf(x.boss), 'bread', 12); });
  no(x => { const id = 'p900', w = { item: null, qty: 0, coins: 0 }, other = Object.values(x.s.characters).find(c => c.job === 'healer')!; x.s.proposals[id] = { id, kind: 'work', from: other.id, to: x.boss.id, give: w, want: { ...w, coins: 5 }, items: [], coins: 5, expiresTick: x.s.tick + 3000 }; x.boss.coins -= 5; });
  no(x => { x.s.rules = { ...x.s.rules, actions: { ...x.s.rules.actions, work_for: { ...x.s.rules.actions.work_for, enabled: false } } }; });
});
test('the one who hires leaves the work to the helper, pays no more than it is worth, and asking again waits a day', () => {
  const { s, boss, hand } = town(); boss.driver = 'human'; const e = live(s, 1700); const asked = e.filter(x => x.type === 'work_proposed'); expect(asked).toHaveLength(1); expect(live(s, 6000).filter(x => x.type === 'work_proposed' && x.targetId === boss.id)).toEqual([]);
  const t = town(); t.hand.driver = 'human'; const ask = (wage: number): boolean => { const x = town(); x.hand.driver = 'human'; applyTick(x.s, [{ kind: 'plan', characterId: x.hand.id, actions: [{ type: 'work_for', employerId: x.boss.id, wage }] }]); return live(x.s, 900).some(ev => ev.type === 'hired'); }; expect(ask(10)).toBe(true); expect(ask(60)).toBe(false);
  const u = town(), ev: WorldEvent[] = []; while (!ev.some(x => x.type === 'hired') && u.s.tick < 14 * TICKS_PER_DAY) ev.push(...applyTick(u.s, [])); const flour = countItem(u.s, holderOf(u.boss), 'flour'); let baked = 0; for (let i = 0; i < 1400; i++) baked += applyTick(u.s, []).filter(x => x.type === 'item_crafted' && x.actorId === u.boss.id).length; expect(baked).toBe(0); expect(flour).toBeGreaterThan(1);
  expect(hand.coins).toBeGreaterThanOrEqual(0); expect(audit(s).filter(x => x.startsWith('coins'))).toEqual([]);
});
