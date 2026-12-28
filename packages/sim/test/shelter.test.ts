import type { WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, createWorld } from '../src/index';
import { shelterOf } from '../src/shelter';

/** Everyone, at ten in the morning, with nothing left to do; and how many of them sit indoors a while later. */
const idle = (kind: 'clear' | 'rain' | 'snow'): { s: WorldState; inside: number } => {
  const s = createWorld(3, 11); while (s.tick < 72000 + 10 * 3000) applyTick(s, []);
  s.weather = { kind, untilTick: s.tick + 90_000 }; for (const c of Object.values(s.characters)) { c.status = 'awake'; c.job = 'none'; c.items = []; c.coins = 0; c.needs = { fed: 90, energy: 95, health: 95 }; c.plan = []; c.current = null; }
  for (const b of Object.values(s.buildings)) b.condition = 100;
  for (let i = 0; i < 1200; i++) applyTick(s, []);
  return { s, inside: Object.values(s.characters).filter(c => shelterOf(s, c)).length };
};
test('whoever has nothing to do goes in out of the wet, home or to the inn', () => {
  for (const kind of ['rain', 'snow'] as const) {
    const { s, inside } = idle(kind); expect(inside).toBeGreaterThanOrEqual(8);
    for (const c of Object.values(s.characters)) { const b = shelterOf(s, c); if (b) expect(b.id === c.homeId || b.kind === 'inn').toBe(true); }
  }
});
test('in dry weather they are out and about', () => { expect(idle('clear').inside).toBe(0); });
/** The same idle town from five in the afternoon on, in dry weather: how many wait at the inn, looked at every so often. */
const evening = (hour: number): number[] => {
  const s = createWorld(3, 11); s.weather.untilTick = 9e6; while (s.tick < 72000 + hour * 3000) applyTick(s, []);
  for (const b of Object.values(s.buildings)) b.condition = 100;
  const seen: number[] = []; for (let i = 0; i < 6000; i++) {
    if (i % 300 === 0) for (const c of Object.values(s.characters)) { c.status = 'awake'; c.job = 'none'; c.items = []; c.coins = 0; c.needs = { fed: 90, energy: 95, health: 95 }; }
    applyTick(s, []); if (i > 1500 && i % 200 === 0) seen.push(Object.values(s.characters).filter(c => shelterOf(s, c)?.kind === 'inn').length);
  }
  return seen;
};
test('in the evening some of the idle gather at the inn, never more than it has places for', () => {
  const seen = evening(17); expect(Math.max(...seen)).toBeGreaterThanOrEqual(3); expect(Math.max(...seen)).toBeLessThanOrEqual(4); expect(seen.reduce((a, b) => a + b, 0) / seen.length).toBeGreaterThan(1.5);
});
test('at noon nobody sits at the inn', () => { expect(Math.max(...evening(12))).toBe(0); });
test('in the wet the inn takes only as many as it has places for, and the rest go home', () => {
  for (const seed of [3, 5, 6]) {
    const s = createWorld(seed, 11); while (s.tick < 72000 + 10 * 3000) applyTick(s, []);
    s.weather = { kind: 'snow', untilTick: s.tick + 90_000 }; for (const b of Object.values(s.buildings)) b.condition = 100;
    for (const c of Object.values(s.characters)) { c.status = 'awake'; c.job = 'none'; c.items = []; c.coins = 0; c.needs = { fed: 90, energy: 95, health: 95 }; c.plan = []; c.current = null; }
    let most = 0; for (let i = 0; i < 2400; i++) { applyTick(s, []); most = Math.max(most, Object.values(s.characters).filter(c => shelterOf(s, c)?.kind === 'inn').length); }
    expect(most).toBeLessThanOrEqual(4); expect(Object.values(s.characters).filter(c => shelterOf(s, c)?.id === c.homeId).length).toBeGreaterThanOrEqual(5);
  }
});
/** An evening at the inn, with whatever is said there. */
const words = (change: (s: WorldState) => void = () => {}): { s: WorldState; said: { by: string; to: string; text: string; inn: boolean }[] } => {
  const s = createWorld(3, 11); s.weather.untilTick = 9e6; while (s.tick < 72000 + 17 * 3000) applyTick(s, []);
  for (const b of Object.values(s.buildings)) b.condition = 100;
  const said: { by: string; to: string; text: string; inn: boolean }[] = [], seen = new Set<unknown>();
  for (let i = 0; i < 9000; i++) {
    if (i % 300 === 0) { for (const c of Object.values(s.characters)) { c.status = 'awake'; c.job = 'none'; c.items = []; c.coins = 50; c.needs = { fed: 90, energy: 95, health: 95 }; } change(s); }
    applyTick(s, []);
    for (const c of Object.values(s.characters)) { const a = c.current?.action; if (a?.type === 'talk' && c.current!.phase === 'doing' && !seen.has(c.current)) { seen.add(c.current); said.push({ by: c.id, to: a.targetId, text: a.text, inn: shelterOf(s, c)?.kind === 'inn' && shelterOf(s, s.characters[a.targetId]!)?.kind === 'inn' }); } }
  }
  return { s, said };
};
test('guests at the inn exchange a few words, and are inside while they do', () => {
  const { s, said } = words(); expect(said.length).toBeGreaterThanOrEqual(4); expect(said.length).toBeLessThan(80); expect(new Set(said.map(x => x.text)).size).toBeGreaterThanOrEqual(3);
  expect(said.filter(x => x.inn).length / said.length).toBeGreaterThan(0.8);
  for (const x of said) expect(x.text).not.toContain(s.characters[x.by]!.name);
});
test('what is said by habit is marked as small talk', () => {
  const s = createWorld(3, 11), [a, b] = Object.values(s.characters); b!.pos = { ...a!.pos }; b!.driver = 'ai';
  const said = (who: typeof a, to: typeof a, small = {}) => { for (const c of [a!, b!]) { c.plan = []; c.current = null; } who!.plan = [{ type: 'talk', targetId: to!.id, text: 'Hello', ...small }]; for (let i = 0; i < 40; i++) { const e = applyTick(s, []).find(e => e.type === 'talked' && e.actorId === who!.id); if (e) return e.data; } return null; };
  expect(said(a, b, { small: true })).toEqual({ text: 'Hello', smalltalk: 1 }); expect(said(a, b)).toEqual({ text: 'Hello' }); expect(said(b, a)).toEqual({ text: 'Hello' });
});
test('whoever is asked how things are answers, and truly', () => {
  const answers = (change: (s: WorldState) => void) => { const { said } = words(change), out: string[] = []; let asked = 0; said.forEach((x, i) => { if (!x.text.startsWith('How are things')) return; asked++; const back = said.slice(i + 1, i + 6).find(y => y.by === x.to && y.to === x.by); if (back) out.push(back.text); }); expect(asked).toBeGreaterThan(2); expect(out.length / asked).toBeGreaterThan(0.7); return out.join(' '); };
  expect(answers(() => {})).toMatch(/Well enough, thank you\./);
  const poor = answers(s => { for (const c of Object.values(s.characters)) c.coins = 3; }); expect(poor).toMatch(/hardly a coin/); expect(poor).not.toMatch(/Well enough/);
  expect(answers(s => { for (const c of Object.values(s.characters)) c.hurtUntil = s.tick + 9e5; })).toMatch(/wound/);
});
test('what they say is true', () => {
  const snow = words(s => { s.weather.kind = 'snow'; }).said.map(x => x.text).join(' '), dry = words(s => { s.weather.kind = 'drought'; }).said.map(x => x.text).join(' ');
  expect(snow).toMatch(/snow/); expect(snow).not.toMatch(/some rain|fine day/); expect(dry).toMatch(/some rain/); expect(dry).not.toMatch(/snow/);
  expect(words().said.map(x => x.text).join(' ')).not.toMatch(/snow|cold|tired|wound/);
});
test('nobody with a mind of their own is spoken for or spoken to by habit', () => {
  const { said } = words(s => { for (const c of Object.values(s.characters)) if (c.driver === 'routine' && Number(c.id.slice(1)) % 2) { c.driver = 'ai'; } });
  for (const x of said) for (const id of [x.by, x.to]) expect(Number(id.slice(1)) % 2).toBe(0);
});
test('they also talk of their work, what they sell, who is unwell, their house and what is coming, and only when it is so', () => {
  const of = (change: (s: WorldState) => void) => words(change).said, all = (change: (s: WorldState) => void) => of(change).map(x => x.text).join(' ');
  const each = (s: WorldState, f: (c: WorldState['characters'][string]) => void) => { for (const c of Object.values(s.characters)) f(c); };
  const plain = all(s => { s.offers = {}; each(s, c => { delete c.illUntil; delete c.hurtUntil; }); }); expect(plain).not.toMatch(/selling|Poor |roof|on its way|fields/);
  expect(all(s => each(s, c => { c.job = 'farmer'; }))).toMatch(/fields/);
  const homes = all(s => each(s, c => { const h = s.buildings[c.homeId!]; if (h) h.condition = 30; })); expect(homes).toMatch(/roof/);
  expect(all(s => { s.disasters = { d1: { id: 'd1', kind: 'flood', strikesTick: s.tick + 9e5 } }; })).toMatch(/flood is on its way/);
  // Somebody else's cold, by name: never their own, nor that of the one they are talking to.
  let ill = ''; const t = words(s => { const c = Object.values(s.characters)[0]!; ill = c.name; c.illUntil = s.tick + 9e5; }), poor = t.said.filter(x => x.text.startsWith('Poor ')); expect(poor.length).toBeGreaterThan(0);
  for (const x of poor) { expect(x.text).toContain(ill); expect([t.s.characters[x.by]!.name, t.s.characters[x.to]!.name]).not.toContain(ill); }
  const sell = words(s => { s.offers = {}; for (const c of Object.values(s.characters)) s.offers[`x${c.id}`] = { id: `x${c.id}`, by: c.id, side: 'sell', item: 'bread', qty: 1, unitPrice: 4, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 9e5 }; }).said.map(x => x.text).join(' ');
  expect(sell).toMatch(/I am selling bread at the market, 4 coins apiece\./);
  expect(all(s => { s.offers = {}; for (const c of Object.values(s.characters)) s.offers[`x${c.id}`] = { id: `x${c.id}`, by: c.id, side: 'sell', item: 'tool', qty: 1, unitPrice: 1, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 9e5 }; })).toMatch(/I am selling tools at the market, 1 coin apiece\./);
});
