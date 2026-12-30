import { piecesOf, type Character } from '@metaville/shared';
import { PIECES, applyTick, audit, cloneState, createItem, usefulIn, createWorld, routinePlan } from '../src/index';
import { expect, test } from 'vitest';
import { atStall } from './helpers';

function home(comfort: number, coins: number, land: 'wild' | 'settled' = 'wild') {
  const s = createWorld(7, 11, land), all = Object.values(s.characters), c = all.find(x => x.job === 'cook')!, b = Object.values(s.buildings)[0]!; /* Furniture alone. */ delete s.homesGrow; s.creatures = {}; s.offers = {}; s.nodes = {}; for (const x of all) { x.driver = 'human'; x.plan = []; x.current = null; x.needs = { fed: 100, energy: 100, health: 100 }; }
  s.buildings.b900 = { ...b, id: 'b900', kind: 'house', ownerId: c.id, pos: { x: 60, y: 60 }, condition: 100, comfort }; delete s.buildings.b900.site; c.homeId = 'b900'; s.buildings.b901 = { ...s.buildings.b900, id: 'b901', kind: 'market', ownerId: null, pos: { x: 66, y: 60 }, comfort: 0 }; s.ledger.coins += coins - c.coins; c.coins = coins; c.items = []; s.ledger.items = {}; for (const x of [...all, ...Object.values(s.piles)]) x.items = []; return { s, c };
}
const lines = (c: Character): number => c.items.reduce((n, k) => n + (k.item === 'plank' ? k.qty : 0), 0);
// By day fifteen every home had its chair, its drawers and its books for good, and nobody ever bought a plank again.
test('furniture wears out after some days, each piece for itself, and in towns of old it lasts', () => {
  const broke = (comfort: number, land: 'wild' | 'settled' = 'wild'): number[] => { const { s, c } = home(comfort, 0, land), out: number[] = [], b = s.buildings.b900!; for (let day = 1; day <= 60; day++) { s.tick = day * 72_000 + 15_000 - 1; b.comfort = comfort; delete b.pieces; let n = comfort; for (const e of applyTick(s, [])) if (e.type === 'furniture_broke') { expect(e.actorId).toBe(c.id); expect(e.data.days).toBeUndefined(); n--; out.push(PIECES.indexOf(e.data.thing as never)); } expect(b.comfort).toBe(n); expect(piecesOf(b)).toHaveLength(n); } return out; };
  const three = broke(3); expect(three.length).toBeGreaterThan(12); expect(three.length).toBeLessThan(45); expect(new Set(three)).toEqual(new Set([0, 1, 2])); expect(broke(6).length).toBeGreaterThan(three.length); expect(broke(0)).toEqual([]); expect(broke(3, 'settled')).toEqual([]);
});
// A new tree fell to pieces in the very moment it was put up, "after long use", and shielded everything older.
test('what was put up a day or two ago holds, and what is put in again takes the place of what broke', () => {
  const { s, c } = home(5, 0), b = s.buildings.b900!, furnish = { kind: 'plan' as const, characterId: c.id, actions: [{ type: 'build' as const, furnishId: 'b900' }] }; c.pos = { x: 60, y: 64 }; createItem(s, { kind: 'character', id: c.id }, 'plank', 8); createItem(s, { kind: 'character', id: c.id }, 'stone', 4); createItem(s, { kind: 'character', id: c.id }, 'wood', 1); s.tick = 9 * 3000;
  for (let i = 0; i < 1500 && b.comfort === 5; i++) applyTick(s, i ? [] : [furnish]); expect(b.comfort).toBe(6); const put = b.pieces![5]!; expect(put).toBeGreaterThan(27_000);
  for (const day of [1, 2]) for (let k = 0; k < 40; k++) { const w = cloneState(s); w.rng.s = k; w.tick = day * 72_000 + 15_000 - 1; expect(applyTick(w, []).filter(e => e.type === 'furniture_broke').map(e => e.data.thing)).not.toContain(PIECES[5]); }
  let days: unknown; for (let k = 0; k < 60 && days === undefined; k++) { const w = cloneState(s); w.rng.s = k * 7919; w.tick = 6 * 72_000 + 15_000 - 1; days = applyTick(w, []).find(e => e.type === 'furniture_broke' && e.data.thing === PIECES[5])?.data.days; } expect(days).toBe(5);
  b.pieces = { 0: 1, 2: 1, 3: 1 }; b.comfort = 3; const seen: unknown[] = []; for (let i = 0; i < 1500 && b.comfort === 3; i++) for (const e of applyTick(s, i ? [] : [furnish])) if (e.type === 'furnished') seen.push(e.data.thing); expect(seen).toEqual([PIECES[1]]); expect(piecesOf(b)).toEqual([0, 1, 2, 3]);
});
test('only the useful pieces help against a bad night, and the useful ones are wanted first', () => { expect(usefulIn({ comfort: 3, pieces: { 0: 1, 3: 1, 4: 1 } } as never)).toBe(1); expect(usefulIn({ comfort: 5 } as never)).toBe(3); expect(usefulIn(undefined)).toBe(0); });
test('who has a great deal wants finer things as well, and others are content with three pieces', () => {
  const wants = (comfort: number, coins: number, land: 'wild' | 'settled' = 'wild'): boolean => { const { s, c } = home(comfort, coins, land), m = Object.values(s.characters).find(x => x.job === 'carpenter')!; createItem(s, { kind: 'offer', id: 'o900' } as never, 'plank', 0); const part = comfort === 5 ? 'stone' : 'plank'; s.offers.o900 = { id: 'o900', by: m.id, side: 'sell', item: part, qty: 9, unitPrice: part === 'stone' ? 3 : 5, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 }; createItem(s, { kind: 'offer', id: 'o900' }, part, 9); if (land === 'wild') atStall(s, m.id); createItem(s, { kind: 'character', id: c.id }, 'wood', 6); c.driver = 'routine'; s.tick = 9 * 3000; return JSON.stringify(routinePlan(s, c.id)).includes('o900'); };
  expect(wants(2, 160)).toBe(true); expect(wants(3, 160)).toBe(false); expect(wants(3, 260)).toBe(true); expect(wants(5, 260)).toBe(true); expect(wants(6, 900)).toBe(false); expect(wants(3, 900, 'settled')).toBe(false);
});
test('what they have paid for they also put up, though the purse is thinner by then', () => {
  const { s, c } = home(3, 210); createItem(s, { kind: 'character', id: c.id }, 'plank', 2); createItem(s, { kind: 'character', id: c.id }, 'berries', 4); c.coins -= 20; s.ledger.coins -= 20; c.pos = { x: 60, y: 64 }; c.driver = 'routine'; s.tick = 9 * 3000; for (let i = 0; i < 1500; i++) applyTick(s, []); expect(s.buildings.b900!.comfort).toBe(4); expect(lines(c)).toBe(0); expect(PIECES).toHaveLength(6); expect(audit(s)).toEqual([]);
});
