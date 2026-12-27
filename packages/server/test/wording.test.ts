import type { MemoryStore } from '@metaville/minds';
import { createWorld } from '@metaville/sim';
import type { Action } from '@metaville/shared';
import { expect, test } from 'vitest';
import { detailOf, doing } from '../src/view';

test('things that can be counted are spoken of as one or as several, and the rest as they are', () => {
  const s = createWorld(1, 11), [a, b] = Object.values(s.characters), ways: [Action, string, string][] = [
    [{ type: 'craft', recipe: 'meal', targetId: null }, 'make a hot meal', 'making a hot meal'],
    [{ type: 'craft', recipe: 'tool', targetId: null }, 'make a tool', 'making a tool'],
    [{ type: 'craft', recipe: 'plank', targetId: null }, 'make planks', 'making planks'],
    [{ type: 'craft', recipe: 'bread', targetId: null }, 'make bread', 'making bread'],
    [{ type: 'give', targetId: b!.id, item: 'meal', qty: 1 }, `give ${b!.name} a hot meal`, `giving ${b!.name} a hot meal`],
    [{ type: 'post_offer', side: 'sell', item: 'plank', qty: 5, unitPrice: 3 }, 'sell planks', 'selling planks'],
    [{ type: 'post_offer', side: 'buy', item: 'tool', qty: 1, unitPrice: 3 }, 'ask for a tool', 'asking for a tool'],
    [{ type: 'take_offer', offerId: 'o1', qty: 1 }, 'buy a tool', 'buying a tool'],
    [{ type: 'eat', item: 'meal' }, 'eat a hot meal', 'eating a hot meal'],
  ];
  s.offers.o1 = { id: 'o1', by: b!.id, side: 'sell', item: 'tool', qty: 4, unitPrice: 9, items: [], coins: 0, postedTick: 0, expiresTick: 9 };
  for (const [action, aim, now] of ways) for (const phase of ['walking', 'doing'] as const) {
    a!.current = { action, path: [], phase, ticksLeft: 9, repaths: 0 }; expect(doing(s, a!)).toBe(phase === 'walking' ? `on the way to ${aim}` : now);
  }
});
test('what somebody means to do several times over is said once', () => {
  const s = createWorld(1, 11), c = Object.values(s.characters)[0]!, book = { days: () => [], eventsAbout: () => [] } as unknown as MemoryStore, pave: Action = { type: 'build', pave: true }, bread: Action = { type: 'craft', recipe: 'bread', targetId: null }, sleep: Action = { type: 'sleep' };
  const said = (...plan: Action[]): string[] => { c.plan = plan; return detailOf(s, c, book).plan; };
  expect(said()).toEqual([]); expect(said(pave)).toEqual(['lay a road']); expect(said(pave, pave)).toEqual(['lay 2 stones for the road']);
  expect(said(bread, bread, sleep)).toEqual(['make bread twice', 'sleep']); expect(said(bread, bread, bread, sleep, bread)).toEqual(['make bread 3 times', 'sleep', 'make bread']);
});
