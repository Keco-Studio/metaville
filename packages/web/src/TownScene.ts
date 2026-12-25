import type { CharacterView, Creature, Id, Pile, Pos, ServerMessage } from '@metaville/shared';
import Phaser from 'phaser';
import { ROOF, T, buildingTexture, characterTexture, creatureTexture, nodeTexture, pileTexture, terrainTexture } from './textures';

type World = Extract<ServerMessage, { t: 'world' }>;
type Things = Extract<ServerMessage, { t: 'things' }>;
/** Something that glides from tile to tile. */
type Mover = { sprite: Phaser.GameObjects.Image; label?: Phaser.GameObjects.Text; from: Pos; to: Pos; start: number; ms: number; moved: number; view?: CharacterView };

const TILES_ACROSS = 15;
const DRAG = 6;

export class TownScene extends Phaser.Scene {
  private world: World | undefined;
  private movers = new Map<Id, Mover>();
  private things: Phaser.GameObjects.Image[] = [];
  private followed: Id | null = null;
  private close = true;
  private dragged = false;

  constructor(private readonly ready: () => void, private readonly picked: (id: Id) => void) { super('town'); }

  create(): void {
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

  /** Draws everything again from scratch. */
  setWorld(w: World): void {
    this.world = w;
    this.children.removeAll(true);
    this.movers.clear(); this.things = [];
    this.add.image(0, 0, terrainTexture(this, w.terrain, w.width, w.height)).setOrigin(0).setDepth(-1);
    this.cameras.main.setBounds(0, 0, w.width * T, w.height * T);
    this.setThings(w);
    this.move(w.characters, w.creatures);
    this.frameUp();
  }

  setThings(t: Pick<Things, 'nodes' | 'buildings' | 'piles'>): void {
    const w = this.world;
    if (!w) return;
    for (const o of this.things) o.destroy();
    const put = (key: string, x: number, bottom: number, flat = false): Phaser.GameObjects.Image => {
      const o = this.add.image(x, bottom, key).setOrigin(0, 1).setDepth(flat ? 0 : bottom);
      this.things.push(o);
      return o;
    };
    for (const n of t.nodes) {
      const part = n.amount <= 0 ? 0 : n.amount < 4 ? 1 : 2;
      put(nodeTexture(this, n.kind, part), n.pos.x * T, (n.pos.y + 1) * T, n.kind === 'fishing_spot');
    }
    for (const b of t.buildings) {
      const d = w.sizes[b.kind] ?? { w: 1, h: 1 };
      const o = put(buildingTexture(this, b.kind, d.w, d.h), b.pos.x * T, (b.pos.y + d.h) * T);
      if (b.condition <= 0) o.setTint(0x999999);
    }
    t.piles.forEach((p: Pile) => put(pileTexture(this), p.pos.x * T, (p.pos.y + 1) * T));
  }

  move(characters: CharacterView[], creatures: Creature[]): void {
    for (const c of characters) this.place(c.id, c.pos, () => characterTexture(this, c.look, c.facing, 0), c);
    for (const a of creatures) this.place(a.id, a.pos, () => creatureTexture(this, a.species));
  }

  private place(id: Id, pos: Pos, texture: () => string, view?: CharacterView): void {
    const now = this.time.now, to = { x: pos.x * T, y: (pos.y + 1) * T };
    let m = this.movers.get(id);
    if (!m) {
      const sprite = this.add.image(to.x, to.y, texture()).setOrigin(0, 1);
      m = { sprite, from: to, to, start: now, ms: 1, moved: now };
      if (view) {
        sprite.setData('id', id).setInteractive({ hitArea: new Phaser.Geom.Rectangle(-6, -6, 28, 34), hitAreaCallback: Phaser.Geom.Rectangle.Contains, useHandCursor: true });
        m.label = this.add.text(0, 0, view.name, { fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: '12px', color: '#263238', backgroundColor: '#fbfbf2cc', padding: { x: 3, y: 1 } })
          .setOrigin(0.5, 1).setResolution(2).setDepth(100_000);
      }
      this.movers.set(id, m);
    } else if (m.to.x !== to.x || m.to.y !== to.y) {
      // Takes as long as the last step did, so walking looks even at any speed the rules set.
      m.from = { x: m.sprite.x, y: m.sprite.y }; m.to = to; m.start = now;
      m.ms = Math.abs(to.x - m.from.x) + Math.abs(to.y - m.from.y) > T * 3 ? 1 : Phaser.Math.Clamp(now - m.moved, 180, 1000);
      m.moved = now;
    }
    if (view) m.view = view;
  }

  follow(id: Id | null): void { this.followed = id; this.dragged = false; }
  setClose(close: boolean): void { this.close = close; this.dragged = false; this.frameUp(); }

  /** Whole-number zoom keeps the pixels square. */
  private frameUp(): void {
    const { width, height } = this.scale, cam = this.cameras.main;
    const close = Math.max(2, Math.round(Math.max(width, height * 0.8) / (TILES_ACROSS * T)));
    cam.setZoom(this.close ? close : width >= 900 ? 2 : 1);
    if (!this.followed && this.world) cam.centerOn((this.world.width * T) / 2, (this.world.height * T) / 2);
  }

  override update(now: number): void {
    const zoom = this.cameras.main.zoom;
    for (const [id, m] of this.movers) {
      const k = Math.min(1, (now - m.start) / m.ms), v = m.view;
      m.sprite.setPosition(m.from.x + (m.to.x - m.from.x) * k, m.from.y + (m.to.y - m.from.y) * k).setDepth(m.sprite.y + 0.5);
      if (!v || !m.label) continue;
      const step = k < 1 ? 1 + (Math.floor(now / 160) % 2) : 0;
      m.sprite.setTexture(characterTexture(this, v.look, v.facing, step)).setTint(v.status === 'collapsed' ? 0x8888aa : 0xffffff).setAlpha(v.status === 'awake' ? 1 : 0.75);
      const text = v.status === 'asleep' ? `${v.name} z z` : v.name;
      if (m.label.text !== text) m.label.setText(text);
      // Names stay the same size on screen at any zoom.
      m.label.setPosition(m.sprite.x + T / 2, m.sprite.y - 22).setScale(1 / zoom).setVisible(this.close || id === this.followed);
    }
    const target = this.followed && !this.dragged ? this.movers.get(this.followed)?.sprite : undefined;
    if (target) this.cameras.main.centerOn(Math.round(target.x + T / 2), Math.round(target.y - T / 2));
  }
}
