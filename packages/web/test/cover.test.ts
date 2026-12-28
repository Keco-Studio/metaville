import { expect, test } from 'vitest';
import { covers, type Pane } from '../src/cover';

const pane = (x: number, y: number, w: number, h: number, solid: (x: number, y: number) => boolean = () => true): Pane => ({ x, y, w, h, solid });
test('a tree in front of an opened room counts as in the way only where it can really be seen there', () => {
  const room = pane(100, 100, 120, 90);
  expect(covers(pane(150, 120, 60, 120), room)).toBe(true);
  expect(covers(pane(230, 100, 60, 120), room)).toBe(false); expect(covers(pane(150, 195, 60, 120), room)).toBe(false);
  // The empty corner of its picture hides nothing, and neither does the tip of a twig.
  expect(covers(pane(150, 120, 60, 120, (_x, y) => y > 80), room)).toBe(false); expect(covers(pane(150, 186, 60, 120), room)).toBe(false);
  // Nor is anything hidden where the room has no floor or wall.
  expect(covers(pane(100, 100, 40, 90), pane(100, 100, 120, 90, x => x > 45))).toBe(false);
});
