import { at, bank, bridge, dist, onBridge, onJetty, jetty, clamp, type Point } from './landmarks.ts';
const unit = 0.32,
  nx = 141,
  nz = 105,
  hX = (nx - 1) / 2,
  hZ = (nz - 1) / 2;
const centre = (i: number) => at(((i % nx) - hX) * unit, (Math.floor(i / nx) - hZ) * unit);
const cell = (p: Point) =>
  clamp(Math.round(p.x / unit) + hX, 0, nx - 1) + nx * clamp(Math.round(p.z / unit) + hZ, 0, nz - 1);
const moves = [1, -1, nx, -nx, 1 + nx, 1 - nx, nx - 1, -nx - 1];
export type Obstacle = { x: number; z: number; hw: number; hd: number; co: number; si: number; round: boolean };
export class Trails {
  obstacles: Obstacle[] = [];
  private valid = new Uint8Array(nx * nz);
  private cost = new Float32Array(nx * nz);
  private parent = new Int32Array(nx * nz);
  rect(x: number, z: number, w: number, d: number, yaw = 0, round = false) {
    this.obstacles.push({ x, z, hw: w * 0.5, hd: d * 0.5, co: Math.cos(yaw), si: Math.sin(yaw), round });
  }
  circle(x: number, z: number, r: number) {
    this.rect(x, z, r * 2, r * 2, 0, true);
  }
  clear(x: number, z: number, r = 0.29) {
    if (Math.abs(x) > 21.6 || Math.abs(z) > 16.2) return false;
    if (onBridge(x, z, 0.3) || onJetty(x, z, 0.22)) return true;
    if (bank(x, z) < r + 0.43) return false;
    if (Math.abs(x - bridge.x) < bridge.half - 0.16 && Math.abs(z - bridge.z) < 1.39) return false;
    if (Math.abs(x - jetty.x) < jetty.half - 0.25 && Math.abs(z - jetty.z) < 1.095) return false;
    for (const a of this.obstacles) {
      const u = x - a.x,
        v = z - a.z;
      if (a.round) {
        if (u * u + v * v < (a.hw + r) ** 2) return false;
      } else if (Math.abs(a.co * u - a.si * v) < a.hw + r && Math.abs(a.si * u + a.co * v) < a.hd + r) return false;
    }
    return true;
  }
  prepare() {
    for (let i = 0; i < this.valid.length; i++) {
      const p = centre(i);
      this.valid[i] = Number(this.clear(p.x, p.z, 0.33));
    }
  }
  direct(a: Point, b: Point) {
    const n = Math.ceil(dist(a, b) / 0.045);
    for (let i = 1; i <= n; i++)
      if (!this.clear(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n)) return false;
    return true;
  }
  // A* on the small island grid, then pull the trail taut without cutting corners.
  path(a: Point, b: Point): Point[] | null {
    if (!this.clear(b.x, b.z)) return null;
    if (this.direct(a, b)) return [b];
    const s = cell(a),
      e = cell(b),
      open = [s],
      cost = this.cost,
      par = this.parent,
      score = new Float32Array(nx * nz);
    const closed = new Uint8Array(nx * nz);
    cost.fill(Infinity);
    cost[s] = 0;
    par[s] = -1;
    while (open.length) {
      let low = 0;
      for (let j = 1; j < open.length; j++) if (score[open[j]] < score[open[low]]) low = j;
      let p = open[low];
      open[low] = open[open.length - 1];
      open.pop();
      closed[p] = 1;
      if ((p === e || dist(centre(p), b) < 0.61) && this.direct(centre(p), b)) {
        const raw = [b];
        while (p !== s) {
          raw.push(centre(p));
          p = par[p];
        }
        const out: Point[] = [];
        let anchor = a;
        for (let j = raw.length - 1; j >= 0; ) {
          let k = 0;
          while (k <= j && !this.direct(anchor, raw[k])) k++;
          if (k > j) return null;
          anchor = raw[k];
          out.push(anchor);
          j = k - 1;
        }
        return out;
      }
      for (let j = 0; j < 8; j++) {
        const next = p + moves[j];
        if (!this.valid[next] || closed[next]) continue;
        const g = cost[p] + (j < 4 ? 1 : Math.SQRT2);
        if (g >= cost[next] - 1e-5) continue;
        if (j >= 4 && (!this.valid[p + Math.sign(moves[j]) * nx] || !this.valid[next - Math.sign(moves[j]) * nx]))
          continue;
        if (p === s && !this.direct(a, centre(next))) continue;
        if (cost[next] === Infinity) open.push(next);
        const dx = Math.abs((next % nx) - (e % nx)),
          dz = Math.abs(Math.floor(next / nx) - Math.floor(e / nx));
        cost[next] = g;
        par[next] = p;
        score[next] = g + Math.max(dx, dz) + 0.4142 * Math.min(dx, dz);
      }
    }
    return null;
  }
}
