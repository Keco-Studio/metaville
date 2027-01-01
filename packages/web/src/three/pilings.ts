import * as T from 'three';
import { gain, swatch } from './paint';
import { between, tau, type Art, type Tint } from './art';

/** The pilings are known when the terrain is built. Index the nearest one
 * in a small grid so shading a stretch of river costs the same in a town
 * with a hundred bridges as one with a single pier. Store positions, not
 * prepainted rings. The current can turn around the actual post in metres. */
export class Pilings {
  private posts: [number, number, number, number][] = [];
  private map?: T.DataTexture;
  private area = new T.Box2();
  readonly grid = new T.Vector3();
  add(x: number, z: number, radius: number, round = false) {
    this.area.expandByPoint(new T.Vector2(x, z));
    this.posts.push([x, z, radius, round ? 1 : -1]);
  }
  get lookup() {
    if (this.map) return this.map;
    const box = this.area.clone();
    if (box.isEmpty()) box.expandByPoint(new T.Vector2());
    box.expandByScalar(1.68);
    const size = box.getSize(new T.Vector2());
    const scale = Math.min(6, 768 / Math.max(size.x, size.y));
    const w = Math.ceil(size.x * scale),
      h = Math.ceil(size.y * scale);
    const data = new Float32Array(w * h * 4);
    this.grid.set(box.min.x, box.min.y, scale);
    for (const [x, z, r, kind] of this.posts) {
      const ox = (x - box.min.x) * scale,
        oz = (z - box.min.y) * scale;
      const reach = Math.ceil(1.39 * scale);
      for (let j = Math.max(0, Math.floor(oz) - reach); j < Math.min(h, oz + reach); j++)
        for (let i = Math.max(0, Math.floor(ox) - reach); i < Math.min(w, ox + reach); i++) {
          const k = 4 * (j * w + i);
          const a = box.min.x + (i + 0.5) / scale,
            b = box.min.y + (j + 0.5) / scale;
          if (data[k + 2] && (data[k] - a) ** 2 + (data[k + 1] - b) ** 2 < (x - a) ** 2 + (z - b) ** 2) continue;
          data[k] = x;
          data[k + 1] = z;
          data[k + 2] = r;
          data[k + 3] = kind;
        }
    }
    // Nearest sampling does not require floating-point filtering.
    const map = new T.DataTexture(data, w, h, T.RGBAFormat, T.FloatType);
    map.needsUpdate = true;
    map.name = 'Bridge and pier supports';
    this.map = map;
    return map;
  }
  dispose() {
    this.map?.dispose();
  }
}

/** Join the dry wood to a soaked foot with a dark tide mark and
 * a broken fringe of moss. All heights are relative to the river. */
export function piling(
  a: Art,
  wood: Tint,
  x: number,
  z: number,
  water: number,
  top: number,
  r: number,
  round = false
) {
  const moss = between('#34431d', wood, 0.148);
  const wet = between('#101713', wood, 0.213);
  const edge = between('#647451', wood, 0.39);
  const line = [-0.28, -0.013, 0.027, 0.049, 0.086, 0.141, 0.213, top - water];
  const shades = [wet, wet, moss, edge, wet, between(wood, wet, 0.56), wood, wood];
  // The atlas grain follows the length of one continuous post. Both the
  // deck and the finial cover its upper edge.
  a.grid(
    line.length - 1,
    24,
    (u, v, i) => {
      const t = -v * tau,
        s = Math.sin(t),
        c = Math.cos(t);
      const shift = 0.009 * Math.sin(3 * t + x * 5.77) + 0.008 * Math.cos(7 * t + z * 8.11);
      const k = 1 + 0.049 * Math.sin(4 * t + 1.17 * x - 2 * z);
      const w = round ? r : r / Math.max(Math.abs(s), Math.abs(c), 0.541 * (Math.abs(s) + Math.abs(c)));
      const y = water + line[i] + (i <= 1 || i >= 6 ? 0 : shift);
      return [x + w * s, y, z + w * c, shades[i], gain.wood * k * (0.874 + 0.165 * u)];
    },
    false,
    swatch('wood', x * 119.3 + z * 197.73)
  );
}
