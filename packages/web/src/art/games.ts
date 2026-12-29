import { P, Sprite } from './pixels';

/** Six pins on the grass, the back row first. `down` is 0 while they stand, 1 as they are hit, and 2 once they lie. */
export function pins(down: number): Sprite {
  const s = new Sprite(58, 40);
  for (const [i, [x, y]] of ([[12, 22], [28, 22], [44, 22], [20, 29], [36, 29], [28, 36]] as const).entries()) {
    const lies = down === 2 ? i !== 0 : down === 1 && i > 2;
    if (lies) { const dx = (i % 3) * 3 - 3; s.rect(x - 8 + dx, y - 3, 11, 5, P.wood[4]!); s.rect(x + 3 + dx, y - 2, 2, 3, P.red[3]!); s.rect(x + 5 + dx, y - 3, 4, 4, P.wood[5]!); s.rect(x - 8 + dx, y + 1, 11, 1, P.wood[2]!); }
    else { s.ball(x, y - 15, 2.4, 2.6, P.wood, 0.9); s.rect(x - 1, y - 13, 3, 2, P.red[3]!); s.ball(x, y - 6, 3.4, 5.6, P.wood, 0.85); s.rect(x - 2, y - 1, 5, 2, P.wood[3]!); }
  }
  return s.outline(0.4);
}
/** The ball, turned from the same wood. */
export function woodBall(): Sprite { const s = new Sprite(16, 16); s.ball(8, 8, 6, 6, P.wood, 0.75); return s.outline(0.4); }
/** One throw after another: how far along the lane the ball is, from 0 to 1, or null when it is out of sight, and how the pins stand. */
export function throwAt(ms: number): { ball: number | null; down: 0 | 1 | 2 } {
  const t = ((ms % 6000) + 6000) % 6000; return t < 900 ? { ball: 0, down: 0 } : t < 2300 ? { ball: (t - 900) / 1400, down: 0 } : t < 2550 ? { ball: 1, down: 1 } : t < 5000 ? { ball: null, down: 2 } : { ball: null, down: 0 };
}
