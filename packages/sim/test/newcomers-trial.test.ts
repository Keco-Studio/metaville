import { expect, test } from 'vitest';
import { MOST_JOINED, applyTick, createWorld, tryLaw } from '../src/index';

const JOBS = ['farmer', 'fisher', 'woodcutter', 'miner', 'forager', 'miller', 'baker', 'carpenter', 'cook', 'healer'];
test('the full two-copy trial with 125 people fits in 60 seconds, and most are fed', () => {
  const s = createWorld(1, 25);
  for (let i = 1; i <= MOST_JOINED; i++) applyTick(s, [{ kind: 'arrive', characterId: `j${i}`, grant: { kit: true, coinLimit: 50 }, name: `Guest ${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`, look: { hair: '#112233', shirt: '#445566' }, personality: 'Curious about everything in town', goals: ['Learn a trade'], job: JOBS[i % 10]! }]);
  expect(Object.keys(s.characters)).toHaveLength(125);
  const t = performance.now(), r = tryLaw(s, [{ in: 'values', key: 'nature.growth', to: 1.1 }]), ms = performance.now() - t, last = r.without.at(-1)!;
  if (process.env.SHOW) console.log(Math.round(ms), r.ok, JSON.stringify(r.without.map(d => [d.fed, d.health, d.peakCollapsed, d.collapses, d.sales])));
  expect(r.without).toHaveLength(6); expect(ms).toBeLessThan(60_000); expect(last.fed).toBeGreaterThan(50); expect(Math.max(...r.without.map(d => d.peakCollapsed))).toBeLessThan(63);
}, 180_000);
