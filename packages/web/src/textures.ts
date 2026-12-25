import type { CharacterView, Terrain } from '@metaville/shared';
import type Phaser from 'phaser';

// Stand-in art drawn in code, 16 pixels to a tile. Final art replaces this file.

export const T = 16;
type Pen = (color: string, x: number, y: number, w: number, h: number) => void;

/** Draws a texture once and returns its key. */
function paint(scene: Phaser.Scene, key: string, w: number, h: number, draw: (r: Pen) => void): string {
  if (scene.textures.exists(key)) return key;
  const t = scene.textures.createCanvas(key, w, h)!;
  draw((color, x, y, dw, dh) => { t.context.fillStyle = color; t.context.fillRect(x, y, dw, dh); });
  t.refresh();
  return key;
}

function ground(r: Pen, t: Terrain, x: number, y: number, i: number, j: number): void {
  const odd = (i + j) % 2 === 1, n = (i * 7 + j * 13) % 5;
  const flecks = (c: string): void => { r(c, x + 2 + n, y + 4, 2, 1); r(c, x + 11 - n, y + 11, 2, 1); };
  switch (t) {
    case 'path': r('#e6d3a0', x, y, T, T); flecks('#d6c08a'); return;
    case 'water': r('#5aa7e0', x, y, T, T); r('#a5d6f5', x + n, y + 4, 5, 1); r('#a5d6f5', x + 9 - n, y + 11, 4, 1); return;
    case 'soil': r('#c79a5c', x, y, T, T); for (let k = 2; k < T; k += 5) r('#b3864a', x, y + k, T, 1); return;
    case 'hill': r(odd ? '#c9c08d' : '#cec694', x, y, T, T); flecks('#aaa172'); return;
    case 'forest': r(odd ? '#6fb566' : '#75bb6c', x, y, T, T); flecks('#5da056'); return;
    case 'tall_grass':
      r('#83c670', x, y, T, T);
      for (let a = 0; a < 4; a++) { r('#3f9a55', x + a * 4, y + 3, 2, 5); r('#2f7d46', x + a * 4 + 2, y + 9, 2, 6); }
      return;
    case 'wall':
      r('#6fb566', x, y, T, T); r('#7a5534', x + 6, y + 11, 4, 5); r('#2f7d46', x + 1, y + 2, 14, 10); r('#3f9a55', x + 2, y, 12, 9); r('#63b96b', x + 4, y + 1, 5, 3);
      return;
    default: r(odd ? '#8fd07a' : '#96d681', x, y, T, T); flecks('#7fc06b');
  }
}

/** The whole map as one picture, redrawn each time the world is sent. */
export function terrainTexture(scene: Phaser.Scene, terrain: Terrain[], w: number, h: number): string {
  if (scene.textures.exists('terrain')) scene.textures.remove('terrain');
  return paint(scene, 'terrain', w * T, h * T, r => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) ground(r, terrain[j * w + i]!, i * T, j * T, i, j);
  });
}

const ROOFS: Record<string, string> = {
  house: '#d2574a', mill: '#dd9a3c', bakery: '#c45d8a', workshop: '#7d6bb0', inn: '#4d7fc4', healer: '#e8e4da', market: '#3f9a9a',
};
/** Buildings are drawn one tile taller than they stand, for the roof. */
export const ROOF = 8;

export function buildingTexture(scene: Phaser.Scene, kind: string, w: number, h: number): string {
  const W = w * T, H = h * T + ROOF;
  return paint(scene, `building-${kind}-${w}x${h}`, W, H, r => {
    if (kind === 'well') {
      r('#7a5534', 1, 4, 2, 14); r('#7a5534', 13, 4, 2, 14); r('#d2574a', 0, 0, 16, 6); r('#9aa0a6', 1, 14, 14, 9); r('#4c87b8', 3, 15, 10, 3); r('#7d8388', 1, 20, 14, 3);
      return;
    }
    const roof = Math.round(H * 0.45), color = ROOFS[kind] ?? '#8a8f98';
    r('#f5ead0', 3, roof - 2, W - 6, H - roof); r('#d9c9a3', 3, H - 6, W - 6, 4);
    r(color, 0, 2, W, roof - 2); r('#ffffff55', 0, 2, W, 4);
    for (let y = 10; y < roof - 2; y += 6) r('#00000022', 0, y, W, 1);
    if (kind === 'market') { for (let x = 0; x < W; x += 16) r('#ffffffcc', x, 2, 8, roof - 2); r('#a87b4a', 6, H - 14, W - 12, 8); r('#e8b64c', 10, H - 18, 6, 4); r('#d2574a', 24, H - 18, 6, 4); return; }
    const door = Math.round(W / 2) - 5;
    r('#7a5534', door, H - 19, 11, 17); r('#f3cf55', door + 8, H - 11, 2, 2);
    for (const x of [8, W - 20]) { r('#6db7e3', x, H - 20, 12, 9); r('#ffffff', x + 5, H - 20, 1, 9); }
    if (kind === 'healer') { r('#d2574a', W / 2 - 2, 7, 4, 12); r('#d2574a', W / 2 - 6, 11, 12, 4); }
    if (kind === 'bakery') r('#7a5534', W - 14, 0, 6, 8);
  });
}

/** `part` is how much is left, from 0 to 2. */
export function nodeTexture(scene: Phaser.Scene, kind: string, part: number): string {
  return paint(scene, `node-${kind}-${part}`, T, 24, r => {
    switch (kind) {
      case 'field': for (let a = 0; a < 4; a++) { if (part > 0) r('#f0d169', a * 4 + 1, part === 2 ? 11 : 16, 2, part === 2 ? 12 : 7); else r('#8fae5a', a * 4 + 1, 21, 1, 2); } return;
      case 'tree':
        r('#00000022', 2, 21, 12, 3); r('#7a5534', 6, 15, 4, 8);
        if (part === 0) { r('#8a6440', 5, 17, 6, 6); return; }
        r('#2f7d46', 0, 4, 16, 13); r('#3f9a55', 1, 1, 14, 12); r('#63b96b', 3, 2, 6, 4); return;
      case 'rock': r('#00000022', 1, 21, 14, 3); r('#8b9097', 1, 11, 14, 11); r('#a9aeb5', 3, 9, 10, 6); r('#c8ccd1', 4, 10, 4, 2); return;
      case 'ore_vein': r('#00000022', 1, 21, 14, 3); r('#6d625a', 1, 11, 14, 11); r('#85786e', 3, 9, 10, 6); if (part > 0) { r('#e79a4d', 4, 12, 3, 3); r('#e79a4d', 9, 16, 3, 3); r('#f6c98f', 5, 12, 1, 1); } return;
      case 'berry_bush': r('#2f7d46', 1, 11, 14, 12); r('#4aa35e', 2, 9, 12, 9); if (part > 0) { r('#d2456a', 4, 12, 2, 2); r('#d2456a', 10, 11, 2, 2); r('#d2456a', 7, 16, 2, 2); } return;
      case 'herb_patch': r('#5fae6a', 3, 15, 2, 8); r('#5fae6a', 8, 13, 2, 10); r('#5fae6a', 12, 16, 2, 7); if (part > 0) { r('#b48ae0', 2, 13, 4, 3); r('#b48ae0', 7, 11, 4, 3); r('#b48ae0', 11, 14, 4, 3); } return;
      case 'fishing_spot': r('#a5d6f5', 2, 14, 12, 1); r('#a5d6f5', 4, 20, 8, 1); if (part > 0) { r('#35658c', 5, 16, 6, 3); r('#35658c', 11, 15, 2, 5); } return;
      default: r('#b48ae0', 4, 12, 8, 10);
    }
  });
}

export function characterTexture(scene: Phaser.Scene, look: CharacterView['look'], facing: CharacterView['facing'], frame: number): string {
  return paint(scene, `person-${look.hair}-${look.shirt}-${facing}-${frame}`, T, 22, r => {
    const side = facing === 'left' || facing === 'right', flip = facing === 'left';
    const f: Pen = (c, x, y, w, h) => r(c, flip ? T - x - w : x, y, w, h);
    const [a, b] = frame === 1 ? [1, 0] : frame === 2 ? [0, 1] : [0, 0];
    r('#00000033', 3, 20, 10, 2);
    f('#33415c', 4, 17 - a!, 3, 4); f('#33415c', 9, 17 - b!, 3, 4);
    f(look.shirt, 3, 11, 10, 7); f('#00000022', 3, 16, 10, 2);
    f('#f6cfa5', side ? 8 : 2, 12, 2, 4); if (!side) f('#f6cfa5', 12, 12, 2, 4);
    f('#f6cfa5', 3, 4, 10, 8);
    if (facing === 'up') f(look.hair, 2, 1, 12, 9);
    else {
      f(look.hair, 2, 1, 12, 5); f(look.hair, 2, 5, side ? 5 : 1, 4); if (!side) f(look.hair, 13, 5, 1, 4);
      if (side) f('#222222', 10, 7, 1, 2); else { f('#222222', 5, 7, 1, 2); f('#222222', 10, 7, 1, 2); }
    }
  });
}

export function creatureTexture(scene: Phaser.Scene, species: string): string {
  return paint(scene, `creature-${species}`, T, T, r => {
    r('#00000033', 3, 14, 10, 2);
    const eyes = (y: number): void => { r('#222222', 5, y, 2, 2); r('#222222', 10, y, 2, 2); };
    if (species === 'pebblit') { r('#9a9489', 2, 6, 12, 9); r('#b8b2a6', 4, 4, 8, 6); r('#e79a4d', 7, 2, 2, 3); eyes(8); return; }
    if (species === 'reedfin') { r('#4aa3b8', 3, 6, 10, 8); r('#8fd6e0', 5, 10, 6, 4); r('#e8b64c', 7, 1, 2, 6); r('#4aa3b8', 1, 8, 2, 4); r('#4aa3b8', 13, 8, 2, 4); eyes(8); return; }
    r('#7a5534', 5, 12, 2, 3); r('#7a5534', 9, 12, 2, 3); r('#5fae4f', 2, 4, 12, 9); r('#86cc6e', 4, 3, 8, 4); r('#d98ab0', 6, 1, 3, 3); eyes(8);
  });
}

export const pileTexture = (scene: Phaser.Scene): string =>
  paint(scene, 'pile', T, T, r => { r('#00000022', 3, 13, 10, 2); r('#b98a52', 3, 6, 10, 8); r('#d8ad73', 4, 5, 8, 4); r('#7a5534', 7, 4, 2, 3); });
