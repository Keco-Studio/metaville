import { createWorld } from '@metaville/sim';
import { expect, test } from 'vitest';
import { thoughtPrompt } from '../src/index';
test('whoever has a field and has not learned to farm is told why so little grows on it', () => {
  const says = (job: string, farming = 0, land: 'wild' | 'settled' = 'wild'): boolean => { const s = createWorld(7, 11, land), c = Object.values(s.characters).find(x => x.job === job)!; c.skills.farming = farming; s.nodes.n900 = { id: 'n900', kind: 'field', pos: { x: 5, y: 5 }, amount: 2, ownerId: c.id } as never; return JSON.stringify(thoughtPrompt(s, c.id, { days: [], notes: [], recent: [] }, 'x')).includes('grows slowly: farming is learned beside a farmer'); };
  expect(says('fisher')).toBe(true); expect(says('fisher', 5)).toBe(false); expect(says('farmer')).toBe(false); expect(says('fisher', 0, 'settled')).toBe(false);
});
