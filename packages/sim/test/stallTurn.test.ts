import { expect, test } from 'vitest';
import { createWorld, stallTurn } from '../src/index';

/** A stall with somebody's goods on it, a fine morning, and one who is free some way off. */
function stall() {
  const s = createWorld(1, 11, 'wild'), [c, other] = Object.values(s.characters); s.weather = { ...s.weather, kind: 'clear' }; s.tick = 9 * 3000; s.creatures = {};
  s.buildings.m1 = { id: 'm1', kind: 'market', pos: { x: 46, y: 46 }, ownerId: null, condition: 100 }; s.nextId++;
  const offer = (id: string, by: string): void => { s.offers[id] = { id, by, side: 'sell', item: 'fish', qty: 3, unitPrice: 4, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 } as never; }; offer('o1', other!.id);
  c!.needs = { fed: 90, energy: 90, health: 100 }; c!.pos = { x: 30, y: 30 }; return { s, c: c!, offer };
}
test('nobody is sent to keep the stall who has nothing for sale there', () => {
  const { s, c, offer } = stall(); c.coins = 11; expect(stallTurn(s, c)).toBeNull(); offer('o2', c.id); expect(stallTurn(s, c)).toMatchObject({ type: 'wait', shopId: 'm1' });
});
test('nor anybody who cannot pay for the way there', () => {
  const { s, c, offer } = stall(); offer('o2', c.id); c.coins = 30; s.rules.actions.move.coins = 3; expect(stallTurn(s, c)).toBeNull(); c.pos = { x: 48, y: 50 }; expect(stallTurn(s, c)).toMatchObject({ shopId: 'm1' });
});
