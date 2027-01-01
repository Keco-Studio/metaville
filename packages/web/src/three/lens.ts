import * as T from 'three';
import type { Direction, Pos } from '@metaville/shared';
import type { PhotoMode } from './photo';
import { nextZoom } from '../frame';
import { at, clamp, frameDistance, mix, TILE, turn, type Lot, type Point, type Position } from './space';

export const DISTANCE = 280,
  HOME_ANGLE = -0.205;
const PITCH = 0.717,
  PIXELS = 42 / TILE;
const dir: Direction[] = ['down', 'right', 'up', 'left'];

/** Orthographic camera. Fit against the projected corners of the actual lots,
 * including changed sizes and floors. Dragging and picking use the inverse
 * transform, so a turn of the compass doesn't change which tile gets clicked. */
export class Lens {
  camera = new T.OrthographicCamera(-18, 18, 12, -12, 0.1, DISTANCE * 2);
  width = 1;
  height = 1;
  yaw = HOME_ANGLE;
  private bearing = HOME_ANGLE;
  pitch = PITCH;
  private incline = PITCH;
  private target = new T.Vector3();
  private eye = new T.Vector3();
  private size = 1;
  private level: number | null = null;
  private lots: Lot[] = [];
  private town = at(0, 0);
  private world = at(1, 1);
  private least = 0.25;
  private snapped = false;
  private fixed = false;
  private guided = false;
  photo?: PhotoMode;
  photoFrame() {
    const [w, h] = [this.world.x, this.world.z];
    return {
      center: this.eye.clone(),
      pitch: this.pitch,
      yaw: this.yaw,
      span: this.span,
      maxSpan: Math.max(this.span, Math.min(85, this.height / (this.least * PIXELS))),
      bounds: [0.5, w - 0.5, 0.5, h - 0.5] as [number, number, number, number],
    };
  }
  private lastDpr = 0;
  whole = false;
  dragged = false;
  controlled = false;
  zoomed: (size: number, nearer: boolean, farther: boolean) => void = () => {};
  constructor(
    readonly canvas: HTMLCanvasElement,
    private resize: (w: number, h: number, dpr: number) => void
  ) {}
  get scale() {
    return this.size * PIXELS;
  }
  get span() {
    return this.height / this.scale;
  }
  get center() {
    return this.eye;
  }
  private profile = 0;
  set profileHeight(height: number) {
    this.profile = height;
    this.report();
  }
  private get bottomCard() {
    return this.controlled && this.profile && this.width <= 760 && this.height >= 526;
  }
  get near() {
    return Math.max(this.bottomCard ? 1.6 : 1, Math.round(Math.max(this.width, this.height * 0.8) / 599));
  }
  get max() {
    return Math.max(4, this.near);
  }
  get zoom() {
    return this.whole ? this.least : (this.level ?? this.near);
  }
  get minimum() {
    return this.controlled ? 1 : this.least;
  }
  get adrift() {
    return this.dragged || this.whole || this.zoom < 1;
  }
  get high() {
    return this.size < 0.77;
  }
  reset(width: number, height: number) {
    this.world = at(width * TILE, height * TILE);
    this.target.set(this.world.x / 2, 1.5, this.world.z / 2);
    this.eye.copy(this.target);
    this.snapped = false;
    this.guided = false;
  }
  buildings(lots: Lot[]) {
    this.lots = lots;
    this.measure();
    if (!this.snapped && !this.whole) this.target.set(this.town.x, 1.5, this.town.z);
    this.report();
  }
  fit(w = this.width, h = this.height) {
    if (!w || !h) return;
    this.width = w;
    this.height = h;
    this.measure();
    this.report();
    this.resolution(true);
  }
  // Close views carry animated people and rooms. Preserve two device
  // pixels per CSS pixel on small screens with a bounded desktop buffer.
  private resolution(force = false) {
    const ratio = this.whole
      ? Math.min(devicePixelRatio, 3, Math.sqrt(4e6 / (this.width * this.height)))
      : Math.min(devicePixelRatio, 2, Math.sqrt(2.7e6 / (this.width * this.height)));
    if (force || ratio !== this.lastDpr) {
      this.lastDpr = ratio;
      this.resize(this.width, this.height, ratio);
    }
  }
  private measure() {
    if (!this.lots.length) {
      this.town = at(this.world.x / 2, this.world.z / 2);
      return;
    }
    const a = this.bearing,
      c = Math.cos(a),
      s = Math.sin(a),
      angle = this.incline;
    let l = Infinity,
      r = -Infinity,
      u = Infinity,
      d = -Infinity;
    for (const b of this.lots) {
      const x = b.x * c - b.z * s,
        z = b.z * c + b.x * s;
      const w = (Math.abs(b.w * c) + Math.abs(b.d * s)) * 0.5 + 1.15,
        h = (Math.abs(b.w * s) + Math.abs(b.d * c)) * 0.5 + 1;
      l = Math.min(l, x - w);
      r = Math.max(r, x + w);
      u = Math.min(u, z - h - 6.9 / Math.tan(angle));
      d = Math.max(d, z + h);
    }
    const top = Math.min(this.height * 0.17, this.width < 640 ? 68 : 110);
    const base = Math.min(this.height * 0.13, this.width < 640 ? 55 : 83);
    const pixels = Math.min((this.width - 18) / (r - l), (this.height - top - base) / ((d - u) * Math.sin(angle)));
    this.least = clamp(pixels / PIXELS, 0.025, 0.83);
    const x = (l + r) * 0.5,
      z = (u + d) * 0.5 - ((top - base) * 0.5) / (this.least * PIXELS * Math.sin(angle));
    this.town = at(x * c + z * s, z * c - x * s);
    if (this.whole) this.target.set(this.town.x, 0, this.town.z);
  }
  private report() {
    const z = this.zoom;
    document.body.toggleAttribute('data-whole', this.whole);
    document.body.dataset.zoom = String(Math.round(z * 100) / 100);
    this.zoomed(z, z < this.max - 0.009, z > this.minimum + 0.009);
  }
  setClose(close: boolean) {
    if (!close) {
      this.bearing = 0;
      this.incline = PITCH;
    } else if (this.whole) this.bearing = HOME_ANGLE;
    this.whole = !close;
    this.level = null;
    this.dragged = false;
    this.guided = false;
    this.fixed = false;
    this.measure();
    this.resolution();
    this.report();
  }
  lock() {
    this.dragged = false;
    this.guided = false;
    this.fixed = false;
  }
  /** Follow the animated feet, including upstairs, instead of the server's last exterior tile. */
  track(p?: Position) {
    if (!p || this.whole || this.dragged) return;
    const above = 30 / (PIXELS * Math.cos(this.pitch));
    this.target.set(p.x, p.y + Math.min(above, (this.height / (this.zoom * PIXELS)) * 0.25), p.z);
    // Centre the villager in the available space when a phone profile
    // is open. Moving the aim keeps ground picks and labels in sync.
    if (this.bottomCard) {
      const lift = Math.max(0, (this.profile - 42) / 2) / (Math.sin(this.pitch) * PIXELS * this.zoom);
      this.target.x += Math.sin(this.yaw) * lift;
      this.target.z += Math.cos(this.yaw) * lift;
    } else if (this.controlled && this.profile > 70 && this.height <= 525) {
      const left = (this.width * 0.14) / (PIXELS * this.zoom);
      this.target.x -= Math.cos(this.yaw) * left;
      this.target.z += Math.sin(this.yaw) * left;
    }
    if (!this.guided && this.eye.distanceTo(this.target) > 20) this.snapped = false;
    this.guided = true;
  }
  visit(p: Point, y = 0, size?: number) {
    this.whole = false;
    this.dragged = true;
    this.fixed = true;
    this.level = size ?? Math.max(1, this.zoom);
    this.target.set(p.x, y, p.z);
    this.bound();
    this.resolution();
    this.report();
  }
  private bound() {
    this.target.x = clamp(this.target.x, 0.5, this.world.x - 0.5);
    this.target.z = clamp(this.target.z, 0.5, this.world.z - 0.5);
  }
  pan(dx: number, dy: number, free = false) {
    if (this.whole || (this.controlled && !free)) return;
    this.dragged = true;
    this.fixed = false;
    const delta = this.unproject(-dx, -dy);
    this.target.copy(this.eye);
    this.target.x += delta.x;
    this.target.z += delta.z;
    this.bound();
    this.eye.copy(this.target);
  }
  step(up: boolean, p?: Pos) {
    this.atZoom(nextZoom(this.zoom, up, this.minimum, this.max), p);
  }
  magnify(ratio: number, p?: Pos) {
    if (!Number.isFinite(ratio) || ratio <= 0) return;
    this.atZoom(clamp(this.zoom * ratio, this.minimum, this.max), p);
  }
  private atZoom(z: number, p?: Pos) {
    const was = this.zoom;
    if (was === z) return;
    if (z < was && z === this.least && !this.controlled) return this.setClose(false);
    if (this.whole || this.dragged) {
      this.dragged = true;
      const box = this.canvas.getBoundingClientRect();
      const dx = p ? p.x - box.left - box.width * 0.5 : 0,
        dy = p ? p.y - box.top - box.height * 0.5 : 0;
      const factor = (1 / was - 1 / z) / PIXELS;
      const off = this.unproject(dx, dy, 1);
      this.target.x += off.x * factor;
      this.target.z += off.z * factor;
      this.bound();
    }
    this.whole = false;
    this.level = z;
    this.resolution();
    this.report();
  }
  rotate(delta: number, tilt = 0) {
    this.bearing += delta;
    this.incline = clamp(this.incline + tilt, 0.48, 1.18);
    this.measure();
    if (this.whole) this.report();
  }
  north() {
    this.rotate((this.whole ? 0 : HOME_ANGLE) - this.bearing, PITCH - this.incline);
  }
  direction(d: Direction): Direction {
    return dir[(dir.indexOf(d) + (Math.round(this.yaw / (Math.PI / 2)) % 4) + 4) % 4];
  }
  private unproject(dx: number, dy: number, scale = this.scale) {
    const c = Math.cos(this.yaw),
      s = Math.sin(this.yaw),
      z = dy / Math.sin(this.pitch);
    return at((c * dx + s * z) / scale, (c * z - s * dx) / scale);
  }
  ground(x: number, y: number) {
    const b = this.canvas.getBoundingClientRect();
    const p = this.unproject(
      x - b.left - b.width / 2,
      y - b.top - b.height / 2 - this.eye.y * this.scale * Math.cos(this.pitch)
    );
    return at(this.eye.x + p.x, this.eye.z + p.z);
  }
  screen(p: Point, y: number) {
    const x = p.x - this.eye.x,
      z = p.z - this.eye.z,
      c = Math.cos(this.yaw),
      s = Math.sin(this.yaw);
    return {
      x: this.width * 0.5 + (x * c - z * s) * this.scale,
      y:
        this.height * 0.5 +
        ((z * c + x * s) * Math.sin(this.pitch) - (y - this.eye.y) * Math.cos(this.pitch)) * this.scale,
    };
  }
  sees(p: Point, margin = 3) {
    if (this.photo?.active && this.photo.perspective) {
      // A distant bank can lie well outside the parallel rays of the
      // gameplay view and still be in the photograph.
      const x = p.x - this.eye.x,
        z = p.z - this.eye.z,
        y = 1.5 - this.eye.y;
      const c = Math.cos(this.yaw),
        s = Math.sin(this.yaw),
        along = x * s + z * c;
      const high = Math.sin(this.pitch),
        flat = Math.cos(this.pitch);
      const focus = frameDistance(this.span);
      const depth = focus - along * flat - y * high;
      const extent = ((depth + margin) * 0.5 * this.span) / focus;
      return (
        depth >= -margin &&
        depth < focus + 96 + margin &&
        Math.abs(x * c - z * s) < (extent * this.width) / this.height + margin &&
        Math.abs(y * flat - along * high) < extent + margin
      );
    }
    const { x, y } = this.screen(p, 1.5);
    const m = margin * this.scale;
    return x > -m && x < this.width + m && y > -m && y < this.height + m;
  }
  update(dt: number, still: boolean) {
    const photo = this.photo;
    if (photo?.active) {
      photo.update(dt, still);
      this.yaw = photo.yaw;
      this.pitch = photo.angle;
      this.eye.copy(photo.center);
      this.size = this.height / (photo.span * PIXELS);
      this.projectView();
      return;
    }
    const instantly = still || !this.snapped || this.whole;
    const w = instantly ? 1 : 1 - Math.exp(-dt * 16);
    this.yaw += turn(this.yaw, this.bearing) * w;
    this.pitch = mix(Math.max(0.125, this.pitch), this.incline, w);
    this.size = mix(this.size, this.zoom, w);
    if (Math.abs(this.size - this.zoom) < 0.0005) this.size = this.zoom;
    const gap = this.eye.distanceTo(this.target);
    this.eye.lerp(
      this.target,
      instantly || gap < 0.002 || gap > 35 ? 1 : 1 - Math.exp(-(this.fixed || this.whole ? 11 : 19) * dt)
    );
    if (this.guided || this.dragged || this.whole) this.snapped = true;
    this.projectView();
  }
  private projectView() {
    const c = this.camera;
    c.near = this.photo?.near(DISTANCE, 0.1) ?? 0.1;
    c.top = this.span / 2;
    c.bottom = -c.top;
    c.right = this.width / (2 * this.scale);
    c.left = -c.right;
    c.updateProjectionMatrix();
    c.position
      .set(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch))
      .multiplyScalar(DISTANCE)
      .add(this.eye);
    c.lookAt(this.eye);
    c.updateMatrixWorld();
  }
}
