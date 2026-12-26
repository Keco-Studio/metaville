import { own, type CharacterView, type Creature, type Id, type Look, type Pile, type Pos, type ServerMessage } from '@metaville/shared';
import Phaser from 'phaser';
import { TH, TW, inFront, spot } from './art/angle';
import { CHUNK, Land } from './art/ground';
import { FOOT, turned, type Pose, type Tool } from './art/people';
import { hash, seedOf } from './art/pixels';
import { decorate } from './decor';
import { hoursOf, lightAt } from './light';
import { Pictures, extraOf, lights } from './textures';

type World = Extract<ServerMessage, { t: 'world' }>;
type Things = Extract<ServerMessage, { t: 'things' }>;
type Image = Phaser.GameObjects.Image;
/** Something that glides from tile to tile. */
type Mover = { sprite: Image; shade: Image; label?: Phaser.GameObjects.Text; at: Pos; from: Pos; to: Pos; start: number; ms: number; moved: number; seed: number; view?: CharacterView; species?: string };
/** The ground a building covers, and how near the viewer it counts as being. */
type Block = { x: number; y: number; w: number; h: number; depth: number };
/** Something that stands still. `draw` gives its picture for the wind of the moment. */
type Standing = { glow?: Image; key: string; image: Image; parts: Phaser.GameObjects.GameObject[]; draw?: (wind: number) => string; tall: boolean };
/** An animal of no importance to the world, there to make it feel lived in. */
type Pet = { sprite: Image; at: Pos; home: Pos; to: Pos; wait: number };

const TILES_ACROSS = 12;
const DRAG = 6;
/** How long someone standing about looks the same way. */
const TURN_MS = 9000;
/**
 * The evening sky lies over the ground only. Whatever stands on the ground is above it and takes the same color itself,
 * so that lit windows and lamps are hidden by whoever is in front of them.
 */
const DEPTH = { water: -4, land: -2, shadow: -1, sky: 1, standing: 1000, glow: 91_000, label: 100_000 };
const SHADOW = 0.34;
const WIND = [0, 1, 0, -1];
const TOOLS: Record<string, Tool> = { wood: 'axe', stone: 'pick', ore: 'pick', fish: 'rod', grain: 'sickle', planks: 'hammer', plank: 'hammer', tools: 'hammer', tool: 'hammer' };
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export class TownScene extends Phaser.Scene {
  private world: World | undefined;
  private pics!: Pictures;
  private land: Land | undefined;
  private landKey = '';
  private readonly chunks = new Map<string, Image>();
  private readonly movers = new Map<Id, Mover>();
  private readonly things = new Map<string, Standing>();
  private blocks: Block[] = [];
  private pets: Pet[] = [];
  private lamps: Image[] = [];
  private shades = new Set<Image>();
  private turning: Image[] = [];
  private smoke: { image: Image; x: number; y: number; at: number }[] = [];
  private motes: { image: Image; x: number; y: number; n: number }[] = [];
  private waters: Phaser.GameObjects.TileSprite[] = [];
  private sky: Phaser.GameObjects.Rectangle | undefined;
  private light = lightAt(12);
  private wind = 0;
  private followed: Id | null = null;
  private close = true;
  private dragged = false;

  constructor(private readonly ready: () => void, private readonly picked: (id: Id) => void) { super('town'); }

  create(): void {
    this.pics = new Pictures(this.textures);
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (this.close || !p.isDown || p.getDistance() < DRAG) return;
      const cam = this.cameras.main;
      this.dragged = true;
      cam.scrollX -= (p.x - p.prevPosition.x) / cam.zoom; cam.scrollY -= (p.y - p.prevPosition.y) / cam.zoom;
    });
    this.input.on('gameobjectup', (p: Phaser.Input.Pointer, o: Phaser.GameObjects.GameObject) => {
      const id = o.getData('id') as Id | undefined;
      if (id && p.getDistance() < DRAG) this.picked(id);
    });
    this.scale.on('resize', () => this.frameUp());
    this.ready();
  }

  /** Draws everything again from scratch, apart from land that has not changed. */
  setWorld(w: World): void {
    this.world = w;
    this.children.removeAll(true);
    this.movers.clear(); this.things.clear(); this.chunks.clear(); this.shades.clear();
    this.lamps = []; this.turning = []; this.smoke = []; this.motes = []; this.pets = [];
    const key = `${w.width} ${w.terrain.join()}`, W = w.width * TW, H = w.height * TH;
    if (key !== this.landKey) {
      for (let k = 0; k < 4096; k++) this.pics.drop(`land-${k % 64}-${Math.floor(k / 64)}`);
      this.land = new Land(w.terrain, w.width, w.height); this.landKey = key;
    }
    this.waters = [false, true].map(top => this.add.tileSprite(0, 0, W, H, this.pics.water(top)).setOrigin(0).setDepth(DEPTH.water + (top ? 1 : 0)));
    this.sky = this.add.rectangle(-W, -H, W * 3, H * 3, 0xffffff).setOrigin(0).setDepth(DEPTH.sky).setBlendMode(Phaser.BlendModes.MULTIPLY);
    this.cameras.main.setBounds(0, 0, W, H);
    this.placeBlocks(w);
    decorate(w).forEach((d, i) => this.stand(`decor-${i}`, d.x, d.y, wind => (d.kind === 'lamp' ? this.pics.lamp() : this.pics.decor(d.kind, d.v, wind)), { flat: d.flat ?? false, moves: ['flowers', 'sunflowers', 'reeds'].includes(d.kind), tall: d.kind === 'edge', shade: d.kind !== 'edge' }));
    this.setThings(w);
    this.addPets(w);
    for (let n = 0; n < 40; n++) this.motes.push({ image: this.add.image(0, 0, this.pics.dot()).setDepth(DEPTH.glow + 1), x: Math.random(), y: Math.random(), n });
    this.move(w.characters, w.creatures);
    this.setTime(w.tick);
    this.frameUp();
  }

  setTime(tick: number): void {
    const before = this.light.sky;
    this.light = lightAt(hoursOf(tick));
    this.sky?.setFillStyle(this.light.sky);
    if (this.light.sky !== before) for (const i of [...[...this.things.values()].map(o => o.image), ...this.turning, ...this.pets.map(p => p.sprite)]) this.shine(i);
    for (const l of this.lamps) l.setAlpha(this.light.lamps * (l.getData('strength') as number)).setVisible(this.light.lamps > 0.01);
    for (const s of this.shades) s.setAlpha(SHADOW * this.light.shadows);
  }

  setThings(t: Pick<Things, 'nodes' | 'buildings' | 'piles'>): void {
    const w = this.world;
    if (!w) return;
    const seen = new Set<string>();
    this.placeBlocks(t);
    for (const n of t.nodes) {
      const part = n.amount <= 0 ? 0 : n.amount < 4 ? 1 : 2, seed = seedOf(n.id), id = `node-${n.id}`;
      if (n.kind === 'field') {
        // A field spreads over its neighbours, a tile at a time so that people can stand among the wheat.
        for (let j = 0; j < 2; j++) for (let i = -2; i < 3; i++) { const at = `${id}-${i}-${j}`, v = seed + i * 3 + j; seen.add(at); this.stand(at, n.pos.x + i + 0.5, n.pos.y + j + 0.5, wind => this.pics.node('field', part, Math.abs(v), wind), { foot: 18, moves: part > 0, note: String(part), shade: false }); }
        continue;
      }
      seen.add(id);
      // Trees and rocks stand a little off the middle of their tile, so that they never look planted in rows.
      const loose = n.kind !== 'fishing_spot', dx = loose ? (hash(n.pos.x, n.pos.y, 5) - 0.5) * 0.6 : 0, dy = loose ? (hash(n.pos.x, n.pos.y, 6) - 0.5) * 0.6 : 0;
      this.stand(id, n.pos.x + 0.5 + dx, n.pos.y + 0.5 + dy, wind => this.pics.node(n.kind, part, seed, wind, own(w.looks.nodes, n.kind)),
        { flat: n.kind === 'fishing_spot', moves: ['tree', 'herb_patch', 'fishing_spot'].includes(n.kind) && !(n.kind === 'tree' && part === 0), tall: n.kind === 'tree', note: String(part), foot: n.kind === 'rock' || n.kind === 'ore_vein' ? 7 : 3 });
    }
    for (const b of t.buildings) {
      const d = own(w.sizes, b.kind) ?? { w: 1, h: 1, look: undefined }, id = `building-${b.id}`, broken = b.condition <= 0, block = this.blocks.find(k => k.x === b.pos.x && k.y === b.pos.y)!;
      seen.add(id);
      const draw = (): string => this.pics.building(b.kind, d.w, d.h, b.pos.x * 7 + b.pos.y * 3, d.look), { base, smoke, sails, door } = (draw(), extraOf(draw()));
      const o = this.stand(id, b.pos.x + d.w / 2, b.pos.y + d.h / 2, draw, { tall: true, note: String(broken), base, depth: block.depth });
      if (!o) continue;
      if (broken) { this.shine(o.image, 0x8f86a0); continue; }
      const x = o.image.x - o.image.width / 2, y = o.image.y - o.image.height;
      if (sails) { const s = this.add.image(x + sails[0], y + sails[1], this.pics.sails(0)).setDepth(o.image.depth + 0.02); this.shine(s); this.turning.push(s); o.parts.push(s); }
      if (smoke) for (let i = 0; i < 5; i++) { const s = this.add.image(0, 0, this.pics.puff()).setDepth(o.image.depth + 0.03); this.smoke.push({ image: s, x: x + smoke[0], y: y + smoke[1], at: i / 5 + hash(b.pos.x, i, 3) * 0.1 }); o.parts.push(s); }
      if (!door) continue;
      const street = this.toStreet(Math.floor((x + door[0]) / TW), b.pos.y + d.h), long = Math.round((b.pos.y + d.h + street) * TH - y - door[1]);
      if (street && long > 8) { const p = this.add.image(x + door[0], y + door[1], this.pics.slabs(long)).setOrigin(0.5, 0).setDepth(DEPTH.shadow - 0.5); o.parts.push(p); }
    }
    t.piles.forEach((p: Pile, i) => { const id = `pile-${i}-${p.pos.x}-${p.pos.y}`; seen.add(id); this.stand(id, p.pos.x + 0.5, p.pos.y + 0.5, () => this.pics.pile(), {}); });
    for (const [id, o] of this.things) if (!id.startsWith('decor') && !seen.has(id)) { this.clear(o); this.things.delete(id); }
    this.setLight();
  }
  /** Gives something standing the color of the light, over any tint of its own. */
  private shine(i: Image, own = (i.getData('own') as number | undefined) ?? 0xffffff): void {
    const { sky } = this.light, part = (n: number): number => Math.round((((own >> n) & 255) * ((sky >> n) & 255)) / 255) << n;
    i.setData('own', own).setTint(part(16) | part(8) | part(0));
  }
  private placeBlocks(t: Pick<Things, 'buildings'>): void {
    this.blocks = t.buildings.map(b => { const d = this.world!.sizes[b.kind] ?? { w: 1, h: 1 }; return { ...b.pos, w: d.w, h: d.h, depth: DEPTH.standing + (b.pos.y + d.h / 2) * TH }; });
  }
  /** What is nearer the viewer is drawn later. Beside a building that depends on which side of it you are, not only on how far down. */
  private depthAt(x: number, y: number): number {
    let d = DEPTH.standing + y * TH;
    for (const b of this.blocks) {
      if (x < b.x - 2 || y < b.y - 7 || x > b.x + b.w + 2 || y > b.y + b.h + 3) continue;
      const front = inFront(b, x, y);
      if (front && d <= b.depth) d = b.depth + 0.05; else if (!front && d >= b.depth) d = b.depth - 0.05;
    }
    return d;
  }

  /** Tiles of open grass between a door and the street below it, or 0 if there is no street close by. */
  private toStreet(x: number, y: number): number {
    const w = this.world!;
    for (let n = 0; n < 7; n++) { const t = w.terrain[(y + n) * w.width + x]; if (t === 'path') return n; if (t !== 'grass') return 0; }
    return 0;
  }
  private setLight(): void { if (this.world) for (const l of this.lamps) l.setAlpha(this.light.lamps * (l.getData('strength') as number)).setVisible(this.light.lamps > 0.01); }

  /**
   * Puts up a picture with its shadow and lights. Does nothing, and returns undefined, if it is there already.
   * `foot` is how far above its lower edge a picture meets the ground, or `base` gives the exact point.
   */
  private stand(id: string, x: number, y: number, draw: (wind: number) => string, o: { flat?: boolean; moves?: boolean; tall?: boolean; note?: string; shade?: boolean; foot?: number; base?: [number, number]; depth?: number }): Standing | undefined {
    const name = draw(0), key = `${name} ${x} ${y} ${o.note ?? ''}`, old = this.things.get(id);
    if (old?.key === key) return undefined;
    if (old) this.clear(old);
    const [sx, sy] = spot(x, y).map(Math.round), depth = o.depth ?? this.depthAt(x, y), foot = o.foot ?? 3, image = this.add.image(sx, sy, name).setOrigin(0.5, 1).setDepth(o.flat ? 0 : depth), parts: Phaser.GameObjects.GameObject[] = [];
    if (o.base) image.setPosition(sx - o.base[0] + image.width / 2, sy - o.base[1] + image.height); else image.y += o.flat ? image.height / 2 : foot;
    const left = image.x - image.width / 2, top = image.y - image.height;
    if (!o.flat && o.shade !== false) {
      const s = this.add.image(left, o.base ? top : image.y - foot - 1, o.base ? `shadow-${name}` : this.pics.shadow(name, foot)).setOrigin(0).setDepth(DEPTH.shadow).setAlpha(SHADOW * this.light.shadows);
      this.shades.add(s); parts.push(s);
    }
    this.shine(image);
    const halos = lights.get(name);
    let glow: Image | undefined;
    if (halos) {
      const lamp = id.startsWith('decor'), shine = this.add.image(left, top, `glow-${name}`).setOrigin(0).setDepth(depth + 0.01), on = (l: Image, strength: number): void => { l.setData('strength', strength).setAlpha(this.light.lamps * strength); this.lamps.push(l); parts.push(l); };
      on(shine, 0.95); glow = shine;
      for (const [hx, hy, small] of halos) on(this.add.image(left + hx, top + hy + (lamp ? 14 : 4), this.pics.glow()).setDepth(DEPTH.glow).setBlendMode(Phaser.BlendModes.ADD).setScale(lamp ? 1.7 : small ? 0.8 : 0.7), lamp ? 0.8 : 0.42);
    }
    const made: Standing = { key, image, parts, tall: !!o.tall, ...(glow ? { glow } : {}), ...(o.moves ? { draw } : {}) };
    this.things.set(id, made);
    return made;
  }
  private clear(o: Standing): void {
    const gone = new Set<unknown>(o.parts);
    this.lamps = this.lamps.filter(l => !gone.has(l)); this.turning = this.turning.filter(l => !gone.has(l)); this.smoke = this.smoke.filter(l => !gone.has(l.image));
    for (const p of o.parts) { this.shades.delete(p as Image); p.destroy(); }
    o.image.destroy();
  }

  private addPets(w: World): void {
    w.buildings.filter(b => b.kind === 'house').slice(0, 7).forEach((b, i) => {
      const d = w.sizes.house ?? { w: 4, h: 3 }, home = { x: b.pos.x + d.w / 2, y: b.pos.y + d.h + 1 };
      for (let n = 0; n < (i % 3 === 0 ? 3 : i % 3 === 1 ? 1 : 0); n++) this.pets.push({ sprite: this.add.image(0, 0, this.pics.chicken(0)).setOrigin(0.5, 1), at: { x: home.x + n * 0.6 - 0.6, y: home.y }, home, to: home, wait: n * 900 });
      if (i % 3 === 2) { const at = { x: home.x + 1.6, y: home.y - 0.5 }, [x, y] = spot(at.x, at.y); this.pets.push({ sprite: this.add.image(x, y, this.pics.cat(0)).setOrigin(0.5, 1).setDepth(this.depthAt(at.x, at.y)), at, home, to: home, wait: Infinity }); }
    });
    for (const p of this.pets) this.shine(p.sprite);
  }

  move(characters: CharacterView[], creatures: Creature[]): void {
    for (const c of characters) this.place(c.id, c.pos, c);
    for (const a of creatures) this.place(a.id, a.pos, undefined, a.species);
  }

  private lookOf(species: string): Look | undefined { return this.world && own(this.world.looks.species, species); }

  private place(id: Id, pos: Pos, view?: CharacterView, species?: string): void {
    const now = this.time.now, to = { x: pos.x + 0.5, y: pos.y + 0.5 };
    let m = this.movers.get(id);
    if (!m) {
      const sprite = this.add.image(0, 0, view ? this.pics.person(view, 'down', { kind: 'still' }) : this.pics.creature(species!, 0, this.lookOf(species!)));
      sprite.setOrigin(0.5, view ? FOOT.y / sprite.height : 0.95);
      const shade = this.add.image(0, 0, this.pics.blob()).setDepth(DEPTH.shadow + 0.5).setAlpha(SHADOW);
      m = { sprite, shade, at: to, from: to, to, start: now, ms: 1, moved: now, seed: seedOf(id), ...(species ? { species } : {}) };
      if (view) {
        sprite.setData('id', id).setInteractive({ hitArea: new Phaser.Geom.Rectangle(20, 12, 48, 74), hitAreaCallback: Phaser.Geom.Rectangle.Contains, useHandCursor: true });
        m.label = this.add.text(0, 0, view.name, { fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: '12px', color: '#3b2436', backgroundColor: '#fff3d6e6', padding: { x: 5, y: 2 } })
          .setOrigin(0.5, 1).setResolution(2).setDepth(DEPTH.label);
      }
      this.movers.set(id, m);
    } else if (m.to.x !== to.x || m.to.y !== to.y) {
      // Takes as long as the last step did, so walking looks even at any speed the rules set.
      m.from = m.at; m.to = to; m.start = now;
      m.ms = Math.abs(to.x - m.from.x) + Math.abs(to.y - m.from.y) > 3 ? 1 : Phaser.Math.Clamp(now - m.moved, 180, 1000);
      m.moved = now;
    }
    if (view) m.view = view;
  }

  follow(id: Id | null): void { this.followed = id; this.dragged = false; }
  setClose(close: boolean): void { this.close = close; this.dragged = false; this.frameUp(); }

  /** Whole-number zoom keeps the pixels square. */
  private frameUp(): void {
    const { width, height } = this.scale, cam = this.cameras.main;
    const close = Math.max(1, Math.round(Math.max(width, height * 0.8) / (TILES_ACROSS * TW)));
    cam.setZoom(this.close ? close : width >= 900 ? 1 : 0.5);
    if (!this.followed && this.world) cam.centerOn(...spot(this.world.width / 2, this.world.height / 2));
  }

  /** Paints the land in view first, then the rest a square at a time so that nothing stutters. */
  private paintLand(): void {
    const w = this.world, land = this.land;
    if (!w || !land) return;
    const across = Math.ceil((w.width * TW) / CHUNK), down = Math.ceil((w.height * TH) / CHUNK);
    if (this.chunks.size >= across * down) return;
    const cam = this.cameras.main, W = cam.width / cam.zoom, H = cam.height / cam.zoom, mx = cam.scrollX + cam.width / 2, my = cam.scrollY + cam.height / 2, until = performance.now() + 14;
    const todo: [number, number, number][] = [];
    for (let y = 0; y < down; y++) for (let x = 0; x < across; x++) if (!this.chunks.has(`${x},${y}`)) {
      const dx = Math.max(0, Math.abs((x + 0.5) * CHUNK - mx) - CHUNK / 2 - W / 2), dy = Math.max(0, Math.abs((y + 0.5) * CHUNK - my) - CHUNK / 2 - H / 2);
      // Land far out of sight waits until someone goes there.
      if (dx + dy < CHUNK * 1.5) todo.push([dx + dy, x, y]);
    }
    todo.sort((a, b) => a[0] - b[0]);
    for (const [away, x, y] of todo) {
      if (away > 0 && performance.now() > until) break;
      this.chunks.set(`${x},${y}`, this.add.image(x * CHUNK, y * CHUNK, this.pics.chunk(`land-${x}-${y}`, () => land.chunk(x, y))).setOrigin(0).setDepth(DEPTH.land));
      if (away > 0) break;
    }
  }

  override update(now: number, delta: number): void {
    const cam = this.cameras.main, zoom = cam.zoom, still = calm.matches;
    for (const m of this.movers.values()) this.drawMover(m, now, zoom);
    const target = this.followed && !this.dragged ? this.movers.get(this.followed)?.sprite : undefined;
    if (target) cam.centerOn(Math.round(target.x), Math.round(target.y - 30));
    this.paintLand();
    const v = cam.worldView, wind = still ? 0 : WIND[Math.floor(now / 520) % 4], gust = wind !== this.wind;
    this.wind = wind;
    for (const o of this.things.values()) {
      const i = o.image, near = i.x + i.width > v.x && i.x - i.width < v.right && i.y > v.y && i.y - i.height < v.bottom;
      if (gust && o.draw && near) i.setTexture(o.draw(wind));
      // Whoever is being followed can always be seen, even behind a tree.
      if (!o.tall) continue;
      i.setAlpha(near && target && i.depth > target.depth && Math.abs(target.x - i.x) < i.width / 2 && target.y - 26 > i.y - i.height && target.y - 58 < i.y ? 0.42 : 1);
      o.glow?.setAlpha(i.alpha * this.light.lamps * 0.95);
    }
    if (still) return;
    this.waters.forEach((w, n) => w.setTilePosition(Math.floor(now / (n ? 260 : -420)), Math.floor(now / (n ? 700 : 900))));
    for (const s of this.turning) s.setTexture(this.pics.sails(now));
    for (const s of this.smoke) { const k = (now / 5200 + s.at) % 1; s.image.setPosition(Math.round(s.x + Math.sin(k * 5) * 3 + k * 14), Math.round(s.y - k * 46)).setScale(0.35 + k * 1.1).setAlpha((1 - k) * 0.5).setTint(this.light.sky); }
    this.drawPets(now, delta);
    this.drawMotes(now, v);
  }

  private drawMover(m: Mover, now: number, zoom: number): void {
    const k = Math.min(1, (now - m.start) / m.ms), v = m.view;
    m.at = { x: m.from.x + (m.to.x - m.from.x) * k, y: m.from.y + (m.to.y - m.from.y) * k };
    const [x, y] = spot(m.at.x, m.at.y);
    m.sprite.setPosition(x, y).setDepth(this.depthAt(m.at.x, m.at.y));
    m.shade.setPosition(x + 3, y).setAlpha(SHADOW * this.light.shadows);
    if (!v) {
      const hop = k < 1 ? Math.floor(now / 140) % 2 : Math.floor((now + m.seed) / 700) % 2;
      m.sprite.setTexture(this.pics.creature(m.species!, hop, this.lookOf(m.species!))).setFlipX(m.to.x < m.from.x);
      this.shine(m.sprite);
      return;
    }
    // A short wait between two steps does not count as stopping.
    const pose = this.pose(v, k < 1, now + m.seed % 4000), doing = pose.kind === 'work' ? 'work' : now < m.start + m.ms + 400 ? 'walk' : 'rest';
    // A new angle at every stop, and now and then while standing about. Sleepers and workers keep theirs.
    const turn = doing === 'rest' && v.status === 'awake' ? Math.floor((now + m.seed % TURN_MS) / TURN_MS) : 0, { view, flip } = turned(v.facing, doing, hash(m.to.x * 2 + m.seed % 9973, m.to.y * 2, turn));
    m.sprite.setTexture(this.pics.person(v, view, pose)).setFlipX(flip)
      .setAlpha(v.status === 'awake' ? 1 : 0.8);
    this.shine(m.sprite, v.status === 'collapsed' ? 0x8888aa : 0xffffff);
    if (!m.label) return;
    const text = v.status === 'asleep' ? `${v.name} z z` : v.name;
    if (m.label.text !== text) m.label.setText(text);
    // Names stay the same size on screen at any zoom.
    m.label.setPosition(x, y - 72).setScale(1 / zoom).setVisible(this.close || v.id === this.followed);
  }

  private pose(v: CharacterView, moving: boolean, t: number): Pose {
    if (v.status !== 'awake') return { kind: 'blink' };
    if (moving) return { kind: 'walk', frame: Math.floor(t / 110) % 6 };
    const [verb, what] = v.doing.split(' ');
    if (['gathering', 'making', 'repairing', 'building', 'working'].includes(verb)) {
      const tool = verb === 'gathering' || verb === 'making' ? TOOLS[what] ?? 'hands' : 'hammer';
      return { kind: 'work', tool, frame: Math.floor(t / (tool === 'rod' ? 900 : 210)) % 4 };
    }
    return { kind: t % 3600 < 130 ? 'blink' : 'still' };
  }

  private drawPets(now: number, delta: number): void {
    for (const p of this.pets) {
      const s = p.sprite;
      if (p.wait === Infinity) { s.setTexture(this.pics.cat(Math.floor(now / 1100) % 2)); continue; }
      const dx = p.to.x - p.at.x, dy = p.to.y - p.at.y, d = Math.hypot(dx, dy);
      if (d > 0.06) { p.at = { x: p.at.x + (dx / d) * delta * 0.0007, y: p.at.y + (dy / d) * delta * 0.0007 }; s.setFlipX(dx < 0).setTexture(this.pics.chicken(Math.floor(now / 150) % 2)); }
      else if ((p.wait -= delta) < 0) { p.wait = 1200 + Math.random() * 4000; p.to = { x: p.home.x + (Math.random() - 0.5) * 3.4, y: p.home.y + (Math.random() - 0.5) }; }
      else s.setTexture(this.pics.chicken(Math.floor(now / 260 + p.home.x) % 5 < 2 ? 2 : 0));
      s.setPosition(...spot(p.at.x, p.at.y)).setDepth(this.depthAt(p.at.x, p.at.y));
    }
  }

  /** Petals drifting by day, fireflies after dark. */
  private drawMotes(now: number, v: Phaser.Geom.Rectangle): void {
    const t = now / 1000, night = this.light.lamps > 0.6;
    for (const m of this.motes) {
      const wrap = (a: number, from: number, size: number): number => from + ((((a - from) % size) + size) % size);
      if (night) m.image.setPosition(wrap(m.x * 3000 + Math.sin(t * 0.6 + m.n) * 24, v.x, v.width), wrap(m.y * 3000 + Math.cos(t * 0.8 + m.n * 2) * 15, v.y, v.height)).setTint(0xe6ff8a).setScale(2).setAlpha(Math.max(0, Math.sin(t * 1.7 + m.n * 1.9)));
      else m.image.setPosition(wrap(m.x * 3000 + t * 14 + Math.sin(t * 1.3 + m.n) * 9, v.x, v.width), wrap(m.y * 3000 + t * (9 + (m.n % 5) * 2), v.y, v.height)).setTint(m.n % 3 ? 0xffd3dc : 0xfff6c0).setScale(2, Math.floor(t * 3 + m.n) % 2 ? 1 : 2).setAlpha(m.n < 24 ? 0.85 : 0);
    }
  }
}
