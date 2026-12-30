import type { AreaUse } from '@metaville/shared';
import type { CharacterView, Disaster, Look, Season } from '@metaville/shared';
import { pegged, post, scaffold, site, type Stock } from './art/sites';
import { paving, roadbed } from './art/road';
import type Phaser from 'phaser';
import { SAIL_FRAMES, building, frameOf, lamp, sack, sails, type Painted } from './art/buildings';
import { CHUNK, waterSheet } from './art/ground';
import { apples, boulder, bridge, bush, cat, chicken, cobbles, creature, type Mood, fishing, flowers, garden, herbs, lean, lily, pine, reeds, slabs, snowman, stump, sunflowers, tree, wheat } from './art/nature';
import { inventedCreature, inventedPlant } from './art/invented';
import { controlFeather, outfit, person, sleeper, type Outfit, type Pose, type View } from './art/people';
import { pins, woodBall } from './art/games';
import { bedroll, bite, flames, good, onStump, millstone, parcel, room, wares, type Part, type Room } from './art/rooms';
import { saleSign, signOf, type Sign } from './art/signs';
import { P, Sprite, hash, seedOf, type Halo } from './art/pixels';
import { seasoned } from './art/season';
import { FALL, fallOf, fallSheet, paintMark, splash } from './weather';

// Turns painted pictures into textures, each made once, the first time it is needed.

/** Where each picture throws light. Its glowing parts are a picture of their own, named `glow-` and the key. */
export const lights = new Map<string, Halo[]>();
type Extras = Omit<Painted, 'sprite' | 'before'>;
const extras = new Map<string, Extras>();
export const extraOf = (key: string): Extras => extras.get(key) ?? { base: [0, 0] };

/** Part of a picture's name, so that a changed look is painted anew. */
const tag = (l?: Look): string => (l ? `-${l.shape}-${l.colour}-${l.accent}` : '');

function canvas(w: number, h: number, data?: Uint8ClampedArray): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  if (data) { const i = new ImageData(w, h); i.data.set(data); c.getContext('2d')!.putImageData(i, 0, 0); }
  return c;
}

export class Pictures {
  private readonly outfits = new Map<string, Outfit>();
  private readonly rooms = new Map<string, Omit<Room, 'sprite'>>();
  constructor(private readonly textures: Phaser.Textures.TextureManager) {}

  /** The season pictures are painted in. A name ends in it, except in summer. */
  season: Season = 'summer';
  /** Does something as if it were another season already. */
  in<T>(season: Season, work: () => T): T { const now = this.season; this.season = season; try { return work(); } finally { this.season = now; } }
  private get suffix(): string { return this.season === 'summer' ? '' : `~${this.season}`; }
  /** Anything that grows or stands under the sky. Snow lies on it `cap` deep. */
  private outdoors(key: string, paint: () => Sprite, cap = 2): string { return this.make(key + this.suffix, () => seasoned(paint(), this.season, seedOf(key), cap)); }

  private make(key: string, paint: () => Sprite): string {
    if (this.textures.exists(key)) return key;
    const s = paint();
    this.textures.addCanvas(key, canvas(s.w, s.h, s.d));
    if (s.glow) { lights.set(key, s.halos); this.textures.addCanvas(`glow-${key}`, canvas(s.w, s.h, s.glow.d)); }
    return key;
  }
  raw(key: string, w: number, h: number, data: () => Uint8ClampedArray): string {
    if (!this.textures.exists(key)) this.textures.addCanvas(key, canvas(w, h, data()));
    return key;
  }
  drop(key: string): void { if (this.textures.exists(key)) this.textures.remove(key); }

  saleSign(open: boolean): string { return this.make(`sale-${open}`, () => saleSign(open)); }
  sign(kind: Sign, f: number): string { return this.make(`sign-${kind}-${f}`, () => signOf(kind, f)); }
  feather(): string { return this.make('control-feather', controlFeather); }
  chunk(key: string, data: () => Uint8ClampedArray): string { return this.raw(key + this.suffix, CHUNK, CHUNK, data); }
  water(top: boolean): string { return this.raw(`water-${top}`, 256, 256, () => waterSheet(top)); }

  /** Where feet or paws touch the ground it is darkest. */
  blob(): string {
    return this.raw('blob', 34, 14, () => { const d = new Uint8ClampedArray(34 * 14 * 4); for (let y = 0; y < 14; y++) for (let x = 0; x < 34; x++) { const q = 1 - Math.hypot((x - 16.5) / 17, (y - 6.5) / 7); if (q > 0) d.set([26, 16, 64, Math.round(255 * Math.min(1, q * 1.7))], (y * 34 + x) * 4); } return d; });
  }
  /** Light round a flame, falling off as light does. */
  glow(): string {
    if (!this.textures.exists('glow')) {
      const n = 256, c = canvas(n, n), g = c.getContext('2d')!, q = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
      for (let i = 0; i <= 24; i++) { const x = i / 24, a = 0.8 * (1 / (1 + 14 * x * x)) * (1 - x) ** 1.4; q.addColorStop(x, `rgba(255,${Math.round(196 - x * 66)},${Math.round(116 - x * 60)},${a.toFixed(4)})`); }
      g.fillStyle = q; g.fillRect(0, 0, n, n); this.textures.addCanvas('glow', c)!.setFilter(1);
      // Drawn at twice the size it is used in, so that it stays smooth close up.
    }
    return 'glow';
  }
  dot(): string { return this.raw('dot', 1, 1, () => new Uint8ClampedArray([255, 255, 255, 255])); }
  /** A ring on the water, seen from above and a little from before. */
  ring(): string { return this.raw('ring', 32, 16, () => { const d = new Uint8ClampedArray(2048); for (let y = 0; y < 16; y++) for (let x = 0; x < 32; x++) { const r = Math.hypot((x - 15.5) / 15, (y - 7.5) / 7); if (r > 0.74 && r <= 1) d.set([235, 248, 255, 255], (y * 32 + x) * 4); } return d; }); }
  puff(): string { return this.raw('puff', 16, 16, () => { const d = new Uint8ClampedArray(1024); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if ((x - 7.5) ** 2 + (y - 7.5) ** 2 < 58) d.set(x + y < 15 ? [255, 252, 244, 255] : [226, 214, 226, 255], (y * 16 + x) * 4); return d; }); }

  building(kind: string, w: number, h: number, seed: number, look?: Look, trade?: string, lit = true, floors?: 1 | 2, works = 0): string {
    const key = `building-${kind}-${w}x${h}-${kind === 'house' || kind === 'hut' ? `${trade ?? ''}${seed % 20}${floors ? `-f${floors}` : ''}${works ? `-w${works}` : ''}` : 0}${tag(look)}${kind === 'hut' && !lit ? '-out' : ''}${this.suffix}`;
    return this.make(key, () => { const made = building(kind, w, h, kind === 'house' || kind === 'hut' ? seed % 20 : seed, look, this.season, trade, lit, floors), { sprite, before, ...rest } = made; if (works) { const f = frameOf(kind, w, h, seed % 20, trade, look, floors); scaffold(made, f.W, f.D, f.eaves, works); } if (before) this.make(`${key}-before`, () => before); extras.set(key, rest); return sprite; });
  }
  site(kind: string, w: number, h: number, step: number, stock: Stock, seed = 0, look?: Look, trade?: string, floors?: 1 | 2): string {
    const key = `site-${kind}-${w}x${h}-${kind === 'house' ? `${trade ?? ''}${seed % 20}${floors ? `f${floors}` : ''}-` : ''}${step}${stock.stone ? '-stone' : ''}${stock.wood ? '-wood' : ''}${tag(look)}`;
    return this.make(key, () => { const { sprite, ...rest } = site(kind, w, h, step, w * 7 + step, stock, { seed: kind === 'house' ? seed % 20 : seed, trade, look, floors }); extras.set(key, rest); return sprite; });
  }
  paving(v: number, open: readonly boolean[], worn = false): string { return this.make(`paving-${v}-${open.map(Number).join('')}-${worn}`, () => paving(v, open, worn)); }
  roadbed(v: number, open: readonly boolean[], peg: boolean): string { return this.make(`roadbed-${v}-${open.map(Number).join('')}-${peg}`, () => roadbed(v, open, peg)); }
  post(use: AreaUse, tall: boolean): string { return this.make(`post-${use}-${tall}`, () => post(use, tall)); }
  pegged(i: number, j: number): string { return this.make(`pegged-${i}-${j}`, () => pegged(i, j)); }
  /** The same building opened up, and where everything in it is. */
  room(kind: string, w: number, h: number, seed: number, look?: Look, trade?: string, night = false, comfort: readonly number[] = [], lit = true, floors?: 1 | 2): { name: string; room: Omit<Room, 'sprite'> } {
    const home = kind === 'house' || kind === 'hut', name = `room-${kind}-${w}x${h}-${home ? `${trade ?? ''}${seed % 20}${floors ? `f${floors}` : ''}` : 0}${tag(look)}${night ? '-night' : ''}${comfort.length ? `-p${comfort.join('')}` : ''}${lit ? '' : '-out'}`;
    this.make(name, () => { const { sprite, ...rest } = room(kind, w, h, home ? seed % 20 : seed, trade, !!look, night, comfort, lit, floors); this.rooms.set(name, rest); return sprite; });
    return { name, room: this.rooms.get(name)! };
  }
  bedroll(n: number, across: boolean): { name: string; head: [number, number] } { const name = `bedroll-${n % 6}${across ? '-across' : ''}`; this.make(name, () => { const { sprite, head } = bedroll(n, across); this.heads.set(name, head); return sprite; }); return { name, head: this.heads.get(name)! }; }
  private readonly heads = new Map<string, [number, number]>();
  wares(item: string, part: Part): string { return this.make(`wares-${item}-${part}`, () => wares(item, part)); }
  good(item: string): string { return this.make(`good-${item}`, () => good(item)); }
  /** Goods as they lie on a shelf. */
  kept(item: string): string { return ['meal', 'bread', 'pie', 'flour', 'plank', 'tool', 'medicine'].includes(item) ? this.good(item) : this.parcel(item); }
  parcel(item: string): string { return this.make(`parcel-${item}`, () => parcel(item)); }
  dug(): string { return this.make('dug', () => { const s = new Sprite(26, 12); s.ball(10, 7, 9, 3.6, P.soil, 0.12); s.ball(20, 5, 5, 4, P.soil, 0.72); s.ball(16, 8, 4, 2.6, P.soil, 0.6); return s.outline(0.4); }); }
  pins(down: number): string { return this.make(`pins-${down}`, () => pins(down)); }
  bowl(): string { return this.make('bowl', () => woodBall()); }
  bite(food: string): string { return this.make(`bite-${food}`, () => bite(food)); }
  piece(item: string, part: 0 | 1 | 2): string { return this.make(`piece-${item}-${part}`, () => onStump(item, part)); }
  flames(f: number): string { return this.make(`flames-${f}`, () => flames(f)); }
  millstone(f: number): string { return this.make(`millstone-${f}`, () => millstone(f)); }
  slabs(long: number): string { return this.make(`slabs-${long}`, () => slabs(long, long)); }
  sails(now: number): string { const f = Math.floor(now / 90) % SAIL_FRAMES; return this.make(`sails-${f}`, () => sails(f)); }
  lamp(): string { return this.make('lamp', lamp); }
  pile(): string { return this.make('pile', sack); }

  /** `part` is how much is left, from 0 to 2. `wind` is -1, 0 or 1. */
  node(kind: string, part: number, seed: number, wind: number, look?: Look): string {
    const v = seed % 5, sway = (s: Sprite, still: number): Sprite => (wind ? lean(s, wind * 1.6, still) : s);
    if (look) return this.outdoors(`new-${kind}-${part}-${wind}${tag(look)}`, () => sway(inventedPlant(look, part), 0.3));
    switch (kind) {
      case 'field': return this.outdoors(`field-${v}-${part}-${wind}`, () => sway(wheat(v, part), 0.3));
      case 'tree': return part === 0 ? this.outdoors('stump', stump) : this.outdoors(`tree-${v}-${wind}`, () => { const t = tree(v + 3, [P.leaf, P.leaf, P.leaf2, P.olive, P.leaf][v], [1.1, 1, 0.9, 0.95, 1.18][v]); return sway(v === 1 ? apples(t, 5) : t, 0.35); });
      case 'rock': return this.outdoors(`rock-${v}-${part ? 1 : 0}`, () => boulder(v + 20, part ? 44 : 26, part ? 42 : 18));
      case 'ore_vein': return this.outdoors(`ore-${v}-${part}`, () => boulder(v + 30, 46, 46, part * 4, 0.1));
      case 'berry_bush': return this.outdoors(`berry-${v}-${part ? 1 : 0}`, () => bush(v + 5, P.leaf, part ? P.red : undefined));
      case 'herb_patch': return this.outdoors(`herb-${v}-${part ? 1 : 0}-${wind}`, () => sway(herbs(v, part > 0), 0.3));
      case 'fishing_spot': return this.outdoors(`fishing-${part ? 1 : 0}-${wind}`, () => fishing(part > 0, wind + 1));
      default: return this.outdoors(`odd-${v}-${part ? 1 : 0}`, () => bush(v + 15, P.violet, part ? P.gold : undefined));
    }
  }
  /** Things that are only there to be looked at. */
  decor(kind: string, v: number, wind: number, sides: readonly boolean[] = []): string {
    const sway = (s: Sprite, still: number): Sprite => (wind ? lean(s, wind * 1.4, still) : s);
    switch (kind) {
      case 'cobbles': return this.outdoors(`cobbles-${v}-${sides.map(Number).join('')}`, () => cobbles(v, sides), 0);
      case 'bridge-along': case 'bridge-down': return this.outdoors(`${kind}-${v}-${sides.map(Number).join('')}`, () => bridge(kind === 'bridge-along', [!!sides[0], !!sides[1]], v), 1);
      case 'garden': return this.outdoors(`garden-${v}`, () => garden(v % 4, 4 - Math.floor(v / 4)));
      case 'edge': return this.outdoors(`edge-${v}`, () => (v % 3 === 0 ? pine(v, 118 + (v % 2) * 14) : tree(v + 50, [P.leaf, P.leaf2, P.leaf, P.pink, P.leaf2, P.gold][Math.floor(hash(v, 1, 8) * 6)])));
      case 'flowers': return this.outdoors(`flowers-${v}-${wind}`, () => sway(flowers(v, v + 1), 0.3));
      case 'snowman': return this.make(`snowman-${v}`, () => snowman(v % 4, v >> 2));
      case 'sunflowers': return this.outdoors(`sunflowers-${v}-${wind}`, () => sway(sunflowers(v), 0.3));
      case 'reeds': return this.outdoors(`reeds-${v}-${wind}`, () => sway(reeds(v), 0.2));
      case 'shore': return this.outdoors(`shore-${v}`, () => boulder(v + 60, 26 + (v % 4) * 7, 22 + (v % 3) * 7));
      default: return this.outdoors(`lily-${v}`, () => lily(v % 2 === 0));
    }
  }
  mark(kind: Disaster['kind'], v: number): string { return this.make(`mark-${kind}-${v}`, () => paintMark(kind, v)); }
  splash(): string { return this.make('splash', splash); }
  fall(kind: Parameters<typeof fallOf>[0]): string { return this.raw(`fall-${kind}`, FALL, FALL, () => fallSheet(fallOf(kind, false))); }
  person(c: CharacterView, view: View, pose: Pose | { kind: 'bed' }): string {
    const who = `${c.id}-${c.name}-${c.job}-${c.look.hair}-${c.look.shirt}${c.hurt ? '-hurt' : ''}`, act = pose.kind === 'eat' ? `eat${pose.up ? '-up' : ''}` : pose.kind === 'work' ? `${pose.tool}${pose.frame}${pose.bench ? '-bench' : ''}${pose.aim ? `-aim${pose.aim}` : ''}` : pose.kind === 'walk' ? `walk${pose.frame}` : pose.kind, seat = 'sit' in pose && pose.sit ? `-sit-${pose.sit}` : '';
    return this.make(`person-${who}-${view}-${act}${seat}`, () => {
      let o = this.outfits.get(who);
      if (!o) this.outfits.set(who, o = outfit(c));
      return pose.kind === 'bed' ? sleeper(o) : person(o, view, pose);
    });
  }
  creature(species: string, f: number, look?: Look, mood?: Mood): string { return this.make(`creature-${species}-${f}${tag(look)}${mood && !look ? `-${mood}` : ''}`, () => (look ? inventedCreature(look, f) : creature(species, f, mood))); }
  arrow(): string { return this.make('arrow', () => { const s = new Sprite(18, 5); s.rect(2, 2, 13, 1, P.wood[5]!); s.rect(0, 1, 4, 1, P.red[4]!); s.rect(0, 3, 4, 1, P.red[4]!); s.rect(14, 1, 2, 3, P.iron[4]!); s.rect(16, 2, 2, 1, P.iron[5]!); return s; }); }
  chicken(f: number): string { return this.make(`chicken-${f}`, () => chicken(f)); }
  cat(f: number): string { return this.make(`cat-${f}`, () => cat(f)); }
}
