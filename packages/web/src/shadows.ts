import Phaser from 'phaser';
import { FALL, RISE } from './art/angle';
import { facesOf, lay, on, shadeOf, within, type Point, type Solid, type Sun } from './sun';

type Image = Phaser.GameObjects.Image;
const INK = 0x1a1040, WARM = 0xffa860;
/** How far a lamp throws shade, in pixels. */
const REACH = 190;
/** So much more than can be seen is painted, for a view on the move. */
const PAD = 24;
/** A picture laid on the ground: turned and stretched from outside, turned again within. */
type Laid = { box: Phaser.GameObjects.Container; pic: Image };
export type Caster = { from: Image; foot: number; laid: Laid };
export type Block = { solid: Solid; x: number; y: number; image: Image; face: Phaser.GameObjects.Graphics; shapes: Point[][] };
export type Lamp = { x: number; y: number; strength: number; /** A fire out of doors, that nobody puts out at bedtime. */ burns?: true };
type Body = { image: Image; x: number; y: number };

/** All the shade on the ground, painted together so that where two shades cross it is no darker, and softened at its edges. */
export class Shadows {
  private readonly sheet: Phaser.GameObjects.RenderTexture;
  private readonly glare: Phaser.GameObjects.RenderTexture;
  private readonly ground: Phaser.GameObjects.Graphics;
  private readonly casters = new Set<Caster>();
  private readonly blocks = new Set<Block>();
  private readonly bodies: Laid[] = [];
  private readonly thrown: Laid[] = [];
  private sun: Sun = { x: 0.5, y: 0.3, strength: 0, moon: false };
  private stale = true;
  private frame = 0;
  private seen = { zoom: 0, x: 0, y: 0, right: 0, bottom: 0 };
  constructor(private readonly scene: Phaser.Scene, depth: number) {
    const sheet = (d: number): Phaser.GameObjects.RenderTexture => { const t = scene.add.renderTexture(0, 0, 8, 8).setOrigin(0).setDepth(d); t.texture.setFilter(Phaser.Textures.FilterMode.LINEAR); return t; };
    this.sheet = sheet(depth); this.glare = sheet(depth + 0.01); this.ground = new Phaser.GameObjects.Graphics(scene);
  }
  /** Shade from the sky is as dark as this under the weather of the moment. */
  set(sun: Sun, cloud: number): void {
    const next = { ...sun, strength: sun.strength * cloud };
    if (Math.abs(next.x - this.sun.x) + Math.abs(next.y - this.sun.y) > 0.004 || next.moon !== this.sun.moon || Math.abs(next.strength - this.sun.strength) > 0.01) this.stale = true; else return;
    this.sun = next;
  }
  private made(): Laid {
    const pic = new Phaser.GameObjects.Image(this.scene, 0, 0, 'dot').setTint(INK).setTintMode(Phaser.TintModes.FILL), box = new Phaser.GameObjects.Container(this.scene, 0, 0, [pic]); return { box, pic };
  }
  cast(from: Image, foot: number): Caster { const c = { from, foot, laid: this.made() }; this.casters.add(c); return c; }
  block(solid: Solid, x: number, y: number, image: Image): Block {
    const b: Block = { solid, x, y, image, face: this.scene.add.graphics().setDepth(image.depth + 0.0015), shapes: [] }; this.blocks.add(b); this.stale = true; return b;
  }
  drop(c: Caster | Block): void { if ('laid' in c) { c.laid.box.destroy(); this.casters.delete(c); } else { c.face.destroy(); this.blocks.delete(c); this.stale = true; } }
  /** Whether the shade of a building lies there. */
  shaded(x: number, y: number): number {
    if (this.sun.strength < 0.02) return 0;
    for (const b of this.blocks) if (Math.abs(x - b.x) < 420 && Math.abs(y - b.y) < 260 && b.shapes.some(s => within(s, x - b.x, y - b.y))) return this.sun.strength;
    return 0;
  }
  private put({ box, pic }: Laid, from: Image, x: number, y: number, m: ReturnType<typeof lay>, scale: number, alpha: number, foot = 0): void {
    if (pic.texture !== from.texture) pic.setTexture(from.texture.key);
    pic.setOrigin(from.originX, from.originY).setFlipX(from.flipX).setRotation(m.first).setAlpha(alpha);
    // The picture turns about its feet, wherever those are in it.
    const up = foot, c = Math.cos(m.first), s = Math.sin(m.first); pic.setPosition(-up * s, up * c); box.setPosition(x, y).setRotation(m.turn).setScale(m.w * scale, m.h * scale);
  }
  private trace(): void {
    const g = this.ground.clear(), faces = facesOf(this.sun), k = this.sun.strength * 2;
    for (const b of this.blocks) {
      b.shapes = shadeOf(b.solid, this.sun, RISE, FALL); g.fillStyle(INK, 1);
      // The sun is no point, so the edge is soft. The shapes are drawn once more on top, since only the edge is to be faint.
      const shapes = b.shapes.map(s => s.map(([x, y]) => new Phaser.Math.Vector2(b.x + x, b.y + y)));
      for (const [wide, dark] of [[9, 0.16], [6, 0.22], [3, 0.34]] as const) { g.lineStyle(wide, INK, dark); for (const s of shapes) g.strokePoints(s, true, true); }
      for (const s of shapes) g.fillPoints(s, true);
      const f = b.face.clear(), { W, D, tall, ridge, floor, hem = tall } = b.solid, at = (x: number, y: number, z: number): Phaser.Math.Vector2 => { const [X, Y] = on(b.solid, x, y, z, RISE, FALL); return new Phaser.Math.Vector2(b.x + X, b.y + Y); };
      if (floor !== undefined) continue;
      const lit = (n: number, shape: Phaser.Math.Vector2[]): void => { if (Math.abs(n) < 0.03) return; f.fillStyle(n < 0 ? INK : this.sun.moon ? 0xa8c4ff : WARM, Math.min(0.34, Math.abs(n) * k * (n < 0 ? 0.42 : 0.2))).fillPoints(shape, true); };
      lit(faces.end, [at(0, 0, 0), at(0, D, 0), at(0, D, tall), at(0, D / 2, tall + ridge), at(0, 0, tall)]); lit(faces.front, [at(0, D, 0), at(W, D, 0), at(W, D, hem), at(0, D, hem)]);
      const c = b.solid.crown; if (c) { const roof = (y: number): number => tall + ridge - (Math.abs(y - D / 2) * ridge) / (D / 2), n = c.y + c.d; lit(faces.end, [at(c.x, c.y, roof(c.y)), at(c.x, D / 2, tall + ridge), at(c.x, n, roof(n)), at(c.x, n, c.top), at(c.x, c.y, c.top)]); lit(faces.front, [at(c.x, n, roof(n)), at(c.x + c.w, n, roof(n)), at(c.x + c.w, n, c.top), at(c.x, n, c.top)]); }
      // Under the eaves it is always dim, the more so with the sun high up.
      for (let i = 0; i < 5; i++) f.fillStyle(INK, 0.05).fillPoints([at(0, D, hem), at(W, D, hem), at(W, D, hem - 4 - i * 3), at(0, D, hem - 4 - i * 3)], true);
      // Where a wall meets the ground.
      for (let i = 0; i < 4; i++) { f.fillStyle(INK, 0.045).fillPoints([at(0, D, 0), at(W, D, 0), at(W, D, 3 + i * 3), at(0, D, 3 + i * 3)], true).fillPoints([at(0, 0, 0), at(0, D, 0), at(0, D, 3 + i * 3), at(0, 0, 3 + i * 3)], true); }
    }
    this.stale = false;
  }
  /** Paints what can be seen. `lamps` burn at that strength, and whoever stands by one throws shade away from it. */
  draw(cam: Phaser.Cameras.Scene2D.Camera, bodies: Body[], lamps: Lamp[], burning: number): void {
    // The view as it will be drawn now. `worldView` is that of the frame before: while it moves, a strip at the edge would have no shade.
    const wide = cam.width / cam.zoom, high = cam.height / cam.zoom, left = (cam.useBounds ? cam.clampX(cam.scrollX) : cam.scrollX) + (cam.width - wide) / 2, top = (cam.useBounds ? cam.clampY(cam.scrollY) : cam.scrollY) + (cam.height - high) / 2;
    const v = { x: left, y: top, width: wide, height: high, right: left + wide, bottom: top + high }, seen = this.seen;
    // Shade moves slowly: it is painted afresh every other frame, or every fourth with the whole town in view, unless the view has left what is painted.
    if (!this.stale && ++this.frame % (cam.zoom >= 1 ? 2 : 4) !== 0 && seen.zoom === cam.zoom && v.x >= seen.x && v.y >= seen.y && v.right <= seen.right && v.bottom <= seen.bottom) return;
    if (this.stale) this.trace();
    const fine = cam.zoom >= 1 ? 0.5 : 1, unit = cam.zoom * fine, x0 = v.x - PAD, y0 = v.y - PAD, even = (n: number): number => Math.ceil(n / 2) * 2, w = even((v.width + PAD * 2) * unit), h = even((v.height + PAD * 2) * unit);
    // Only `resize` makes the picture itself larger: `setSize` leaves it as it was.
    const ready = (t: Phaser.GameObjects.RenderTexture): void => { if (t.width !== w || t.height !== h) t.resize(w, h).texture.setFilter(Phaser.Textures.FilterMode.LINEAR); t.setPosition(x0, y0).setScale(1 / unit); t.camera.setOrigin(0).setZoom(unit).setScroll(x0, y0); t.clear(); };
    const list: Phaser.GameObjects.GameObject[] = [], sky = lay(1, 0, -this.sun.x, -this.sun.y), far = 260, near = (x: number, y: number, r = far): boolean => x > v.x - r && x < v.right + r && y > v.y - r && y < v.bottom + r;
    this.seen = { zoom: cam.zoom, x: x0, y: y0, right: v.right + PAD, bottom: v.bottom + PAD };
    ready(this.sheet);
    if (this.sun.strength > 0.01) {
      list.push(this.ground);
      for (const c of this.casters) { const i = c.from; if (!i.visible || !near(i.x, i.y)) continue; this.put(c.laid, i, i.x, i.y - c.foot, sky, i.scaleY, 1, c.foot); list.push(c.laid.box); }
      let n = 0; for (const b of bodies) { if (!near(b.x, b.y, 80)) continue; const l = (this.bodies[n++] ??= this.made()); this.put(l, b.image, b.x, b.y, sky, b.image.scaleY, 1); list.push(l.box); }
      this.sheet.draw(list);
    }
    this.sheet.render(); this.sheet.setAlpha(this.sun.strength).setVisible(this.sun.strength > 0.01);
    ready(this.glare); let used = 0; const shades: Phaser.GameObjects.GameObject[] = [];
    if (burning > 0.05) for (const b of bodies) {
      if (!near(b.x, b.y, 80)) continue;
      const by = lamps.map(l => ({ l, d: Math.hypot(b.x - l.x, (b.y - l.y) * 1.4) })).filter(x => x.d < REACH && x.d > 6).sort((p, q) => p.d - q.d).slice(0, 2);
      for (const { l, d } of by) {
        const ux = (b.x - l.x) / d, uy = ((b.y - l.y) * 1.4) / d, long = 0.5 + (d / REACH) * 1.3, t = (this.thrown[used++] ??= this.made());
        this.put(t, b.image, b.x, b.y, lay(-uy * 0.8 || 0.2, ux * 0.5, -ux * long, -uy * long * 0.7), b.image.scaleY, (1 - d / REACH) ** 1.3 * l.strength * burning * 0.75); shades.push(t.box);
      }
    }
    this.glare.setVisible(shades.length > 0); if (shades.length > 0) this.glare.draw(shades);
    this.glare.render();
  }
  /** Pictures that are on no list of the scene go with it. */
  destroy(): void { for (const c of this.casters) c.laid.box.destroy(); for (const l of [...this.bodies, ...this.thrown]) l.box.destroy(); this.ground.destroy(); }
}
