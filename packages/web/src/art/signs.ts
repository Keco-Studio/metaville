import { P, Sprite, type RGB } from './pixels';

export type Sign = 'talk' | 'trade';
const BUBBLE = [
  '  xxxxxxxxxxxxx  ',
  ' xwwwwwwwwwwwwwx ',
  'xwwwwwwwwwwwwwwwx',
  'xwwwwwwwwwwwwwwwx',
  'xwwwwwwwwwwwwwwwx',
  'xwwwwwwwwwwwwwwwx',
  'xwwwwwwwwwwwwwwwx',
  'xwwwwwwwwwwwwwwwx',
  ' xwwwwwwwwwwwwwx ',
  '  xxxxxwwxxxxxx  ',
  '      xwwx       ',
  '      xwx        ',
  '       x         ',
];
/** A coin: something is being bought or sold. */
const COIN = ['  ooo  ', ' oyyyo ', 'oyyoyyo', 'oyyoyyo', 'oyyoyyo', ' oyyyo ', '  ooo  '];
/** What floats over people who are at it now. `f` is which of three dots is up. */
export function signOf(kind: Sign, f: number): Sprite {
  const s = new Sprite(17, 13), paint = (rows: string[], x0: number, y0: number, of: Record<string, RGB>): void => rows.forEach((row, y) => [...row].forEach((c, x) => { if (of[c]) s.px(x0 + x, y0 + y, of[c]!); }));
  paint(BUBBLE, 0, 0, { x: P.bark[0]!, w: [255, 250, 236] });
  if (kind === 'trade') paint(COIN, 5, 1, { o: P.gold[1]!, y: P.gold[4]! });
  else for (let i = 0; i < 3; i++) for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) s.px(3 + i * 4 + x, (i === f ? 3 : 4) + y, P.bark[1]!);
  return s;
}
