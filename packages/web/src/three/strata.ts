import * as T from 'three';
import { seeded } from './space';

// A stationary, tileable scalar field. All seeds are local to the renderer.
// Sampling the same field at the two sides of a seam also keeps the
// derivatives of the normal map continuous there.
const rand = seeded(623491);
const lattice = Float32Array.from({ length: 256 * 256 }, () => rand());
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (v: number) => v * v * (3 - 2 * v);
export const smoothBand = (a: number, b: number, v: number) => ease(Math.max(0, Math.min(1, (v - a) / (b - a))));
export function noise(x: number, y: number, period = 256, rows = period) {
  const u = Math.floor(x),
    v = Math.floor(y),
    mask = period - 1,
    p = u & mask,
    q = (u + 1) & mask,
    r = (v & (rows - 1)) * 256,
    s = ((v + 1) & (rows - 1)) * 256;
  const t = ease(x - u);
  return lerp(lerp(lattice[r + p], lattice[r + q], t), lerp(lattice[s + p], lattice[s + q], t), ease(y - v));
}
export function fractal(x: number, y: number) {
  return (
    noise(x, y) * 0.501 +
    noise(x * 2 + 31, y * 2 + 7) * 0.255 +
    noise(x * 4 + 3, y * 4 + 19) * 0.137 +
    noise(x * 8 + 27, y * 8 + 101) * 0.071 +
    noise(x * 16, y * 16 + 71) * 0.036
  );
}
function tile(x: number, y: number) {
  return (
    noise(x * 4, y * 4, 4) * 0.427 +
    noise(x * 8 + 2, y * 8 + 5, 8) * 0.247 +
    noise(x * 16 + 4, y * 16, 16) * 0.16 +
    noise(x * 32 + 15, y * 32 + 13, 32) * 0.091 +
    noise(x * 64, y * 64 + 19, 64) * 0.053 +
    noise(x * 128 + 22, y * 128, 128) * 0.022
  );
}
function stamp(data: Uint8Array, n: number, name: string) {
  const tex = new T.DataTexture(data, n, n);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.magFilter = T.LinearFilter;
  tex.name = name;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
export type SurfaceMaps = { normal: T.DataTexture; roughness: T.DataTexture };
export type Relief = 'shale' | 'timber' | 'soil' | 'weave' | 'skin' | 'water';
const stored = new Map<Relief, SurfaceMaps>();
const byte = (x: number) => Math.max(0, Math.min(255, Math.round(255 * x)));
/** Two linear maps per material. RGB in the first is a tangent-space
 * normal. The second packs broad irregularity, roughness, cavity AO and
 * height, including the same cracks that deflect the normal. */
export function maps(kind: Relief) {
  const known = stored.get(kind);
  if (known) return known;
  const n = 256;
  const normal = new Uint8Array(n * n * 4),
    roughness = new Uint8Array(n * n * 4);
  const h = new Float32Array(n * n);
  const rng = seeded(940124);
  for (let j = 0, k = 0; j < n; j++)
    for (let i = 0; i < n; i++, k++) {
      const u = i / n,
        v = j / n,
        ground = tile(u, v),
        mid = tile(3 * v + 0.37, 2 * u),
        fine = tile(9 * u + v, 9 * v - u + 0.913),
        speck = rng() - 0.5;
      let value = ground * 0.53 + mid * 0.4 + fine * 0.23 + 0.055 * speck,
        rough = 0.77 + (fine - 0.55) * 0.64;
      if (kind === 'timber') {
        const warp = (tile(u, v * 2) - 0.5) * 0.022 + 0.008 * Math.sin(Math.PI * 2 * (u + 2 * v));
        const wave = v + warp;
        const line = noise(u * 4 + 3, wave * 128, 4, 128);
        // Integer frequencies let adjoining pieces share a full edge.
        const seam = Math.pow(0.5 + 0.5 * Math.sin(Math.PI * 2 * (wave * 23 + noise(u * 4, wave * 16, 4, 16))), 7);
        value = 0.36 * line + 0.3 * ground + 0.21 * mid + 0.126 * fine - 0.158 * seam + 0.04 * speck;
        rough = 0.57 + 0.23 * line + 0.21 * seam + (fine - 0.5) * 0.32;
      } else if (kind === 'soil') {
        const cobble = smoothBand(0.52, 0.67, fine + 0.076 * (ground - 0.5));
        value = mid * 0.25 + ground * 0.44 + fine * 0.277 + 0.137 * cobble + 0.167 * speck;
        rough = 0.55 + 0.28 * ground + 0.21 * cobble + 0.169 * speck;
      } else if (kind === 'weave') {
        const row = 0.5 + 0.5 * Math.sin(2 * Math.PI * (u * 51 + 0.7 * mid));
        const col = 0.5 + 0.5 * Math.sin(2 * Math.PI * (v * 47 + 0.5 * mid));
        value = 0.326 * mid + 0.152 * row + 0.14 * col + 0.113 * row * col + 0.235 * ground + 0.164 * speck;
        rough = 0.72 + 0.166 * row + 0.105 * col + 0.077 * speck;
      } else if (kind === 'skin') {
        // Broad changes in tone break up highlights independently of the
        // shallow, much finer relief of pores and individual fibres.
        value = 0.32 * mid + 0.397 * fine + 0.265 * ground + 0.24 * speck;
        rough = 0.5 + 0.21 * ground + 0.133 * mid + 0.13 * speck;
      } else if (kind === 'water') {
        value =
          0.43 * tile(2 * u, 4 * v) +
          0.28 * tile(u - 3 * v, 4 * v + u) +
          0.17 * tile(3 * u + 2 * v, 9 * v) +
          0.12 * mid;
        rough = 0.163 + fine * 0.135;
      } else {
        const vein = 1 - smoothBand(0.003, 0.025, Math.abs(0.443 - (mid * 0.77 + ground * 0.23)));
        value -= 0.109 * vein;
        rough += vein * 0.11;
      }
      h[k] = value;
      roughness[4 * k] = byte(0.52 + 1.48 * (ground - 0.5) + 0.79 * (mid - 0.5));
      roughness[4 * k + 1] = byte(rough);
      roughness[4 * k + 2] = byte(1 - 0.6 * Math.max(0, 0.57 - value));
      roughness[4 * k + 3] = byte(value);
    }
  const gain = kind === 'water' ? 2.94 : kind === 'soil' ? 2.01 : kind === 'weave' ? 1.58 : 2.641;
  for (let j = 0, k = 0; j < n; j++)
    for (let i = 0; i < n; i++, k++) {
      const x = gain * (h[j * n + ((i - 1) & 255)] - h[j * n + ((i + 1) & 255)]);
      const y = gain * (h[((j - 1) & 255) * n + i] - h[((j + 1) & 255) * n + i]);
      const fac = 0.5 / Math.hypot(x, y, 1);
      normal[4 * k] = byte(0.5 + fac * x);
      normal[4 * k + 1] = byte(0.5 + fac * y);
      normal[4 * k + 2] = byte(0.5 + fac);
      normal[4 * k + 3] = 255;
    }
  const pair = { normal: stamp(normal, n, kind + ' normal'), roughness: stamp(roughness, n, kind + ' roughness') };
  stored.set(kind, pair);
  return pair;
}

let paving: T.DataTexture | undefined;
/** Cut granite setts, with individual bedding depths. The chip field and
 * the joints wrap in both directions. Pack signed slope in RG and the
 * remaining face and mineral tint in BA. The earth still shows where
 * stones have sunk below the lane. */
export function setts() {
  if (paving) return paving;
  const n = 512,
    data = new Uint8Array(n * n * 4),
    relief = new Float32Array(n * n);
  for (let z = 0, i = 0; z < n; z++)
    for (let x = 0; x < n; x++, i++) {
      const a = x / n,
        b = z / n;
      const p = 16 * a + 0.088 * noise(32 * a, 32 * b, 32) + 0.042 * noise(128 * a, 128 * b, 128);
      const q = 16 * b + 0.141 * noise(16 * b, 16 * a, 16) + 0.058 * noise(64 * b, 64 * a, 64);
      let best = 20,
        next = 20,
        mineral = 0,
        bed = 0;
      for (let v = Math.floor(q) - 1; v <= Math.floor(q) + 1; v++) {
        for (let u = Math.floor(p) - 1; u <= Math.floor(p) + 1; u++) {
          const k = (u & 15) + 16 * (v & 15);
          const dx = p - u - 0.5 - 0.284 * ((v & 1) - 0.5) - 0.483 * (lattice[k] - 0.5);
          const dy = q - v - 0.5 - 0.422 * (lattice[k + 256] - 0.5);
          const distance = dx * dx + dy * dy - 0.216 * Math.abs(dx * dy);
          if (distance < best) {
            next = best;
            best = distance;
            mineral = lattice[k + 512];
            bed = lattice[k + 1024];
          } else next = Math.min(next, distance);
        }
      }
      const grit = noise(256 * a, 256 * b, 256) - 0.5;
      const bevel = smoothBand(0.037, 0.263, next - best + grit * 0.052);
      const face = smoothBand(0.032, 0.131, next - best + 0.054 * grit);
      relief[i] = (0.145 * face + 0.339 * bevel + 0.095 * (1 - best) + grit * 0.135) * (0.728 + 0.325 * bed);
      data[i * 4 + 2] = byte(face * (0.55 + 0.39 * bevel + 0.06 * grit));
      data[i * 4 + 3] = byte(0.3 * bed + 0.682 * mineral);
    }
  for (let i = 0, z = 0; z < n; z++)
    for (let x = 0; x < n; x++, i++) {
      const dx = relief[z * n + ((x - 1) & 511)] - relief[z * n + ((x + 1) & 511)];
      const dy = relief[((z - 1) & 511) * n + x] - relief[((z + 1) & 511) * n + x];
      data[4 * i] = byte(0.5 + dx * 0.93);
      data[4 * i + 1] = byte(0.5 + dy * 0.93);
    }
  return (paving = stamp(data, n, 'Lane setts · slope, face and mineral'));
}
