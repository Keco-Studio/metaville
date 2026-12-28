import { expect, test } from 'vitest';
import type { Character, WorldState } from '@metaville/shared';
import { createItem, createWorld } from '@metaville/sim';
import { observe, readReply } from '../src/index';

const empty = { days: [], notes: [], recent: [] };
/** New land, where no healing house stands, and a healer with herbs. */
function wild(): { s: WorldState; h: Character; w: Character } {
  const s = createWorld(7, 11, 'wild'), all = Object.values(s.characters), h = all.find(c => c.job === 'healer')!, w = all.find(c => c.job === 'hunter')!; w.hurtUntil = s.tick + 90000; createItem(s, { kind: 'character', id: h.id }, 'herbs', 9); return { s, h, w };
}
const plan = (s: WorldState, id: string, ...actions: object[]) => readReply(s, id, JSON.stringify({ thought: 'Brew first.', actions }));
const brew = { type: 'craft', recipe: 'medicine', targetId: null }, rest = { type: 'wait', ticks: 500 };

// Halden meant to brew medicine more than fifty times in a day, with 35 herbs and no healing house, while Kell lay wounded.
test('whoever has all it takes but the workshop is told so', () => {
  const { s, h } = wild(), line = 'You cannot make medicine now: that takes a healing house, and none stands here.'; expect(observe(s, h.id, empty)).toContain(line);
  // Once there is a reason they are shown how to begin, and while it is being built they are told that.
  h.troubles = { untreated: 2 }; expect(observe(s, h.id, empty)).toContain(line); expect(observe(s, h.id, empty)).toContain('You have a reason to build a healing house');
  const any = Object.values(s.buildings)[0]!; s.buildings.b900 = { ...any, id: 'b900', kind: 'healer', ownerId: h.id, site: { step: 1, stock: [], coins: 0 } as never }; expect(observe(s, h.id, empty)).toContain('One is being built.');
  delete s.buildings.b900!.site; expect(observe(s, h.id, empty)).not.toContain('that takes a healing house');
});
test('a trade that can do its work by hand is not told that it cannot', () => {
  const { s } = wild(), b = Object.values(s.characters).find(c => c.job === 'baker')!; createItem(s, { kind: 'character', id: b.id }, 'flour', 9); createItem(s, { kind: 'character', id: b.id }, 'grain', 9); expect(observe(s, b.id, empty)).not.toContain('and none stands here');
});
test('a plan to make something without its workshop is turned down with the reason, and what else was planned goes on', () => {
  const { s, h, w } = wild(), r = plan(s, h.id, brew); expect(r).toEqual({ ok: false, why: 'Medicine takes a healing house, and none stands here. Nobody can make it now. Do something else.' });
  const cook = Object.values(s.characters).find(c => c.job === 'cook')!; expect(plan(s, cook.id, { type: 'craft', recipe: 'meal', targetId: null })).toMatchObject({ ok: false, why: expect.stringContaining('takes an inn, and none stands here') });
  // What was to be done with it falls away too.
  expect(plan(s, h.id, brew, { type: 'eat', item: 'medicine' }, { type: 'give', targetId: w.id, item: 'medicine', qty: 1 }, rest)).toMatchObject({ ok: true, actions: [rest] });
  expect(plan(s, h.id, brew, { type: 'eat', item: 'medicine' }).ok).toBe(false);
  createItem(s, { kind: 'character', id: h.id }, 'medicine', 1); expect(plan(s, h.id, brew, { type: 'eat', item: 'medicine' })).toMatchObject({ ok: true, actions: [{ type: 'eat', item: 'medicine' }] });
  const any = Object.values(s.buildings)[0]!; s.buildings.b900 = { ...any, id: 'b900', kind: 'healer', ownerId: h.id }; expect(plan(s, h.id, { ...brew, targetId: 'b900' })).toMatchObject({ ok: true, actions: [{ type: 'craft', targetId: 'b900' }] });
});
