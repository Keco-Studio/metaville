import { expect, test } from 'vitest';
import type { Character, WorldState } from '@metaville/shared';
import { createItem, createWorld } from '@metaville/sim';
import { observe, readReply } from '../src/index';

const empty = { days: [], notes: [], recent: [] }, NONE = 'Nobody in town has any medicine now, and it cannot be made before a healing house stands: do not ask for it.';
function hurt(): { s: WorldState; me: Character; other: Character } {
  const s = createWorld(7, 11, 'wild'), all = Object.values(s.characters), me = all.find(c => c.job === 'hunter')!, other = all.find(c => c.job === 'healer')!; me.hurtUntil = s.tick + 90000; me.coins = 40; return { s, me, other };
}
const plan = (s: WorldState, id: string, ...actions: object[]) => readReply(s, id, JSON.stringify({ thought: 'I need a bottle.', actions }));
// Thirty of ninety-eight proposals in two days asked for medicine, in a town that had none and could make none.
test('the hurt and the ill are told when there is no medicine to be had', () => {
  const { s, me, other } = hurt(); expect(observe(s, me.id, empty)).toContain(NONE); delete me.hurtUntil; expect(observe(s, me.id, empty)).not.toContain(NONE); me.illUntil = s.tick + 9000; expect(observe(s, me.id, empty)).toContain(NONE);
  createItem(s, { kind: 'character', id: other.id }, 'medicine', 1); expect(observe(s, me.id, empty)).not.toContain('Nobody in town has any medicine');
});
test('nobody proposes a swap for what is nowhere to be had', () => {
  const { s, me, other } = hurt(), ask = { type: 'trade', targetId: other.id, give: { item: null, qty: 0, coins: 10 }, want: { item: 'medicine', qty: 1, coins: 0 } }, rest = { type: 'wait', ticks: 300 };
  expect(plan(s, me.id, ask)).toEqual({ ok: false, why: 'Nobody in town has medicine, and nobody can make it now. Do something else than ask for it.' }); expect(plan(s, me.id, ask, rest)).toMatchObject({ ok: true, actions: [rest] });
  // An order on the board may wait for it, and what somebody has, or could make, may be asked for.
  expect(plan(s, me.id, { type: 'post_offer', side: 'buy', item: 'medicine', qty: 1, unitPrice: 8 }).ok).toBe(true); expect(plan(s, me.id, { ...ask, want: { item: 'plank', qty: 1, coins: 0 } }).ok).toBe(true);
  createItem(s, { kind: 'character', id: other.id }, 'medicine', 1); expect(plan(s, me.id, ask)).toMatchObject({ ok: true, actions: [ask] });
  const t = hurt(), any = Object.values(t.s.buildings)[0]!; t.s.buildings.b900 = { ...any, id: 'b900', kind: 'healer', ownerId: other.id }; expect(plan(t.s, t.me.id, ask).ok).toBe(true);
});
