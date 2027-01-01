import * as T from 'three';
import { seeded } from './space';

/** A small, shared sheet of brushwork. Colour comes from each mesh.
 * Dark strokes and cool shadows sit on a light ground, so the same
 * wood can be painted cranberry red, pine green or left unfinished. */
export type Finish = 'wood' | 'slate' | 'stone' | 'limewash' | 'canvas' | 'glass';
const offset = { wood: 0, slate: 4, stone: 8, limewash: 11, canvas: 12, glass: 13 };
const count = { wood: 4, slate: 4, stone: 3, limewash: 1, canvas: 1, glass: 2 };
const size = 256,
  margin = 9,
  side = 5;
export const gain = { wood: 1.25, slate: 1.27, stone: 1.16, limewash: 1.116, canvas: 1.15, glass: 1.19 };
export function swatch(kind: Finish, n: number): [number, number] {
  const cell = 1 + offset[kind] + (Math.abs(Math.floor(n)) % count[kind]);
  return [cell % 4, Math.floor(cell / 4)];
}
export const uvAt = (tile: number, u: number) =>
  Math.round(((tile * size + margin + u * (size - margin * 2)) / (size * side)) * 65535);
export function paintSheet() {
  // Geometry and navigation are also tested without a DOM.
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side * size;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#fff';
  c.fillRect(0, 0, canvas.width, canvas.height);
  const r = seeded(1729);
  c.lineCap = 'round';
  function wash(x: number, y: number, ...colors: string[]) {
    const g = c.createLinearGradient(0, 0, x, y);
    colors.forEach((col, i) => g.addColorStop(i / (colors.length - 1), col));
    c.fillStyle = g;
    c.fillRect(-8, -8, 272, 272);
  }
  function mark(x: number, y: number, w: number, h: number, angle: number, col: string) {
    c.fillStyle = col;
    c.beginPath();
    c.ellipse(x, y, w, h, angle, 0, Math.PI * 2);
    c.fill();
  }
  function line(x: number, y: number, dx: number, dy: number, w: number, col: string) {
    c.lineWidth = w;
    c.strokeStyle = col;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + dx, y + dy);
    c.stroke();
  }
  for (let i = 0; i < 15; i++) {
    const x = ((i + 1) % 4) * size,
      y = Math.floor((i + 1) / 4) * size;
    c.save();
    c.beginPath();
    c.rect(x, y, size, size);
    c.clip();
    c.translate(x, y);
    if (i < 4) {
      wash(0, 256, '#78645d', '#dfd4c2', '#d9c9b8', '#d7c6b5', '#e3d5c3', '#756363');
      const knotX = 48 + r() * 156,
        knotY = 74 + r() * 104;
      for (let j = 0; j < 59; j++) {
        const yy = r() * 245,
          start = r() * 372 - 179,
          length = 18 + r() * 217;
        c.lineWidth = 1 + r() ** 2 * 5.8;
        c.strokeStyle = j % 3 ? '#60392b43' : '#fffbd981';
        c.beginPath();
        const freq = 0.012 + r() * 0.045;
        for (let m = start; m <= start + length; m += 3) {
          const u = (knotX - m) / 24,
            v = (yy - knotY) / 52;
          const bulge = i === 2 ? 0 : Math.sign(v) * Math.exp(-u * u - v * v) * 26;
          c.lineTo(m, yy + bulge + Math.sin(m * freq + yy) * 2.6 + Math.sin(m * 0.055 + yy * 0.046) * 3.2);
        }
        c.stroke();
      }
      if (i !== 2) {
        for (const k of [1, 0.73, 0.47])
          mark(knotX, knotY, 11 * k, 18 * k, 0.28, k === 0.73 ? '#e7c689' : '#7240259c');
      }
      line(2, 13, 247, 0, 7, '#fff8da');
      line(2, 239, 246, 0, 4, '#ffe2afab');
      for (const m of [10, 243])
        for (let j = 0; j < 5; j++) mark(m, 12 + r() * 236, r() * 8 + 1, 1 + r() * 5, r() * 0.24, '#4828266a');
    } else if (i < 8) {
      wash(0, 256, '#69615c', '#938780', '#b9ada6', '#d2c9c1', '#ded4ca', '#eadfd7', '#e6dfda', '#f5f0e8');
      for (let j = 0; j < 68; j++) {
        const x = r() * 256,
          y = r() * 249;
        const len = 20 + 128 * r();
        line(x, y, 0.036 * len, len, 0.33 + r() * 2.66, j % 3 ? '#452c222d' : '#fffde43b');
      }
      for (let j = 0; j < 6; j++) {
        const x = 6 + r() * 238,
          y = 166 + r() * 81;
        const span = 4 + r() * 9;
        line(x, y, -0.72 * span, 0.53 * span, 0.74, '#513e38a9');
        line(x - 0.72 * span, y + 0.53 * span, -0.29 * span, 0.933 * span, 0.85, '#4534366b');
      }
      for (let j = 0; j < 43; j++) {
        const xx = r() * 256,
          yy = r() * 256;
        mark(xx, yy, 3 + r() * 14, 8 + r() * 45, r() * 0.22 - 0.13, j % 3 ? '#cca39e27' : '#fffdef48');
      }
      for (let j = 0; j < 44; j++) mark(r() * 256, r() * 256, 1 + r() * 5, 0.8 + r() * 2.7, r(), '#78463732');
      for (let j = 0; j < 8; j++) {
        const x = r() * 257,
          y = 248 - r() * 7;
        mark(x, y, r() * 19 + 2, r() * 4 + 1, -0.022, j % 2 ? '#fffceb' : '#916751aa');
      }
      line(10, 0, 0, 255, 6, '#896d6b72');
      line(16, 0, 0, 256, 4, '#fff6ea64');
      line(242, 5, 0, 236, 4, '#fee6d455');
      line(247, 0, 0, 256, 6, '#7656568f');
    } else if (i < 12) {
      wash(0, 256, '#c6aea5', '#f0e9da', '#f8f5e8', '#eae6df', '#c7b6aa');
      for (let j = 0; j < 390; j++) {
        const s = r() ** 3;
        mark(256 * r(), 256 * r(), s * 12 + 1, s * 5 + 0.7, r() * 0.8 - 0.4, j % 4 ? '#fff9e232' : '#875d492d');
      }
      if (i < 11) {
        line(17, 18, 222, 0, 11, '#fffbe5e3');
        for (let j = 0; j < 9; j++) mark(r() * 255, j % 2 ? 247 : 8, 8 + r() * 14, 4 + r() * 8, r(), '#82635563');
      }
    } else if (i === 12) {
      wash(0, 256, '#a08d81', '#f6ece0', '#ded7ce', '#faf5e2', '#d1c3c2');
      for (let j = 1; j < 256; j += 5) {
        line(j, 0, 0, 256, 1.3, '#7f615224');
        line(0, j, 256, 0, 1.1, '#fff2ca79');
      }
      for (const xx of [14, 242]) {
        line(xx, 0, 0, 256, 6, '#7842375a');
        line(xx + 4, 0, 0, 256, 2, '#fffada');
      }
      for (const yy of [22, 226]) {
        line(0, yy, 256, 0, 5, '#66363460');
        line(0, yy + 4, 256, 0, 2.2, '#fff6d2');
        for (let j = 3; j < 252; j += 18) line(j, yy - 4, 7, 0, 2.6, '#ffe6a69d');
      }
    } else {
      wash(0, 256, '#526775', '#c1d6d9', '#e1dfcf', '#8a8a89', '#5b7174');
      line(154 + (i % 2) * 72, 0, -146, 231, 42, '#ffffef73');
      line(197 + (i % 2) * 72, 0, -148, 236, 11, '#fffdea96');
    }
    c.restore();
  }
  woodland(c);
  papers(c);
  // Herringbone twill and two rows of running stitches. These
  // stay inside the chart even on a cover raised over a guest.
  c.save();
  c.translate(0, 4 * size);
  c.beginPath();
  c.rect(0, 0, size, size);
  c.clip();
  c.fillStyle = '#e8e6df';
  c.fillRect(0, 0, size, size);
  for (const direction of [1, -1]) {
    for (let x = 0; x < 256; x += 16) {
      for (let y = -8; y < 256; y += 3) {
        const at = x + (direction < 0 ? 8 : 0);
        line(at, y + (direction < 0 ? 7 : 0), 8, 7 * direction, 1.03, '#472a2542');
        line(at, y + (direction < 0 ? 8 : 1), 8, 7 * direction, 0.61, '#fff3bf8c');
      }
    }
    const x = 128 + direction * 91;
    for (let j = 0; j < 256; j += 8) line(x, j, 0, 4, 2.3, '#fff9ce');
  }
  c.restore();
  const tex = new T.CanvasTexture(canvas);
  tex.flipY = false;
  tex.anisotropy = 4;
  return tex;
}

/** Reserve the last column for tree bark, drooping willow sprays,
 * and silhouettes for the sprays at the ends of the branches. */
export const bark = [4, 0] as const,
  willow = [4, 1] as const,
  bud = [4, 2] as const,
  bough = [4, 3] as const,
  pine = [4, 4] as const;
function woodland(c: CanvasRenderingContext2D) {
  const r = seeded(30265);
  c.save();
  c.translate(4 * size, 0);
  c.lineJoin = 'round';
  const tile = (i: number, transparent: boolean, paint: () => void) => {
    c.save();
    c.translate(0, i * size);
    c.beginPath();
    c.rect(0, 0, size, size);
    c.clip();
    if (transparent) c.clearRect(0, 0, size, size);
    paint();
    c.restore();
  };
  tile(0, false, () => {
    c.fillStyle = '#d0b9ab';
    c.fillRect(0, 0, size, size);
    for (let i = -3; i < 40; i++) {
      const base = i * 7.2;
      const start = r() * 180 - 120;
      const wiggle = () => {
        c.beginPath();
        for (let y = start; y <= start + 206; y += 4) {
          const knot = Math.exp(-((y - 91) ** 2) * 0.0015);
          const x =
            base +
            6 * Math.sin(base * 0.06 + y * 0.033) +
            5 * Math.sin(y * 0.019 + base * 0.13) +
            20 * knot * Math.sign(base - 76) * Math.exp(-Math.abs(base - 76) * 0.064);
          c.lineTo(x, y);
        }
        c.stroke();
      };
      c.lineWidth = r() * 8 + 2;
      c.strokeStyle = i % 3 ? '#99655972' : '#ffe9b1a6';
      wiggle();
      c.translate(-1, 0);
      c.lineWidth = r() * 1.7 + 0.81;
      c.strokeStyle = i % 3 ? '#684640ac' : '#fff9db';
      wiggle();
      c.translate(1, 0);
    }
    for (const f of [1, 0.72, 0.57, 0.28]) {
      c.fillStyle = f === 0.72 ? '#d9b592' : f === 0.57 ? '#9f7064' : '#684640';
      c.beginPath();
      c.ellipse(73, 92, 10 * f, 16 * f, -0.25, 0, Math.PI * 2);
      c.fill();
    }
    for (let i = 0; i < 92; i++) {
      c.fillStyle = i % 2 ? '#fffcdb81' : '#563f412f';
      c.beginPath();
      c.ellipse(256 * r(), 256 * r(), 0.5 + r() * 2, 2 + r() * 12, r() * 0.32 - 0.16, 0, Math.PI * 2);
      c.fill();
    }
  });
  // The silhouettes have a central fold, a warm sun-facing edge and
  // a few veins. Each sprig emerges from the branch at the same point.
  function blade(x: number, y: number, angle: number, len: number, w: number, fir = false) {
    c.save();
    c.translate(x, y);
    c.rotate(-angle);
    c.scale(w, len);
    const bend = r() * 0.47 - 0.235;
    const edge = (sign: number) => {
      c.beginPath();
      c.moveTo(0, 0);
      c.bezierCurveTo(sign * 0.74, 0.187, sign * 1.44 + bend, 0.498, bend, 0.995);
      c.quadraticCurveTo(bend * 0.22, 0.558, 0, 0);
      c.fill();
    };
    const value = r();
    c.fillStyle = value < 0.25 ? '#829481' : value < 0.6 ? '#b9bdb3' : '#dedfc7';
    edge(1);
    c.fillStyle = value < 0.25 ? '#dbe2c6' : value < 0.6 ? '#f3f7dc' : '#fffde1';
    edge(-1);
    c.beginPath();
    c.moveTo(0, 0);
    c.quadraticCurveTo(bend * 0.26, 0.557, bend * 0.85, 0.9);
    c.strokeStyle = '#f9f9dfa1';
    c.lineWidth = 0.033;
    c.stroke();
    if (!fir) {
      c.lineWidth = 0.015;
      for (let k = 1; k < 4; k++)
        for (const s of [-1, 1]) {
          c.beginPath();
          c.moveTo(bend * k * 0.125, 0.167 * k);
          c.quadraticCurveTo(s * 0.319, 0.197 * k + 0.058, s * 0.54, 0.167 * k + 0.16);
          c.stroke();
        }
    }
    c.restore();
  }
  tile(1, true, () => {
    for (let k = -2; k <= 2; k++) {
      const offset = k * 41;
      const length = 222 - Math.abs(k) * 29 - 48 * r();
      const base = 128 + 8 * k;
      const x = (f: number) => base + (offset - 8 * k) * Math.sin(f * 1.77) + 6 * Math.sin(f * 3 + 2 * k);
      c.beginPath();
      c.strokeStyle = '#8f986a';
      c.lineWidth = 2.71;
      for (let j = 0; j < 20; j++) c.lineTo(x(j / 19), (length * j) / 19);
      c.stroke();
      for (let j = 0; j < 19; j++) {
        const t = j / 19;
        blade(
          x(t),
          t * length,
          (j % 2 ? -1 : 1) * (0.364 + 0.389 * r()) + k * (1 - t) * 0.17,
          22 + r() * 23,
          5 + r() * 4.8
        );
      }
    }
  });
  function twig(x: number, y: number, angle: number, len: number, fir: boolean, small = false) {
    c.save();
    c.translate(x, y);
    c.rotate(-angle);
    c.lineWidth = fir ? 3.6 : 2.53;
    c.strokeStyle = '#9a8353';
    const bend = (r() - 0.5) * len * 0.176;
    c.beginPath();
    c.moveTo(0, -1);
    c.quadraticCurveTo(bend, len * 0.46, 0, len);
    c.stroke();
    const n = fir ? Math.round(len * 0.138) : Math.ceil(len * 0.058);
    for (let i = 0; i < n; i++)
      for (const side of [-1, 1]) {
        const t = (i + r() * 0.82) / n;
        const w = small ? 27 : fir ? 32 : 36;
        const l = w * (0.671 + 0.518 * r()) * (1 - 0.196 * t);
        blade(
          2 * bend * (1 - t) * t,
          t * len,
          side * (1.4 - 0.728 * t + r() * 0.572),
          l,
          l * (fir ? 0.084 : 0.243 + r() * 0.106),
          fir
        );
      }
    blade(0, len * 0.944, r() * 0.386 - 0.2, small ? 26 : 37, fir ? 3.8 : 7.9, fir);
    c.restore();
  }
  function spray(fir: boolean, small: boolean) {
    c.beginPath();
    c.moveTo(128, 0);
    c.lineTo(130, 210);
    c.strokeStyle = '#927645';
    c.lineWidth = fir ? 4.8 : 3.5;
    c.stroke();
    for (let i = 0; i < 4; i++)
      for (const side of [-1, 1]) {
        const t = (i + r() * 0.83) / 4;
        const angle = side * (1.08 - t * 0.411 + (r() - 0.5) * 0.244);
        const length = (small ? 84 : 104) - 23 * t + 12 * r();
        twig(128, 8 + t * 154, angle, length, fir, small);
      }
    twig(129, 25, -0.063, 183, fir, small);
  }
  tile(2, true, () => spray(false, true));
  tile(3, true, () => spray(false, false));
  tile(4, true, () => spray(true, false));
  c.restore();
}

/** Three block prints, small enough to repeat between beams. */
function papers(c: CanvasRenderingContext2D) {
  for (let k = 0; k < 3; k++) {
    c.save();
    c.translate((k + 1) * size, 4 * size);
    c.beginPath();
    c.rect(0, 0, size, size);
    c.clip();
    c.fillStyle = '#fcf8ee';
    c.fillRect(0, 0, size, size);
    for (let j = 0; j <= 8; j++)
      for (let i = 0; i < 6; i++) {
        c.save();
        c.translate((i + 0.5 * (j % 2)) * 47.6 + 8.8, 9 + 29.75 * j);
        const mark = (x: number, y: number, w: number, h: number, theta: number, col: string) => {
          c.beginPath();
          c.ellipse(x, y, w, h, theta, 0, Math.PI * 2);
          c.fillStyle = col;
          c.fill();
        };
        const leaf = '#47655342',
          sand = '#a467304f';
        if (k === 0) {
          mark(0, 2, 0.817, 9, 0.18, leaf);
          for (const sign of [-1, 1]) {
            mark(4 * sign, 3, 2.1, 5, 0.67 * sign, leaf);
            mark(3 * sign, -6, 2.4, 4.4, sign * 0.68, '#c27d533e');
          }
          mark(0, -8, 2.5, 4.16, 0.11, sand);
        } else if (k === 1) {
          for (const sign of [-1, 1]) {
            c.fillStyle = sand;
            c.beginPath();
            c.moveTo(-7, 0);
            c.lineTo(0, sign * 2);
            c.lineTo(7, 0);
            c.lineTo(0, sign * 10);
            c.fill();
          }
          for (const s of [-1, 1]) mark(12 * s, 0, 1.76, 1.76, 0, '#9c63534d');
        } else {
          c.rotate(0.381);
          for (const s of [-1, 1])
            for (let l = 0; l < 3; l++) {
              mark(2.68 * s, -3 + l * 4.1, 1.55, 3.42, -s * 0.941, leaf);
            }
          mark(0, -7, 1.91, 3.61, 0, sand);
        }
        c.restore();
      }
    c.restore();
  }
}
