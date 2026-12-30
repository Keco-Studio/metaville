import { TICKS_PER_DAY, type Character, type WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, createWorld, routinePlan } from '../src/index';
import { RESIDENTS } from '../src/residents';
import { newWishes } from '../src/residents';
import { shelterOf } from '../src/shelter';
import { dayOut, waysOf } from '../src/ways';

const like = (personality: string): ReturnType<typeof waysOf> => waysOf({ personality });
test('what is said of somebody is how they live, and hardly two of the townspeople live alike', () => {
  expect(like('Cheerful, lazy, and lucky').sits).toBe(2); expect(like('Boastful, hard-working, and easily hurt').sits).toBe(0); expect(like('Curious, a gossip').company).toBeGreaterThan(0); expect(like('Quiet, blunt, and dislikes crowds')).toMatchObject({ company: 0, shore: 4 });
  expect(new Set(RESIDENTS.map(r => JSON.stringify(waysOf(r)))).size).toBeGreaterThan(15); expect(like('')).toMatchObject({ rises: 6, company: 0, roams: 0, bold: false });
});
/** Somebody well fed who has nothing the matter with them, at that hour. */
const at = (hour: number, personality: string, change: (s: WorldState, c: Character) => void = () => {}) => { const s = createWorld(3, 11, 'wild'), c = Object.values(s.characters)[0]!; s.tick = Math.round((24 + hour) * 3000); c.personality = personality; c.needs = { fed: 90, energy: 50, health: 100 }; change(s, c); return routinePlan(s, c.id)[0]?.type; };
test('some stay up when others are in bed, and are slow in the morning; hunger and weariness go before that', () => {
  const owl = 'Loud and playful', lark = 'Patient, hard-working, and prepared'; expect(at(22.5, owl)).toBe('wait'); expect(at(22.5, lark)).toBe('sleep'); expect(at(7, owl, s => { delete s.sharper; })).toBe('wait');
  expect(at(22.5, owl, (_, c) => { c.needs.energy = 10; })).toBe('sleep'); expect(at(22.5, owl, s => { delete s.selves; })).toBe('sleep'); expect(at(3, owl)).toBe('sleep');
});
test('now and then a morning goes into something else than their trade, and the same morning for as long as it lasts', () => {
  const s = createWorld(3, 25, 'wild'), all = Object.values(s.characters); let out = 0;
  for (let d = 1; d < 21; d++) for (const c of all) { s.tick = d * TICKS_PER_DAY + 7 * 3000; const a = dayOut(s, c); s.tick += 9000; expect(dayOut(s, c)).toBe(a); s.tick += 9000; expect(dayOut(s, c)).toBeNull(); if (a) { out++; expect(a).not.toBe(c.job); } }
  expect(out).toBeGreaterThan(50); expect(out).toBeLessThan(200);
});
/** The mornings of some weeks, without what lies between them. */
function weeks(n: 11 | 25, change: (s: WorldState) => void = () => {}, seed = 5): { s: WorldState; turns: { day: number; from: string; to: string; id: string }[] } {
  const s = createWorld(seed, n, 'wild'), turns: { day: number; from: string; to: string; id: string }[] = []; change(s);
  for (let day = 1; day <= 40; day++) { for (const c of Object.values(s.characters)) { c.needs = { fed: 90, energy: 90, health: 100 }; c.status = 'awake'; c.current = null; c.plan = [{ type: 'wait', ticks: 900 }]; } s.tick = day * TICKS_PER_DAY + 7 * 3000 - 1; for (const e of applyTick(s, [])) if (e.type === 'new_trade') turns.push({ day, from: String(e.data.from), to: String(e.data.to), id: e.actorId! }); }
  return { s, turns };
}
const trades = (s: WorldState): string[] => Object.values(s.characters).filter(c => !c.visit).map(c => c.job).sort();
test('where there is one of each, two who would both like it change places, and the town goes without nothing', () => {
  const before = trades(createWorld(5, 11, 'wild')), { s, turns } = weeks(11); expect(turns.length).toBeGreaterThan(3); expect(trades(s)).toEqual(before); expect(audit(s)).toEqual([]);
  for (const t of turns) { expect(turns.some(x => x.day === t.day && x.from === t.to && x.to === t.from)).toBe(true); expect(['fisher', 'forager', 'woodcutter', 'miner', 'hunter']).toContain(t.to); if (t.to === 'hunter') expect(waysOf(s.characters[t.id]!).bold).toBe(true); }
});
test('nobody who is played, thinks for themselves or was sent by somebody is made to change, and neither is anybody in a town of old', () => {
  for (const driver of ['human', 'ai'] as const) expect(weeks(11, s => { for (const c of Object.values(s.characters)) c.driver = driver; }).turns).toEqual([]);
  expect(weeks(11, s => { for (const c of Object.values(s.characters)) c.joined = true; }).turns).toEqual([]); expect(weeks(11, s => { delete s.selves; }).turns).toEqual([]);
});
test('whoever likes their bed sleeps in at home, and gets up at once for hunger or an empty purse', () => {
  const wakes = (personality: string, change: (c: Character) => void = () => {}): number => {
    const s = createWorld(3, 11, 'wild'), c = Object.values(s.characters)[0]!, b = s.buildings[c.homeId!]!; s.creatures = {}; c.personality = personality; c.coins = 100; c.pos = { x: b.pos.x, y: b.pos.y + 3 }; s.tick = TICKS_PER_DAY + 4 * 3000; c.status = 'asleep'; c.plan = []; c.current = { action: { type: 'sleep' }, path: [], phase: 'doing', ticksLeft: 5, repaths: 0 }; c.needs = { fed: 95, energy: 99, health: 100 }; change(c);
    while (c.status === 'asleep' && s.tick < TICKS_PER_DAY + 12 * 3000) applyTick(s, []); return (s.tick % TICKS_PER_DAY) / 3000;
  };
  expect(wakes('Lazy and playful')).toBeCloseTo(8, 0); expect(wakes('Hard-working')).toBeCloseTo(5, 0); expect(wakes('Lazy and playful', c => { c.coins = 3; })).toBeLessThan(5.3); expect(wakes('Lazy and playful', c => { c.needs.fed = 45; })).toBeLessThan(5.3);
});
test('nobody takes up a trade that the laws forbid', () => {
  const hunters = (change: (s: WorldState) => void): number => [5, 6, 7, 8].reduce((n, seed) => n + weeks(25, change, seed).turns.filter(t => t.to === 'hunter').length, 0);
  expect(hunters(() => {})).toBeGreaterThan(0); expect(hunters(s => { s.rules.actions.hunt.enabled = false; })).toBe(0);
});
test('nobody takes up a trade that they could not begin on: for want of leave to go there, or of the money for it', () => {
  const law = (change: (s: WorldState) => void): Set<string> => new Set([5, 6, 7, 8].flatMap(seed => weeks(25, s => { for (const c of Object.values(s.characters)) c.coins = 135; change(s); }, seed).turns.map(t => t.to)));
  expect(law(() => {}).has('hunter')).toBe(true); expect(law(s => { s.rules.actions.hunt.coins = 150; }).has('hunter')).toBe(false);
  // Enough for the hunt, but not for the hunt and the tool it takes.
  expect(law(s => { s.rules.actions.hunt.coins = 133; for (const c of Object.values(s.characters)) c.items = c.items.filter(i => i.item !== 'tool'); }).has('hunter')).toBe(false);
  expect(law(s => { s.rules.actions.move.requires = { cmp: '>', a: { count: 'ore', of: 'actor' }, b: 4 }; }).size).toBe(0); expect(law(s => { delete s.surer; s.rules.actions.hunt.coins = 150; for (const c of Object.values(s.characters)) c.items = c.items.filter(i => i.item !== 'tool'); }).has('hunter')).toBe(true);
}, 60_000);
test('what somebody writes about themselves never brings back how another was read before', () => {
  // In a town of old this one was taken for patient, and that is remembered. Nobody else is to find it, whatever they are called.
  const text = 'Ambitious, impatient, and tidy'; expect(waysOf({ personality: text }, {}).stays).toBe(14); expect(waysOf({ personality: `once ${text}` }).stays).toBe(9); expect(waysOf({ personality: text }).stays).toBe(9);
  const other = 'Grim, impatient, and neat'; expect(waysOf({ personality: `once ${other}` }).stays).toBe(9); expect(waysOf({ personality: other }, {}).stays).toBe(14); expect(waysOf({ personality: other }).stays).toBe(9);
});
test('impatient is not patient', () => { expect(like('Ambitious, impatient, and admires skill')).toMatchObject({ sits: 0, stays: 9 }); expect(like('Patient').stays).toBe(14); });
test('the wish that came with a trade goes with it, and their own stays', () => {
  for (const job of ['woodcutter', 'miner', 'forager', 'hunter', 'fisher']) { const c = { goals: ['Never go short again', 'Make one true friend'] }; c.goals[0] = 'x'; const first = { goals: ['Sell the finest flour', 'Make one true friend'] }; newWishes(first, 'miller', job, true, true); const had = first.goals[0]!; newWishes(first, job, 'farmer', true, true); expect(first.goals[0], job).not.toBe(had); expect(first.goals[1]).toBe('Make one true friend'); }
});
test('whoever stays up late sits at the inn until they go to bed', () => {
  const s = createWorld(3, 11, 'wild'), [c, other] = Object.values(s.characters) as [Character, Character], b = Object.values(s.buildings)[0]!; b.kind = 'inn'; b.ownerId = other.id; c.pos = { x: b.pos.x, y: b.pos.y + 3 }; c.personality = 'Loud and playful'; c.needs = { fed: 90, energy: 60, health: 100 }; c.status = 'awake'; c.plan = []; c.current = { action: { type: 'wait', ticks: 200 }, path: [], phase: 'doing', ticksLeft: 100, repaths: 0 };
  for (const hour of [20.9, 21.1, 23]) { s.tick = Math.round((24 + hour) * 3000); expect(shelterOf(s, c)?.id, `${hour}`).toBe(b.id); } s.tick = TICKS_PER_DAY * 2 + 3000; expect(shelterOf(s, c)).toBeUndefined(); s.tick = Math.round(45.5 * 3000); delete s.sharper; expect(shelterOf(s, c)).toBeUndefined();
});
