import { TERRAINS, type Terrain } from '@metaville/shared';
import { expect, test } from 'vitest';
import { building } from '../src/art/buildings';
import { CHUNK, Land, waterSheet } from '../src/art/ground';
import { creature } from '../src/art/nature';
import { decorate } from '../src/decor';
import { eaten, FOOT, outfit, person, type Pose, type View, sitsDown } from '../src/art/people';
import { rgb, tones, type Sprite } from '../src/art/pixels';

const painted = (s: Sprite): number => { let n = 0; for (let k = 3; k < s.d.length; k += 4) if (s.d[k]) n++; return n; };
const look = { hair: '#5b3a29', shirt: '#4d7fc4' };

test('a mistyped colour is refused instead of turning red', () => {
  expect(() => rgb('#fff')).toThrow('Not a colour');
  expect(tones('red')).toHaveLength(6);
});
test('every kind of building can be painted at any size, even kinds invented later', () => {
  for (const kind of ['house', 'mill', 'bakery', 'workshop', 'inn', 'healer', 'market', 'well', 'moon temple', 'constructor'])
    for (const [w, h] of [[1, 1], [2, 5], [4, 3], [5, 3], [12, 8]]) {
      const b = building(kind, w, h, 3);
      expect(painted(b.sprite), `${kind} ${w}x${h}`).toBeGreaterThan(300);
      for (const p of [b.sprite]) expect(p.d.length).toBe(Math.trunc(p.w) * Math.trunc(p.h) * 4);
    }
});
test('everyone can be painted in every pose, whatever their job or colours', () => {
  const poses: Pose[] = [{ kind: 'still' }, { kind: 'blink' }, { kind: 'walk', frame: 4 }, ...(['hands', 'axe', 'pick', 'rod', 'sickle', 'hammer'] as const).map((tool, frame): Pose => ({ kind: 'work', tool, frame }))];
  for (const job of ['farmer', 'miner', 'healer', 'wizard', 'constructor']) for (const view of ['down', 'up', 'side', 'front', 'back'] as View[]) for (const pose of poses) {
    const s = person(outfit({ id: 'c1', name: 'Mira', job, look: { hair: 'nonsense', shirt: '#4d7fc4' } }), view, pose);
    expect(painted(s)).toBeGreaterThan(500);
    expect(s.on(FOOT.x - 3, FOOT.y - 2) || s.on(FOOT.x + 3, FOOT.y - 2) || s.on(FOOT.x, FOOT.y - 2)).toBe(true);
  }
});
test('a person keeps their looks, and two people differ', () => {
  const a = outfit({ id: 'c1', name: 'Mira', job: 'farmer', look });
  expect(outfit({ id: 'c1', name: 'Mira', job: 'farmer', look })).toEqual(a);
  expect(outfit({ id: 'c2', name: 'Oren', job: 'farmer', look })).not.toEqual(a);
});
test('each creature has its own look, and unknown ones still get one', () => {
  const [a, b, c, d] = ['mossling', 'pebblit', 'reedfin', 'glimmer'].map(k => creature(k, 0));
  expect(a.d).not.toEqual(b.d); expect(b.d).not.toEqual(c.d); expect(painted(d)).toBeGreaterThan(300);
});
test('land is solid, water is see-through, and neighbouring squares join up', () => {
  const w = 24, terrain = Array.from({ length: w * w }, (_, i): Terrain => (i % w > 14 ? 'water' : TERRAINS[Math.floor(i / w / 3) % TERRAINS.length]!)), land = new Land(terrain, w, w);
  const a = land.chunk(0, 0), sea = land.chunk(3, 1), alpha = (d: Uint8ClampedArray, x: number, y: number): number => d[(y * CHUNK + x) * 4 + 3]!;
  for (let i = 0; i < CHUNK; i += 5) expect(alpha(a, i, 40)).toBe(255);
  expect(alpha(sea, 60, 128)).toBe(0);
  expect(land.chunk(0, 0)).toEqual(a);
});
test('open water stays clear all the way across, with no foam far from land', () => {
  const w = 24, land = new Land(Array.from({ length: w * w }, (_, i): Terrain => (i < w * 4 ? 'grass' : 'water')), w, w), d = land.chunk(1, 1);
  for (let x = 0; x < CHUNK; x++) expect(d[(220 * CHUNK + x) * 4 + 3], `column ${x}`).toBe(0);
});
test('the water repeats without a seam', () => {
  const d = waterSheet(false), step = (a: number, b: number): number => { let n = 0; for (let y = 0; y < 256; y++) n += Math.abs(d[(y * 256 + a) * 4]! - d[(y * 256 + b) * 4]!); return n; };
  const usual = Math.max(...Array.from({ length: 60 }, (_, i) => step(i * 4, i * 4 + 1)));
  expect(step(255, 0)).toBeLessThanOrEqual(usual * 1.5);
});

test('people stand about sixty pixels tall', () => {
  const s = person({ ...outfit({ id: 'c1', name: 'Mira', job: 'farmer', look, pos: { x: 0, y: 0 }, facing: 'down', status: 'awake', driver: 'routine', thought: '', doing: 'resting' }), hat: null }, 'down', { kind: 'still' });
  let top = 0; while (!Array.from({ length: s.w }, (_, x) => x).some(x => s.on(x, top))) top++;
  expect(FOOT.y - top).toBeGreaterThan(56);
});

test('a house shows the trade of whoever lives there', () => {
  const pic = (trade?: string, seed = 0): string => { const s = building('house', 4, 3, seed, undefined, 'summer', trade).sprite; return `${s.w} ${s.d.join()}`; };
  const trades = ['farmer', 'fisher', 'woodcutter', 'miner', 'forager', 'miller', 'baker', 'carpenter', 'cook', 'healer'];
  expect(new Set(trades.map(t => pic(t))).size).toBe(trades.length);
  expect(new Set([0, 1, 2].map(seed => pic('farmer', seed))).size).toBe(3);
  for (const odd of [undefined, 'wizard', 'constructor']) expect(pic(odd).length).toBeGreaterThan(300);
});
test('a road has a bridge over a stream, and nowhere else', () => {
  // A road across the middle, with a stream running down through it.
  const terrain = Array.from({ length: 20 * 20 }, (_, i): Terrain => { const x = i % 20, y = Math.floor(i / 20); return y === 10 || y === 11 ? 'path' : x === 8 || x === 9 ? 'water' : 'grass'; });
  const spans = decorate({ width: 20, height: 20, terrain, nodes: [], buildings: [], sizes: {} }).filter(d => d.kind.startsWith('bridge'));
  expect(spans.map(d => [d.kind, Math.floor(d.x), Math.floor(d.y)]).sort()).toEqual([[8, 10], [8, 11], [9, 10], [9, 11]].map(p => ['bridge-along', ...p]).sort());
  expect(spans.every(d => d.flat)).toBe(true);
});
test('whoever eats lifts their hands to the mouth, facing the viewer', () => {
  const o = outfit({ id: 'c1', name: 'Mira', job: 'farmer', look, pos: { x: 0, y: 0 }, facing: 'up', status: 'awake', driver: 'routine', thought: '', doing: 'eating bread' } as never), key = (s: Sprite): string => s.d.join();
  const low = key(person(o, 'back', { kind: 'eat', up: false })), high = key(person(o, 'back', { kind: 'eat', up: true })); expect(low).not.toBe(high); expect(low).not.toBe(key(person(o, 'down', { kind: 'still' }))); expect(low).toBe(key(person(o, 'down', { kind: 'eat', up: false })));
});
test('only what goes in the mouth is shown there', () => {
  expect(['eating bread', 'eating a hot meal', 'taking medicine', 'taking back wood', 'talking to Oren', 'making bread'].map(eaten)).toEqual(['bread', 'meal', 'medicine', null, null, null]);
});
test('whoever sits is lower than whoever stands, with their feet on the same floor', () => {
  const rows = (s: Sprite): [number, number] => { let top = s.h, end = 0; for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (s.d[(y * s.w + x) * 4 + 3]) { top = Math.min(top, y); end = y; } return [top, end]; };
  for (const job of ['farmer', 'cook', 'healer', 'miner']) {
    const o = outfit({ id: 'c1', name: 'Mira', job, look, pos: { x: 0, y: 0 }, facing: 'down', status: 'awake', driver: 'routine', thought: '', doing: 'resting' } as never);
    for (const [view, up, down] of [['front', { kind: 'still' }, { kind: 'still', sit: true }], ['down', { kind: 'eat', up: false }, { kind: 'eat', up: false, sit: true }]] as const) {
      const a = rows(person(o, view, up)), b = rows(person(o, view, down)); expect(b[0] - a[0]).toBeGreaterThanOrEqual(6); expect(Math.abs(b[1] - a[1])).toBeLessThanOrEqual(6);
    }
  }
});
test('whoever rests out of doors sits down on the grass once they have stopped, but not in the wet, nor whom a person is playing', () => {
  const who = { status: 'awake', driver: 'ai', doing: 'resting' } as const, long = 5000;
  expect(sitsDown(who, long, 'clear')).toBe(true); expect(sitsDown({ ...who, doing: "resting outside Mira's home" }, long, 'clear')).toBe(true);
  expect(sitsDown(who, 300, 'clear')).toBe(false); for (const w of ['rain', 'storm', 'snow']) expect(sitsDown(who, long, w)).toBe(false);
  expect(sitsDown({ ...who, driver: 'human' }, long, 'clear')).toBe(false); expect(sitsDown({ ...who, status: 'asleep' }, long, 'clear')).toBe(false);
  for (const doing of ['walking', 'thinking', 'keeping the market stall', 'watching the water', 'gathering wood']) expect(sitsDown({ ...who, doing }, long, 'clear')).toBe(false);
  // Company, or a tune, is first enjoyed standing. Those who stay sit down for it.
  for (const doing of ['keeping Oren company', 'keeping Robin Dale company', 'listening to Oren play']) { expect(sitsDown({ ...who, doing }, 3000, 'clear')).toBe(false); expect(sitsDown({ ...who, doing }, 9000, 'clear')).toBe(true); expect(sitsDown({ ...who, doing }, 3000, 'clear', true)).toBe(true); expect(sitsDown({ ...who, doing }, 9000, 'rain')).toBe(false); } expect(sitsDown({ ...who, doing: 'listening to Oren' }, 9000, 'clear')).toBe(false);
  // Between two rests they stay as they are: whoever sat goes on sitting, whoever stood does not sit down for a moment.
  const breath = { ...who, doing: 'pausing' }; expect(eaten(breath.doing)).toBeNull(); expect(sitsDown(breath, long, 'clear', true)).toBe(true); expect(sitsDown(breath, long, 'clear', false)).toBe(false); expect(sitsDown(breath, long, 'rain', true)).toBe(false); expect(sitsDown({ ...who, doing: 'gathering wood' }, long, 'clear', true)).toBe(false);
  const o = outfit({ id: 'c1', name: 'Mira', job: 'cook', look, pos: { x: 0, y: 0 }, facing: 'down', status: 'awake', driver: 'routine', thought: '', doing: 'resting' } as never), top = (s: Sprite): number => s.d.findIndex((x, i) => i % 4 === 3 && x > 0) / 4 / s.w | 0;
  expect(top(person(o, 'front', { kind: 'still', sit: 'ground' }))).toBeGreaterThan(top(person(o, 'front', { kind: 'still', sit: true })));
});
test('each public building has an outline of its own', () => {
  // How high the picture stands over each part of the front, from the ground up and measured in tenths of its width.
  const outline = (kind: string): number[] => { const { sprite: s, base } = building(kind, 6, 4, 1); return Array.from({ length: 24 }, (_, i) => { const x = Math.floor(((i + 0.5) * s.w) / 24); let y = 0; while (y < s.h && !s.on(x, y)) y++; return base[1] - y; }); };
  const kinds = ['bakery', 'workshop', 'inn', 'healer', 'mill'], all = kinds.map(outline);
  for (let a = 0; a < kinds.length; a++) for (let b = a + 1; b < kinds.length; b++) expect(Math.max(...all[a]!.map((y, i) => Math.abs(y - all[b]![i]!))), `${kinds[a]} and ${kinds[b]}`).toBeGreaterThan(12);
});
test('what rises through a roof fits into the picture, throws shade, and carries the sails clear of the roof', () => {
  for (const [kind, w, h] of [['bakery', 4, 3], ['workshop', 5, 3], ['healer', 5, 3], ['mill', 4, 4], ['mill', 5, 5], ['inn', 5, 3], ['inn', 7, 5]] as const) { const { sprite: s } = building(kind, w, h, 2); for (let x = 0; x < s.w; x++) expect(s.on(x, 0), `${kind} ${w}x${h} at ${x}`).toBe(false); }
  const mill = building('mill', 5, 5, 1), { crown, tall, ridge } = mill.solid!; expect(crown!.top).toBeGreaterThan(tall + ridge); expect(mill.sails![1]).toBeLessThan(mill.base[1] - tall);
});
