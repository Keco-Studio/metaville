import { expect, test } from 'vitest';
import type { Building, Terrain } from '@metaville/shared';
import { Footways, rim } from '../src/art/footways';
import { decorate } from '../src/decor';

test('a soft trail bends to a crossing without granting free roads', () => {
  const width = 32, height = 22;
  const terrain: Terrain[] = Array.from({ length: width * height }, (_, i) => i % width === 12 && Math.floor(i / width) !== 15 ? 'water' : 'grass');
  const buildings: Building[] = [4, 23].map(x => ({ id: 'b' + x, kind: 'hut', pos: { x, y: 4 }, ownerId: null, condition: 100 }));
  const w = { buildings, nodes: [], sizes: { hut: { w: 4, h: 3 } } };
  const mask = new Footways(terrain, width, height, w);
  expect(mask.at(12.5, 15.5)).toBeGreaterThan(0.6);
  expect(mask.at(12.5, 7.5)).toBe(0);
  expect(mask.at(5.5, 7.5)).toBeGreaterThan(0.6);
  expect(terrain).not.toContain('path');
});

test('a coast continues to the edge without a tree fence', () => {
  const width = 32, height = 32;
  const terrain: Terrain[] = Array.from({ length: width * height }, (_, i) => i % width >= width - 2 ? 'wall' : 'water');
  expect(rim(terrain, width, height, 31, 15)).toBe('water');
  const art = decorate({ width, height, terrain, buildings: [], nodes: [], sizes: {} });
  expect(art.some(d => d.kind === 'edge')).toBe(false);
  expect(art.every(d => d.x >= 0 && d.x < width && d.y >= 0 && d.y < height)).toBe(true);
});
