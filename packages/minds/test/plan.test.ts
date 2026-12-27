import { TICKS_PER_DAY as DAY, type RuleChange, type WorldState } from '@metaville/shared';
import { applyTick, createItem, createWorld, lawful, measure, nextArea } from '@metaville/sim';
import { expect, test } from 'vitest';
import { digestText, lawsText, readReply, retell, reviewPrompt, thoughtPrompt, townNews } from '../src/index';

const RULE: RuleChange = { in: 'offices', key: 'planner', to: { name: 'Planner', chosenBy: 'vote', seats: 1, days: 7, powers: ['plan'] } };
const json = (x: unknown): string => JSON.stringify(x), told = (s: WorldState, id: string): string => thoughtPrompt(s, id, { days: [], notes: [], recent: [] }, 'x').at(-1)!.content;
function town() {
  const s = createWorld(1, 11, 'wild'), r = lawful(s, [RULE]); if (!r.ok) throw new Error(r.reason); s.rules = r.rules; const all = Object.values(s.characters); for (const c of all) { c.driver = 'human'; c.troubles = { unsold: 1 }; }
  for (let i = 0; i < 3000; i++) applyTick(s, []); Object.assign(s.offices!.planner!, { holders: [all[0]!.id], until: s.tick + 5 * DAY }); createItem(s, { kind: 'character', id: all[0]!.id }, 'wood', 6); return { s, a: all[0]!, b: all[1]! };
}
test('whoever plans is told what is called for and exactly how, and nobody else is', () => {
  const { s, a, b } = town(), t = told(s, a.id), act = JSON.parse(t.match(/\{"type":"build","area".*?\}(?:,"w".*?\})?/)![0]) as object, n = nextArea(s, a)!;
  expect(act).toEqual({ type: 'build', area: 'square', at: { x: n.x, y: n.y }, w: n.w, h: n.h, why: n.why }); expect(readReply(s, a.id, json({ thought: 'x', actions: [act] }))).toMatchObject({ ok: true, actions: [act] });
  expect(t).not.toContain('You are the Planner: you may have one thing'); expect(told(s, b.id)).not.toContain('Ground set aside');
});
test('everyone is told what ground is meant for and how to speak against it, in words that are read back', () => {
  const { s, a, b } = town(); s.plan = { areas: { homes: { x: 10, y: 20, w: 12, h: 8, by: a.id, why: '9 people live in huts', against: [a.id] } } }; const t = told(s, b.id);
  expect(t).toContain('For homes: x 10 to 21, y 20 to 27, set aside because 9 people live in huts. Of the known kinds only house and hut may be built there; so may new kinds. What stands there already may stay and be repaired. 1 speaks against it.');
  const say = { type: 'petition', area: 'homes', stance: 'against', text: 'Too far from the water.' }; expect(t).toContain('{"type":"petition","area":"homes","stance":"against"'); expect(readReply(s, b.id, json({ thought: 'x', actions: [say] }))).toMatchObject({ ok: true, actions: [say] });
  expect(json(readReply(s, b.id, json({ thought: 'x', actions: [{ ...say, area: 'farms' }] })))).toContain('farms');
  expect(digestText(s, { now: measure(s), dayAgo: null, threeDaysAgo: null, past: [], pending: [], events: [], lastReviews: [], rhythm: '' } as never)).toContain('Ground for homes: 12 by 8 tiles, set aside because 9 people live in huts; 1 speak against it.');
});
test('the power to plan is offered to the world mind, and told in the laws and the news', () => {
  const { s, a } = town(); expect(reviewPrompt(s, { now: measure(s), dayAgo: null, threeDaysAgo: null, past: [], pending: [], events: [], lastReviews: [], rhythm: '' } as never)[0]!.content).toContain('"plan": to set ground aside'); expect(lawsText(s.rules)).toContain('may set ground aside for one use');
  const e = (type: string, data: object, actorId?: string) => ({ tick: 1, type, ...(actorId ? { actorId } : {}), data }) as never;
  expect(townNews(s, [e('area_marked', { use: 'homes', why: 'many have no home' }, a.id), e('area_lifted', { use: 'square', by: 'many' }), e('petitioned', { area: 'homes', title: 'the ground for homes', stance: 'against', text: 'No.' }, a.id)])).toEqual([`${a.name} set ground aside for homes, because many have no home.`, 'The ground for the town square is free again: more than half of the town was against it.', `${a.name} speaks against the ground for homes: "No."`]);
  expect(retell(s, e('petitioned', { area: 'homes', title: 'the ground for homes', stance: 'against', text: 'No.' }, a.id), a.id)).toBe('You spoke against the ground for homes: "No."');
});
test('with a whole plan a prompt is still short', () => {
  const { s, a } = town(), area = { x: 10, y: 20, w: 12, h: 8, by: a.id, why: 'x'.repeat(100), against: [a.id] }; s.plan = { areas: { square: area, homes: area, works: area, farms: area } };
  expect(thoughtPrompt(s, a.id, { days: [], notes: [], recent: [] }, 'x').map(m => m.content).join('').length).toBeLessThan(14_000);
});
test('only whom it touches, or who hears a complaint, is shown how to speak against ground', () => {
  const { s, a, b } = town(), home = s.buildings[b.homeId!]!, form = (id: string) => told(s, id).match(/\{"type":"petition","area".*?\}/)?.[0];
  s.plan = { areas: { homes: { x: 1, y: 1, w: 8, h: 8, by: a.id, why: 'x', against: [] }, square: { x: home.pos.x, y: home.pos.y, w: 8, h: 8, by: a.id, why: 'x', against: [] } } };
  expect(form(b.id)).toContain('"area":"square"'); expect(told(s, b.id)).toContain('Your home stands on the ground for the town square'); const c = Object.values(s.characters)[8]!; expect(form(c.id)).toBeUndefined();
  s.plan.areas.square!.against = [b.id]; expect(form(c.id)).toContain('"area":"square"');
});
test('whoever plans is told what a square has to hold, once there is a market', () => {
  const { s, a } = town(), says = 'A square has to hold the market and at least half of the free ground right beside it.'; const hut = Object.values(s.buildings).at(-1)!; hut.kind = 'hut'; for (const b of Object.values(s.buildings)) if (b.kind === 'market') b.kind = 'hut';
  expect(told(s, a.id)).not.toContain(says); hut.kind = 'market'; expect(told(s, a.id)).toContain(says);
});
