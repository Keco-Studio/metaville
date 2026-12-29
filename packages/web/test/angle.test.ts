import { expect, test } from 'vitest';
import { TH, TW, inFront, plan, spot } from '../src/art/angle';
import { building, shape } from '../src/art/buildings';
import { turned } from '../src/art/people';

const house = { x: 10, y: 10, w: 4, h: 3 };
test('roads stay straight: south is straight down and east is straight across', () => {
  expect(spot(3, 5)).toEqual([3 * TW, 5 * TH]);
  expect(spot(3, 6)[0]).toBe(spot(3, 5)[0]);
  expect(spot(4, 5)[1]).toBe(spot(3, 5)[1]);
});
test('a turned house still fits its own ground, give or take half a tile', () => {
  for (const [w, h] of [[4, 3], [5, 3], [4, 2]] as const) {
    const { front, side, rise, fall } = plan(w, h);
    expect((front + side) / TW).toBeLessThan(w + 1);
    expect((front * rise + side * fall) / TH).toBeLessThan(h + 1);
  }
});
test('the end wall of a house shows well, and its roof is no taller than its walls', () => {
  const { front, side } = plan(4, 3);
  expect(side / front).toBeGreaterThan(0.6);
  for (const kind of ['house', 'inn', 'mill']) { const { walls, roof } = shape(kind, 3); expect(roof, kind).toBeLessThan(walls); }
});
test('people below or left of a turned house are drawn over it, and people above or right of it behind', () => {
  for (let x = 10; x < 14; x++) { expect(inFront(house, x + 0.5, 13.5)).toBe(true); expect(inFront(house, x + 0.5, 9.5)).toBe(false); }
  expect(inFront(house, 9.5, 11.5)).toBe(true);
  expect(inFront(house, 14.5, 10.5)).toBe(false);
});
test('the door is on the front wall, near the bottom of the picture', () => {
  const b = building('house', 4, 3, 3);
  expect(b.door![1]).toBeGreaterThan(b.base[1]);
});
const picks = Array.from({ length: 200 }, (_, i) => i / 200);
test('people at rest stand at every angle, but mostly show their faces', () => {
  const seen = picks.map(p => turned('down', 'rest', p)), backs = seen.filter(a => a.view === 'up' || a.view === 'back').length;
  expect(new Set(seen.map(a => `${a.view} ${a.flip}`)).size).toBe(8);
  expect(backs).toBeGreaterThan(20); expect(backs).toBeLessThan(70);
  expect(turned('up', 'rest', 0.4)).toEqual(turned('up', 'rest', 0.4));
});
test('walkers face exactly where they go', () => {
  for (const p of picks) {
    expect(turned('up', 'walk', p)).toEqual({ view: 'up', flip: false }); expect(turned('down', 'walk', p)).toEqual({ view: 'down', flip: false });
    expect(turned('left', 'walk', p)).toEqual({ view: 'side', flip: true }); expect(turned('right', 'walk', p)).toEqual({ view: 'side', flip: false });
  }
});
test('workers vary their angle without turning away from the job', () => {
  for (const p of picks) {
    expect(turned('left', 'work', p).flip).toBe(true); expect(turned('right', 'work', p).flip).toBe(false);
    expect(['down', 'front']).toContain(turned('down', 'work', p).view); expect(['up', 'back']).toContain(turned('up', 'work', p).view);
  }
  expect(new Set(picks.map(p => turned('right', 'work', p).view)).size).toBe(3);
});
test('whoever serves in a shop shows their face at every turn, though not always the same way', () => {
  const all = Array.from({ length: 30 }, (_, i) => turned('up', 'serve', i / 30)); expect(all.every(a => a.view === 'front' || a.view === 'down')).toBe(true); expect(new Set(all.map(a => a.view + a.flip)).size).toBe(3);
});
