import { expect, test } from 'vitest';
import { pins, throwAt, woodBall } from '../src/art/games';

test('the ball rolls down the lane, and the pins fall only once it is there', () => {
  let last = 0; for (let ms = 0; ms < 6000; ms += 50) { const t = throwAt(ms); if (t.ball !== null) { expect(t.ball).toBeGreaterThanOrEqual(last); last = t.ball; } if (t.down) expect(t.ball === 1 || t.ball === null).toBe(true); if (t.ball !== null && t.ball < 1) expect(t.down).toBe(0); }
  expect(last).toBe(1); expect(throwAt(-10)).toEqual(throwAt(5990)); expect(throwAt(6000)).toEqual(throwAt(0));
});
test('standing, hit and lying pins are three different pictures', () => { const all = [0, 1, 2].map(n => JSON.stringify(Array.from(Object.values(pins(n)).flatMap(v => (ArrayBuffer.isView(v) ? Array.from(v as Uint8ClampedArray) : [v]))))); expect(new Set(all).size).toBe(3); expect(woodBall()).toBeTruthy(); });
