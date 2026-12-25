import { own, type CharacterView } from '@metaville/shared';
import { P, Sprite, at, cells, cl, fl, hash, mix, ramp, rgb, seedOf, tones, type RGB, type Ramp } from './pixels';

// Everyone stands with their feet at this point of the picture. The rest is room for hats and tools.
export const FOOT = { x: 32, y: 61 };
const W = 64, H = 66, UP = 10;

/** Everyone is seen at an angle, facing down to the right or up to the right. Turned the other way, they are mirrored. */
export type View = 'front' | 'back';
export type Tool = 'hands' | 'axe' | 'pick' | 'rod' | 'sickle' | 'hammer';
export type Pose = { kind: 'still' | 'blink' } | { kind: 'walk'; frame: number } | { kind: 'work'; frame: number; tool: Tool };

type Style = 'long' | 'short' | 'bob' | 'braid' | 'bun';
export type Outfit = {
  seed: number; hair: Ramp; style: Style; curl: boolean; beard: boolean; part: number; skin: Ramp; eye: RGB;
  shirt: Ramp; pants: Ramp; boot: Ramp; dress: boolean; apron: boolean; overall: Ramp | null; scarf: Ramp | null; cape: Ramp | null; bag: boolean;
  hat: 'straw' | 'baker' | 'lamp' | 'cap' | 'kerchief' | 'flower' | null; rolled: boolean;
};
const SKINS = [
  ramp('#b06a5c', '#e09c7c', '#fac79e', '#ffe2be'), ramp('#a05c4e', '#d08c66', '#eeb284', '#fbd3a4'), ramp('#864838', '#b4714e', '#d79a6c', '#ecbc8c'),
  ramp('#643640', '#8f5743', '#b67b56', '#d29b70'), ramp('#482838', '#6c4040', '#8f5c4c', '#b07c60'),
];
const EYES = ['#5a9a5a', '#5b86d6', '#a8713c', '#8a62c8', '#c0843c', '#4aa0a0'].map(rgb);

/** What a person looks like. Always the same for the same person, and dressed for their work. */
export function outfit(c: Pick<CharacterView, 'id' | 'name' | 'look' | 'job'>): Outfit {
  const seed = seedOf(c.name + c.id), n = (k: number): number => hash(k, 3, seed), any = <X>(k: number, of: X[]): X => of[fl(n(k) * of.length)];
  const style = any<Style>(1, ['long', 'short', 'bob', 'braid', 'bun', 'short']), short = style === 'short';
  const o: Outfit = {
    seed, hair: tones(c.look.hair), style, curl: n(2) < 0.25, beard: short && n(3) < 0.4, part: any(4, [-3, 3, -1]), skin: any(5, SKINS), eye: any(6, EYES),
    shirt: tones(c.look.shirt), pants: any(7, [P.blue.slice(0, 5), P.wood, P.slate, P.green.slice(0, 5)]), boot: any(8, [P.wood, P.bark]),
    dress: !short && n(9) < 0.6, apron: false, overall: null, scarf: n(10) < 0.4 ? any(11, [P.red, P.gold, P.teal, P.violet]) : null, cape: null, bag: false, hat: !short && n(12) < 0.5 ? 'flower' : null, rolled: false,
  };
  const wear: Record<string, Partial<Outfit>> = {
    farmer: { hat: 'straw', overall: o.dress ? null : P.blue, apron: o.dress, rolled: true }, miller: { apron: true, hat: 'cap', rolled: true }, baker: { apron: true, hat: 'baker', scarf: P.red },
    cook: { apron: true, hat: 'kerchief', rolled: true }, fisher: { hat: 'cap', overall: P.gold, dress: false }, woodcutter: { overall: P.wood, dress: false, rolled: true, hat: null }, miner: { hat: 'lamp', overall: P.slate, dress: false },
    carpenter: { overall: P.green, dress: false, rolled: true, hat: 'cap' }, healer: { cape: P.leaf2, bag: true, scarf: null }, forager: { bag: true, cape: P.olive, hat: 'flower' },
  };
  return Object.assign(o, own(wear, c.job));
}

/** Paints one part with a soft line of its own, so arms, legs and clothes stay readable. */
function part(s: Sprite, f: (t: Sprite) => void, line = 0.6): void { const t = new Sprite(s.w, s.h); f(t); s.stamp(t.outline(line), 0, 0); }

/** A rounded limb, lit from the upper left. */
function limb(t: Sprite, x0: number, y0: number, x1: number, y1: number, r0: number, r1: number, r: Ramp, b = 0.7): void {
  const m = Math.max(r0, r1) + 1, dx = x1 - x0, dy = y1 - y0;
  for (let y = fl(Math.min(y0, y1) - m); y <= Math.max(y0, y1) + m; y++) for (let x = fl(Math.min(x0, x1) - m); x <= Math.max(x0, x1) + m; x++) {
    const k = cl(((x + 0.5 - x0) * dx + (y + 0.5 - y0) * dy) / (dx * dx + dy * dy || 1)), q = mix(r0, r1, k), u = x + 0.5 - x0 - dx * k, v = y + 0.5 - y0 - dy * k;
    if (u * u + v * v <= q * q) t.px(x, y, at(r, cl(b - (u / q) * 0.2 - (v / q) * 0.08 - k * 0.08)));
  }
}
function cloth(t: Sprite, cx: number, y0: number, y1: number, half: (k: number) => number, r: Ramp, hem?: Ramp, folds = false): void {
  for (let y = y0; y <= y1; y++) {
    const k = (y - y0) / (y1 - y0), h = half(k);
    for (let x = Math.round(cx - h); x < Math.round(cx + h); x++) {
      const u = (x + 0.5 - cx) / h, fold = folds && k > 0.35 && Math.abs(Math.sin((u * 3.1 + 0.6) * 2.2)) < 0.3 ? 0.17 : 0;
      t.px(x, y, hem && y >= y1 - 1 ? at(hem, 0.8 - u * 0.2) : at(r, cl(0.74 - u * 0.22 - k * 0.12 - fold)));
    }
  }
}

export function person(o: Outfit, view: View, pose: Pose): Sprite {
  const s = new Sprite(W, H), cx = FOOT.x, up = view === 'back', walking = pose.kind === 'walk', working = pose.kind === 'work';
  const ph = walking ? (pose.frame / 6) * Math.PI * 2 : 0, sw = walking ? Math.sin(ph) : 0;
  // 0 is the top of the swing and 1 the bottom.
  const hit = working ? [0, 0.35, 1, 0.8][pose.frame % 4] : 0;
  const B = UP + (walking && Math.abs(Math.cos(ph)) > 0.6 ? -1 : 0) + (working && hit > 0.7 ? 1 : 0), foot = 47 + UP, { skin } = o, S = o.shirt;

  const strand = (x: number, y: number, extra = 0): RGB => {
    const dx = x + 0.5 - cx, dy = y + 0.5 - (5 + B), d = Math.hypot(dx, dy * 0.9), L = Math.atan2(dx, Math.max(0.2, dy + 3)) * 3.1 + 40, u = L - fl(L);
    let t = 0.64 - u * 0.2 - dx * 0.018 - Math.max(0, dy - 9) * 0.012 + extra;
    if (o.curl) { const c = cells(x, y, 3.6, o.seed & 255); t = 0.64 - (c.dx + c.dy) * 0.36 - dx * 0.018 - (c.edge < 0.6 ? 0.12 : 0) + extra; }
    else { if (u > 0.84) t -= 0.17; if (d > 5.5 + u * 1.6 && d < 8 + u * 1.4) t += 0.22; }
    return at(o.hair, cl(t));
  };
  const behind = (t: Sprite): void => {
    const len = o.style === 'long' ? 35 : o.style === 'bob' ? 25 : 0, mid = cx - 1.5;
    for (let y = 12; y <= len; y++) for (let x = cx - 12; x < cx + 11; x++) {
      const k = (y - 12) / (len - 12);
      if (Math.abs(x + 0.5 - mid) < (o.style === 'long' ? 9.6 - k * 2.4 : 9.8 - k * 0.8) && y < len - ((x * 7) % 3)) t.px(x, y + B, strand(x, y + B, -k * 0.13 - (up ? 0 : 0.08)));
    }
    if (o.style === 'braid') { const n = up ? -3 : -8; for (let i = 0; i < 4; i++) t.ball(cx + n + (i & 1), 24 + i * 3.6 + B, 2.7 - i * 0.25, 2.4, o.hair, 0.66); t.rect(cx + n - 1, 36 + B, 3, 1, P.red[3]); t.ball(cx + n + 0.5, 38 + B, 1.7, 2, o.hair, 0.55); }
    if (o.style === 'bun') t.ball(cx - (up ? 1 : 5), 5.4 + B, 4.4, 3.8, o.hair, 0.72);
  };
  // Legs stride along the slant of the ground.
  const leg = (n: number, far = false): void => part(s, t => {
    const rise = walking ? Math.max(0, Math.cos(ph) * n) * 2.6 : 0, hx = cx + n * 2.8, go = walking ? sw * n * 3.8 : working ? n * 1.2 : 0, fx = hx + go, fy = foot - rise + (up ? -1 : 1) * go * 0.4 + (far ? -0.6 : 0);
    limb(t, hx, 37 + B, fx, fy - 1, 2.6, 2, o.pants, far ? 0.5 : 0.68);
    for (let y = -2; y < 3; y++) for (let x = -4; x < 5; x++) if (y < 0 ? Math.abs(x + 0.5) < 2.3 : Math.abs(x + 0.5 - (up ? 0 : 0.4)) < 2.9)
      t.px(Math.round(fx) + x, Math.round(fy + 1) + y, y === 2 ? o.boot[0] : y === -2 ? o.boot[4] : at(o.boot, (far ? 0.46 : 0.64) - x * 0.05 - y * 0.03));
  });
  // Where the hands are while working: they swing from over the shoulder down to the job, off to the right.
  const reach = [mix(cx + 1, cx + 9, hit), mix(20, up ? 29 : 34, hit) + B];
  const arm = (n: number, far = false): void => part(s, t => {
    const x0 = cx + n * 6, y0 = 28 + B, x1 = working ? reach[0] - (far ? 0 : 1.5) : x0 + n * 1.5 - sw * n * 3, y1 = working ? reach[1] : 36 - Math.abs(sw) + B, m = o.rolled ? 0.45 : 0.8;
    limb(t, x0, y0, x1, y1, 2.1, 1.9, skin, far ? 0.56 : 0.76); limb(t, x0, y0, mix(x0, x1, m), mix(y0, y1, m), 2.6, 2.4, S, far ? 0.5 : 0.7); limb(t, x1, y1 + 0.6, x1, y1 + 0.7, 1.9, 1.9, skin, far ? 0.56 : 0.82);
  });
  const tool = (): void => { if (working && pose.tool !== 'hands') part(s, t => drawTool(t, pose.tool, reach[0], reach[1], mix(-2.2, up ? -0.2 : 0.55, hit))); };

  if (up) { if (working) { arm(1, true); arm(-1, true); } tool(); } else part(s, behind);
  if (!working) arm(1, true);
  leg(up ? -1 : 1, true); leg(up ? 1 : -1);
  part(s, t => {
    cloth(t, cx, 25 + B, (o.dress ? 42 : 39) + B, k => (k < 0.5 ? 6 - k * 1.4 : 5.3 + (k - 0.5) * (o.dress ? 7 : 2.2)), S, o.dress ? P.plaster : undefined, true);
    if (o.overall) {
      const c = o.overall;
      for (let y = 29; y < 40; y++) for (let x = cx - 5; x < cx + 6; x++) if (t.on(x, y + B)) t.px(x, y + B, at(c, cl(0.74 - (x - cx) * 0.03 - (y - 29) * 0.018)));
      for (const x of [cx - 4, cx + 3]) t.rect(x, 25 + B, 2, 5, c[3]);
      if (!up) { t.rect(cx - 1, 32 + B, 4, 3, c[1]); t.rect(cx - 1, 32 + B, 4, 1, c[4]); t.px(cx - 3, 29 + B, P.gold[4]); t.px(cx + 3, 29 + B, P.gold[4]); }
    }
    if (o.apron && !up) {
      for (let y = 30; y < (o.dress ? 41 : 39); y++) { const h = 3.6 + (y - 30) * 0.12; for (let x = -h; x < h; x++) t.px(cx + 1 + x, y + B, at(P.plaster, cl(0.95 - (x + h) * 0.03 - (y - 30) * 0.02))); }
      t.rect(cx - 2, 27 + B, 7, 3, P.plaster[4]); t.rect(cx + 2, 35 + B, 2, 2, P.plaster[2]);
    }
    if (!o.overall) { t.rect(cx - 6, 33 + B, 12, 2, o.apron ? P.plaster[2] : P.wood[1]); if (!up && !o.apron) t.rect(cx + 1, 33 + B, 2, 2, P.gold[4]); }
  });
  if (o.bag) part(s, t => { const x = cx - 8; for (let i = 0; i < 10; i++) t.px(cx + 5 - i, 26 + i + B, P.wood[1]); t.rect(x, 36 + B, 6, 5, P.wood[3]); t.rect(x, 36 + B, 6, 2, P.wood[4]); t.px(x + 3, 38 + B, P.gold[4]); });
  if (!up) { if (working) arm(1, true); tool(); }
  if (!up || !working) arm(-1);
  if (o.cape) part(s, t => cloth(t, cx, 24 + B, 30 + B, k => 5.4 + k * 3, o.cape!, P.hay));
  if (!up) s.rect(cx - 1, 24 + B, 4, 2, skin[1]);
  if (o.scarf) part(s, t => { t.ball(cx, 25.5 + B, 6, 2.6, o.scarf!, 0.72); if (!up) t.rect(cx + 1, 27 + B, 3, 4, o.scarf![2]); });

  // The head, turned a little to the right.
  part(s, t => {
    for (let y = 13; y <= 25; y++) for (let x = cx - 10; x < cx + 10; x++) {
      const v = y < 18 ? 0 : (y - 18) / 7.6, c = cx + 0.4 + Math.max(0, v), u = (x + 0.5 - c) / 8.4;
      if (Math.abs(x + 0.5 - c) < 8.4 * Math.sqrt(Math.max(0, 1 - v * v * (0.72 + v * 0.2)))) t.px(x, y + B, at(skin, cl(0.92 - Math.max(0, u) * 0.18 - (y > 22 ? 0.1 : 0) - (y > 24 ? 0.1 : 0))));
    }
    t.ball(cx - 7.6, 19.5 + B, 1.8, 2.3, skin, 0.74);
  }, 0.66);
  if (!up) {
    const dark = rgb('#33233f'), mouth = skin[0], shut = pose.kind === 'blink' || (working && hit === 1);
    for (const [x, w] of [[cx - 4, 3], [cx + 4, 3]]) {
      s.rect(x, 14 + B, w, 1, o.hair[1]);
      if (shut) { s.rect(x, 20 + B, w, 1, dark); s.px(x - 1, 19 + B, dark); continue; }
      s.rect(x, 16 + B, w, 5, dark); s.rect(x, 17 + B, 1, 2, '#fffaf0'); s.rect(x + 1, 19 + B, w - 1, 2, o.eye);
      if (o.style !== 'short' && x < cx) s.px(x - 1, 16 + B, dark);
    }
    for (const x of [cx - 6, cx + 6]) for (let i = 0; i < 2; i++) s.px(x + i, 21 + B, rgb('#f0705c'), 0.45);
    s.px(cx, 22 + B, mouth); s.rect(cx + 1, 23 + B, 2, 1, mouth); s.px(cx + 3, 22 + B, mouth);
    if (o.beard) part(s, t => { for (let y = 19; y < 29; y++) for (let x = cx - 9; x < cx + 11; x++) { const q = Math.abs(x + 0.5 - (cx + 1.5)); if (q < 8.2 - Math.max(0, y - 21) * 0.95 && (q > 6.4 || y > 21) && !(y === 23 && q < 2)) t.px(x, y + B, strand(x, y + B, 0.08)); } });
  }
  part(s, t => {
    for (let y = 2; y < 26; y++) for (let x = cx - 12; x < cx + 12; x++) {
      const X = x + 0.5 - cx, u = (X + 0.5) / 10.2, v = (y + 0.5 - 15.2) / (o.curl ? 11.6 : 11), dome = u * u + v * v < (o.curl ? (cells(x, y, 3.6, o.seed & 255).edge < 1 ? 0.9 : 1.05) : 1), low = o.style === 'short' ? 18.5 : 23;
      let inn: boolean;
      if (up) inn = (dome && !(X > 7.4 && y > 17)) || (y > 14 && y < 22 + ((x * 5) % 3) && X > -9.6 && X < 7.4);
      else { const q = Math.abs(X - o.part - 2), l = (q % 4.3) / 4.3, fr = Math.min(15.3, 10.6 + q * 0.24 + (l < 0.72 ? l * 4.2 : (1 - l) * 10) * 0.6); inn = (dome && y < fr) || (X > -10.4 && X < -6.4 && y > 10 && y < low - ((x * 3) % 2)) || (X > 8.4 && X < 10 && y > 10 && y < low - 3); }
      if (inn) t.px(x, y + B, strand(x, y + B));
    }
  }, 0.5);
  if (up && o.style !== 'short') part(s, behind, 0.5);
  if (o.hat) part(s, t => drawHat(t, o, cx, B, up), 0.5);
  return s.outline(0.34);
}

function drawTool(t: Sprite, tool: Tool, x: number, y: number, a: number): void {
  const len = tool === 'rod' ? 24 : tool === 'sickle' ? 7 : tool === 'hammer' ? 10 : 16, c = Math.cos(a), n = Math.sin(a);
  for (let i = -3; i < len; i++) { const X = x + c * i, Y = y + n * i; t.px(X, Y, P.wood[4]); t.px(X, Y + 1, P.wood[2]); }
  const hx = x + c * len, hy = y + n * len;
  if (tool === 'rod') { for (let i = 0; i < 16 && hy + i < FOOT.y; i++) t.px(hx, hy + i, P.iron[4]); return; }
  if (tool === 'sickle') { for (let q = 0; q < 14; q++) { const b = a - 1.4 + q * 0.2; t.px(hx + Math.cos(b) * 5, hy + Math.sin(b) * 5, P.iron[q & 1 ? 4 : 5]); t.px(hx + Math.cos(b) * 4, hy + Math.sin(b) * 4, P.iron[3]); } return; }
  // The head of the tool lies across the end of its handle.
  const px = -n, py = c || 1, wide = tool === 'pick' ? 7 : tool === 'axe' ? 5 : 4;
  for (let k = tool === 'axe' ? -1 : -wide; k <= wide; k++) for (let d = 0; d < (tool === 'pick' ? 3 - Math.abs(k) / 3.5 : 4); d++) t.px(hx + px * k - c * d, hy + py * k - n * d, P.iron[k > 2 ? 5 : d ? 3 : 4]);
}

function drawHat(t: Sprite, o: Outfit, cx: number, B: number, up: boolean): void {
  const dome = (y0: number, y1: number, rx: number, ry: number, r: Ramp, band?: Ramp): void => {
    for (let y = y0; y < y1; y++) for (let x = cx - 12; x < cx + 12; x++) { const u = (x + 0.5 - cx) / rx, v = (y + 0.5 - y1) / ry; if (u * u + v * v < 1) t.px(x, y + B, band && y > y1 - 4 ? at(band, 0.62 - u * 0.25) : at(r, cl(0.7 - u * 0.24 - v * 0.12))); }
  };
  switch (o.hat) {
    case 'straw':
      t.ball(cx, 11.5 + B, 15, 3.8, P.hay, 0.66);
      for (let i = 0; i < 26; i++) t.px(cx - 13 + i, 11 + B + (i & 1), P.hay[2]);
      dome(1, 11, 8, 10, P.hay, P.red); return;
    case 'baker':
      for (const [x, y, q] of [[-5, 4.6, 4.4], [5, 4.6, 4.4], [0, 3.4, 4.8]]) t.ball(cx + x, y + B, q, q * 0.85, P.plaster, 0.95);
      for (let y = 6; y < 11; y++) for (let x = -8; x < 8; x++) t.px(cx + x, y + B, y === 10 ? P.plaster[1] : at(P.plaster, cl(0.95 - (x + 8) * 0.025 - (x % 4 === 0 ? 0.15 : 0)))); return;
    case 'lamp': dome(2, 12, 10.8, 10, P.hay, P.iron); if (!up) { const x = cx + 1; t.rect(x, 4 + B, 5, 5, P.iron[2]); t.rect(x + 1, 5 + B, 3, 3, '#fff3b8'); } return;
    case 'cap': dome(3, 12, 10.6, 9, o.overall ?? P.slate); if (!up) t.rect(cx - 5, 11 + B, 17, 2, P.slate[1]); return;
    case 'kerchief': dome(2, 13, 10.6, 11, P.plaster); for (let i = 0; i < 9; i++) t.px(cx - 8 + ((i * 7) % 17), 5 + ((i * 5) % 7) + B, P.red[3]); t.ball(up ? cx - 2 : cx - 9, 17 + B, 3, 2.4, P.plaster, 0.8); return;
    case 'flower': if (!up) { const x = cx - 6, y = 10 + B; for (const [a, b] of [[0, -2], [-2, 0], [2, 0], [0, 2]]) t.rect(x + a - 1, y + b - 1, 2, 2, '#fff4e2'); t.rect(x - 1, y - 1, 2, 2, P.gold[3]); }
  }
}
