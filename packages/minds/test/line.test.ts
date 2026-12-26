import { expect, test } from 'vitest';
import { Budget, Line, type Answer } from '../src/index';
import { testStore } from './memoryStore';

test('more money ends the wait at once, for everyone', async () => {
  const now = () => Date.parse('2026-12-26T12:00:00Z'), store = testStore(), said: string[] = [], budget = new Budget(store, 0.001, now), waits: ((a: Answer) => void)[] = [];
  const line = new Line({ model: 'deepseek-flash', store, now, budget, say: l => said.push(l), ask: () => new Promise(r => { waits.push(r); }) }), call = () => line.call([{ role: 'user', content: 'json' }], 500, { characterId: 'c1', tick: 1, kind: 'thought' });
  store.tryReserve('town', '2026-12-26', 1, 0.001); expect(line.state()).toBe('shut'); expect(said.join()).toContain('limit of $0.001'); line.moreMoney(); expect(line.state()).toBe('shut');
  budget.cap = 1; line.moreMoney(); expect(line.state()).toBe('open'); const calls = [call(), call(), call()]; expect(line.state()).toBe('open'); for (const w of waits) w({ ok: true, text: '{}', usage: { hit: 0, miss: 10, out: 1 } }); await Promise.all(calls); expect(waits).toHaveLength(3);
});
