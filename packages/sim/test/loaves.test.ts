import { expect, test } from 'vitest';
import { createWorld } from '../src/index';

test('a flour gives two loaves, so that baking leaves something to live on', () => {
  const { bread, flour } = createWorld(1, 11).rules.recipes; expect(bread).toMatchObject({ in: { flour: 1 }, qty: 2 });
  // Grain at 3 and a loaf at 6, as they went in the sixth paid test: two trades have to live on the difference.
  const grain = flour!.in.grain! * 3 / flour!.qty; expect(bread!.qty * 6 - grain).toBeGreaterThanOrEqual(6);
});
