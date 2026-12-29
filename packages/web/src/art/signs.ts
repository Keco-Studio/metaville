import { P, Sprite, type RGB } from './pixels';

export type Sign = 'talk' | 'trade' | 'tune';
/** Two notes: somebody plays. */
const NOTES = ['   nn', ' nnnn', ' n  n', ' n  n', 'nn nn', 'nn nn'];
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
  else if (kind === 'tune') paint(NOTES, f % 2 ? 7 : 4, f % 2 ? 1 : 2, { n: P.violet[1]! });
  else for (let i = 0; i < 3; i++) for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) s.px(3 + i * 4 + x, (i === f ? 3 : 4) + y, P.bark[1]!);
  return s;
}

/** A board on two posts, for what is sold here. Grey while nobody is there to sell it. */
export function saleSign(open: boolean): Sprite {
  const s = new Sprite(26, 30), wood = open ? P.bark : [[70, 66, 72], [96, 92, 98], [118, 114, 120]], face: RGB = open ? [255, 244, 214] : [176, 172, 176];
  for (const x of [4, 20]) for (let y = 18; y < 30; y++) { s.px(x, y, wood[0]!); s.px(x + 1, y, wood[1]!); }
  for (let y = 0; y < 21; y++) for (let x = 0; x < 26; x++) { const edge = x === 0 || y === 0 || x === 25 || y === 20, rim = x === 1 || y === 1 || x === 24 || y === 19; s.px(x, y, edge ? wood[0]! : rim ? wood[1]! : face); }
  // A coin in the corner of an open one.
  if (open) COIN.forEach((row, y) => [...row].forEach((c, x) => { if (c !== ' ') s.px(18 + x, 13 + y, c === 'o' ? P.gold[1]! : P.gold[4]!); }));
  return s;
}
