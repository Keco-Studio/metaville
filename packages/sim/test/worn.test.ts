import type { Character } from '@metaville/shared';
import { PIECES, applyTick, audit, createItem, createWorld, routinePlan } from '../src/index';
import { expect, test } from 'vitest';

function home(comfort: number, coins: number, land: 'wild' | 'settled' = 'wild') {
  const s = createWorld(7, 11, land), all = Object.values(s.characters), c = all.find(x => x.job === 'cook')!, b = Object.values(s.buildings)[0]!; s.creatures = {}; s.offers = {}; s.nodes = {}; for (const x of all) { x.driver = 'human'; x.plan = []; x.current = null; x.needs = { fed: 100, energy: 100, health: 100 }; }
  s.buildings.b900 = { ...b, id: 'b900', kind: 'house', ownerId: c.id, pos: { x: 60, y: 60 }, condition: 100, comfort }; delete s.buildings.b900.site; c.homeId = 'b900'; s.buildings.b901 = { ...s.buildings.b900, id: 'b901', kind: 'market', ownerId: null, pos: { x: 66, y: 60 }, comfort: 0 }; s.ledger.coins += coins - c.coins; c.coins = coins; c.items = []; s.ledger.items = {}; for (const x of [...all, ...Object.values(s.piles)]) x.items = []; return { s, c };
}
const lines = (c: Character): number => c.items.reduce((n, k) => n + (k.item === 'plank' ? k.qty : 0), 0);
// By day fifteen every home had its chair, its drawers and its books for good, and nobody ever bought a plank again.
test('furniture wears out: the more there is, the more often a piece breaks, and in towns of old it lasts', () => {
  const broke = (comfort: number, land: 'wild' | 'settled' = 'wild'): string[] => { const { s, c } = home(comfort, 0, land), out: string[] = []; for (let day = 1; day <= 60; day++) { s.tick = day * 72_000 + 15_000 - 1; s.buildings.b900!.comfort = comfort; for (const e of applyTick(s, [])) if (e.type === 'furniture_broke') { expect(e.actorId).toBe(c.id); expect(s.buildings.b900!.comfort).toBe(comfort - 1); out.push(String(e.data.thing)); } } return out; };
  const three = broke(3); expect(three.length).toBeGreaterThan(9); expect(three.length).toBeLessThan(28); expect(new Set(three)).toEqual(new Set([PIECES[2]])); expect(broke(6).length).toBeGreaterThan(three.length); expect(broke(0)).toEqual([]); expect(broke(3, 'settled')).toEqual([]);
});
test('who has a great deal wants finer things as well, and others are content with three pieces', () => {
  const wants = (comfort: number, coins: number, land: 'wild' | 'settled' = 'wild'): boolean => { const { s, c } = home(comfort, coins, land), m = Object.values(s.characters).find(x => x.job === 'carpenter')!; createItem(s, { kind: 'offer', id: 'o900' } as never, 'plank', 0); s.offers.o900 = { id: 'o900', by: m.id, side: 'sell', item: 'plank', qty: 9, unitPrice: 5, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 }; createItem(s, { kind: 'offer', id: 'o900' }, 'plank', 9); createItem(s, { kind: 'character', id: c.id }, 'wood', 6); c.driver = 'routine'; s.tick = 9 * 3000; return JSON.stringify(routinePlan(s, c.id)).includes('o900'); };
  expect(wants(2, 160)).toBe(true); expect(wants(3, 160)).toBe(false); expect(wants(3, 260)).toBe(true); expect(wants(5, 260)).toBe(true); expect(wants(6, 900)).toBe(false); expect(wants(3, 900, 'settled')).toBe(false);
});
test('what they have paid for they also put up, though the purse is thinner by then', () => {
  const { s, c } = home(3, 210); createItem(s, { kind: 'character', id: c.id }, 'plank', 8); c.coins -= 50; s.ledger.coins -= 50; c.pos = { x: 60, y: 64 }; c.driver = 'routine'; s.tick = 9 * 3000; for (let i = 0; i < 1500; i++) applyTick(s, []); expect(s.buildings.b900!.comfort).toBe(4); expect(lines(c)).toBe(0); expect(PIECES).toHaveLength(6); expect(audit(s)).toEqual([]);
});
