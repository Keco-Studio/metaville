import { Footways } from './art/footways';
import { AREA_NAMES, type AreaView } from '@metaville/shared';
import { TICKS_PER_DAY, own, piecesOf, sizeOf, type CharacterView, type Creature, type Disaster, type Id, type Look, type Pile, type Pos, type Season, type ServerMessage, type Weather } from '@metaville/shared';
import Phaser from 'phaser';
import { densityFor, fitTown, keepUnder, nextZoom } from './frame';
import type { Sign } from './art/signs';
import { LEAP_MS, leap, roost } from './pets';
import { TH, TW, inFront, spot, under } from './art/angle';
import { roundAbout } from './climb';
import { CHUNK, Land, groundJobs } from './art/ground';
import { covers, veils, type Pane } from './cover';
import { besideTrees, placeByTree, type ByTree, keepPlaces, spread, stackNames, standing } from './crowd';
import { aimAt, bowAt, busyWith, eaten, sitsDown, CHIN, FOOT, LOW, SEAT, toward, turned, type Pose, type Tool, tipOf, toolFor } from './art/people';
import { laidOut, workpiece, type Room } from './art/rooms';
import { PASS_MS, along, type Passing } from './exchange';
import { throwAt } from './art/games';
import { breathAt } from './art/breath';
import { pebbleAt } from './art/pebbles';
import { Indoors, type Goal, type Stand } from './indoors';
import { clumpsAt, dropAt, posyOf } from './art/flowerbeds';
import { STROKE, chipsAt } from './art/chips';
import { hash, seedOf } from './art/pixels';
import { decorate } from './decor';
import { hoursOf, lightAt, unlit } from './light';
import { stockOf } from './art/sites';
import { Shadows, type Block as Block3, type Caster, type Lamp } from './shadows';
import { Pictures, extraOf, lights } from './textures';
import { cloudOf, fallOf, hazeOf, marksOf, burning } from './weather';

type World = Extract<ServerMessage, { t: 'world' }>;
type Things = Extract<ServerMessage, { t: 'things' }>;
type Image = Phaser.GameObjects.Image;
/** Something that glides from tile to tile. */
const LOOKS_WITHIN = 3.5;
type Mover = { /** A blow given or taken: since when, how far off the other is, and which way it knocks them. */ struck?: { at: number; x: number; y: number; away: number }; /** Which way a creature last looked. */ left?: boolean;  sprite: Image; shade: Image; label?: Phaser.GameObjects.Text; feather?: Image; food?: Image; /** What they saw or hammer, on the ground before them. */ piece?: Image; at: Pos; from: Pos; to: Pos; start: number; ms: number; moved: number; seed: number; view?: CharacterView; species?: string; /** What a beast is about. */ mood?: Creature['mood']; /** Where the food is that it has its head in. */ food0?: Pos | undefined; /** It is no more: from then on it lies there and fades. */ falls?: number; /** An arrow on its way. */ arrow?: Image; /** How they stood when they last drew a bow, and the shot that settles the hunt. */ bowed?: Bowed; loosed?: { at: number; job: Bowed };
  /** How far to the side they stand, for others on the same spot. */
  aside?: number; /** How far up their name goes to clear the others. */ lift?: number;
  /** The building they are in, until when that holds, and what they make there. */
  inside?: { id: Id; since: number; until: number; making?: CharacterView['making'] }; /** How they go about in there while the roof is off, and whether they are on their way out. */ walker?: Indoors; out?: boolean; /** They were on their way across the floor when last seen. */ paces?: boolean;
  /** Whom they look at while they talk. */
  gaze?: { id: Id; until: number };
  /** What they are at with somebody, the sign over their head for it, and which one is up now. */
  sign?: { kind: 'talk'; with: Id; until: number } | { kind: 'trade'; until: number }; bubble?: Image; /** What burns under what they cook in the open. */ twigs?: Image; heat?: { pool: Image; source: Lamp & { of: string } }; shown?: Sign; pins?: Image; ball?: Image; /** What flies off a tree or a rock. */ chips?: Image[]; /** What is seen of their breath in winter. */ breath?: Image[]; /** A pebble they throw, and its rings on the water. */ pebble?: Image; rings?: Image[]; /** Wild flowers, in the ground before them or in their arms. */ posy?: Image; /** The water they pour, or the seed they sow. */ drops?: Image[]; /** The earth they turn over. */ hole?: Image; /** A fishing line and its float. */ line?: Image; float?: Image;
  /** Where they were drawn last, and where they step from when they go in or out. */
  drawn?: [number, number]; from2?: { x: number; y: number; at: number; /** Round the end of a counter, to get behind it. */ via?: Pos[] }; /** The counter they stand behind. */ counter?: { depth: number; at: Pos; ends: Pos[][] }; /** Where they have walked while they were still seen indoors: they go after that, and across nothing else. */ trail?: { way: [number, number][]; at: number; /** So many places of it are left once they are out from behind the counter, and once they are round its end. */ round?: { depth: number; behind: number; before: number }; more?: number }; in?: string | undefined; /** They sit on the ground. */ sat?: boolean; };
/** A building with its roof off. `of` is the picture it stands in for. */
type Open = { /** The floor that people lie on now. */ down: [number, number, number, number][]; of: Standing; image: Image; x: number; y: number; room: Omit<Room, 'sprite'>; until: number; ware?: Image; fire?: Image; glow?: Image; stone?: Image; steam: Image[]; /** The goods on its shelves, and what they were laid out for. */ stock: Image[]; held: string; /** Who keeps which place. */ places: Map<Id, number>; /** Who lies in which bed. */ beds: Map<Id, number>; /** What those lie on who came too late for a bed. */ rolls: Map<number, Image> };
/** The ground a building covers, and how near the viewer it counts as being. */
type Block = { x: number; y: number; w: number; h: number; depth: number };
/** Something that stands still. `draw` gives its picture for the wind of the moment. */
type Standing = { glow?: Image; /** What throws its shade. */ block?: Block3; caster?: Caster; key: string; image: Image; parts: Phaser.GameObjects.GameObject[]; draw: (wind: number) => string; moves: boolean; bare: boolean; tall: boolean; /** No fire burns at home. */ cold?: boolean; /** Where the fire before a hut burns. */ ring?: Pos; /** What it looks like inside, if it has an inside. */ within?: (night: boolean) => { name: string; room: Omit<Room, 'sprite'> } };
/** An animal of no importance to the world, there to make it feel lived in. */
type Pet = { sprite: Image; at: Pos; home: Pos; to: Pos; wait: number; /** The house a cat goes into when it is wet. */ house?: Id };

const capital = (x: string): string => x.charAt(0).toUpperCase() + x.slice(1);
const AREA_COLOURS: Record<AreaView['use'], number> = { square: 0xf4c542, homes: 0xe2553f, works: 0xb9b4c4, farms: 0xf0dc82 };
/** How many pieces show that this many are for sale. */
const heap = (n: number): number => (n < 4 ? 1 : n < 10 ? 2 : 3);
const TILES_ACROSS = 12;
/** How long each of the four pictures of a shot is shown. The arrow flies with the third. */
const SHOT = 340, /** And how long it flies. */ ARROW = SHOT * 0.6;
type Bowed = { x: number; y: number; left: boolean; depth: number; aim: { x: number; y: number }; float?: Pos; high?: true };
/** How a bow is turned to what somebody aims at from where they stand. */
const bendOf = (j: { x: number; y: number; aim?: { x: number; y: number } | undefined }): number => { const { out, up } = bowAt(0); return aimAt(Math.abs(j.aim!.x - j.x) - out, j.aim!.y - j.y + up); };
/** How large people and animals are drawn beside the buildings, so that a grown person walks upright through a door. */
const BODY = 2 / 3;
/** From the feet to just above the head, as drawn. */
const TALL = 72 * BODY;
/** How far beside the fire a cook stands. */
const BY_FIRE = 27 * BODY;
/** And how far beside the trunk a woodcutter does. */

/** How far before them the wood or the iron is that they work in the open, as at a bench indoors. */
const BY_WOOD = 20;
/** The same for a stump with food on it. */
const BY_STUMP = 23;
/** So much further from the middle of a rock than from a trunk. */
const BY_ROCK = 18;
/** As many tiles as the sim keeps clear for it. */
const LANE = 3;
const DRAG = 6;
/** How long someone standing about looks the same way. */
const TURN_MS = 9000;
/**
 * The evening sky lies over the ground only. Whatever stands on the ground is above it and takes the same color itself,
 * so that lit windows and lamps are hidden by whoever is in front of them.
 */
/** More than this in the air at once and nobody could follow it. */
const CROWDED = 12;
/** A head as it is drawn, and how far up a name goes to keep off one, in pixels on the screen. */
const FACE = { w: 26 * BODY, h: 32 * BODY }, FURTHEST = 44;
const DEPTH = { water: -4, land: -2, shadow: -1, sky: 1, standing: 1000, glow: 91_000, fall: 92_000, label: 100_000 };
const SHADOW = 0.42;
const WIND = [0, 1, 0, -1];
const TOOLS: Record<string, Tool> = { wood: 'axe', stone: 'pick', ore: 'pick', fish: 'rod', grain: 'sickle', planks: 'hammer', plank: 'hammer', tools: 'hammer', tool: 'hammer' };
/** How long people stay inside after they stop, so that nobody pops in and out between two loaves. */
const LINGER = 1600, GAZE = 6000, STEP_IN = 380, /** Dots in a second, well above the pace of anybody who walks. */ CATCH_UP = 300, GLIDE = 150, SHAKEN = 4500;
/** How far somebody gets in a second on their way round a counter. */
const COUNTER_PACE = 170;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export class TownScene extends Phaser.Scene {
  private world: World | undefined;
  private pics!: Pictures;
  private land: Land | undefined;
  private landKey = '';
  private readonly chunks = new Map<string, Image>();
  /** The names of all the land there is a picture of. */
  private readonly painted = new Set<string>();
  private readonly movers = new Map<Id, Mover>();
  private readonly things = new Map<string, Standing>();
  private blocks: Block[] = [];
  private pets: Pet[] = [];
  private lamps: Image[] = [];
  private shadows: Shadows | undefined;
  /** What gives light after dark, and whose it is. */
  private sources = new Set<Lamp & { of: string }>();
  private turning: Image[] = [];
  private smoke: { image: Image; x: number; y: number; at: number }[] = [];
  private motes: { image: Image; x: number; y: number; n: number }[] = [];
  private waters: Phaser.GameObjects.TileSprite[] = [];
  /** Houses whose people are asleep in them, with the lights out. */
  private dark = new Set<string>();
  private readonly opened = new Map<string, Open>();
  private sky: Phaser.GameObjects.Rectangle | undefined;
  private tick = 0;
  private weather: Weather['kind'] = 'clear';
  private fall: Phaser.GameObjects.TileSprite[] = [];
  private drops: Image[] = [];
  /** The season that is coming, and what is left to paint before it can be shown. */
  private goal: Season = 'summer';
  private jobs: (() => void)[] = [];
  private scars: { kind: Disaster['kind']; tick: number }[] = [];
  private light = lightAt(12);
  private last: Pick<Things, 'nodes' | 'buildings' | 'piles' | 'road'> | null = null;
  private wind = 0;
  private followed: Id | null = null;
  private close = true;
  /** The size chosen by the viewer. Until then it is the usual one. */
  private level: number | null = null;
  /** What is in the middle, once they have moved the picture themselves. */
  private eye: Pos | null = null;
  private glide: { from: number; to: number; at: number; eye: Pos; off: Pos } | null = null;
  /** Two fingers are on the picture. */
  pinching = false;
  private dragged = false;
  /** Dots of the picture for each point of the page. More than one only where the whole town would not fit otherwise. */
  private density = 1;
  controlled = false;
  walkTo?: (tile: Pos) => void;

  constructor(private readonly ready: () => void, private readonly picked: (id: Id) => void) { super('town'); }

  create(): void {
    this.pics = new Pictures(this.textures);
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (this.controlled || this.pinching || !p.isDown || p.getDistance() < DRAG * this.density) return;
      const cam = this.cameras.main;
      this.dragged = true; this.glide = null;
      cam.scrollX -= (p.x - p.prevPosition.x) / cam.zoom; cam.scrollY -= (p.y - p.prevPosition.y) / cam.zoom; this.eye = this.looksAt();
    });
    // A finger that was one of two has done its work, whichever is lifted last.
    this.input.on('pointerup', (p: Phaser.Input.Pointer, over: unknown[]) => {
      if (this.pinching || !this.controlled || over.length || p.getDistance() >= DRAG) return;
      const at = this.cameras.main.getWorldPoint(p.x, p.y);
      this.walkTo?.({ x: Math.floor(at.x / TW), y: Math.floor(at.y / TH) });
    });
    this.input.on('gameobjectup', (p: Phaser.Input.Pointer, o: Phaser.GameObjects.GameObject) => {
      const id = o.getData('id') as Id | undefined;
      if (id && !this.pinching && p.getDistance() < DRAG * this.density) this.picked(id);
    });
    this.scale.on('resize', () => this.frameUp());
    this.ready();
  }

  /** Draws everything again from scratch, apart from land that has not changed. */
  setWorld(w: World): void {
    if (!this.world) this.pics.season = this.goal = w.season;
    this.world = w; this.scars = w.scars; this.tick = w.tick; this.jobs = []; this.fall = []; this.drops = [];
    // `removeAll` only takes them off the list: they would go on being tapped, and keep the pictures of their names.
    for (const o of [...this.children.list]) o.destroy();
    this.movers.clear(); this.things.clear(); this.chunks.clear(); this.shadows?.destroy(); this.shadows = new Shadows(this, DEPTH.shadow); this.sources.clear();
    this.opened.clear(); this.noteRooms(); this.passing = []; this.notePassing(); this.fires = [];
    this.lamps = []; this.turning = []; this.smoke = []; this.hearths = []; this.motes = []; this.pets = []; this.signs = []; this.outlines = [];
    const key = `${w.width} ${w.terrain.join()} ${w.buildings.map(b => [b.kind, b.pos.x, b.pos.y, !!b.site]).join()}`, W = w.width * TW, H = w.height * TH;
    if (key !== this.landKey) {
      for (const k of this.painted) this.pics.drop(k);
      this.painted.clear();
      this.land = new Land(w.terrain, w.width, w.height, w.buildings.some(b => b.kind === 'hut') ? new Footways(w.terrain, w.width, w.height, w) : undefined); this.landKey = key;
    }
    this.waters = [false, true].map(top => this.add.tileSprite(0, 0, W, H, this.pics.water(top)).setOrigin(0).setDepth(DEPTH.water + (top ? 1 : 0)));
    this.sky = this.add.rectangle(-W, -H, W * 3, H * 3, 0xffffff).setOrigin(0).setDepth(DEPTH.sky).setBlendMode(Phaser.BlendModes.MULTIPLY);
    this.cameras.main.setBounds(0, 0, W, H);
    this.placeBlocks(w);
    decorate(w).forEach((d, i) => this.stand(`decor-${i}`, d.x, d.y, wind => (d.kind === 'lamp' ? this.pics.lamp() : this.pics.decor(d.kind, d.v, wind, d.sides)), { flat: d.flat ?? false, moves: ['flowers', 'sunflowers', 'reeds'].includes(d.kind), tall: d.kind === 'edge', shade: d.kind !== 'edge', bare: ['flowers', 'sunflowers', 'lily'].includes(d.kind) }));
    this.setThings(w);
    this.addPets(w);
    for (let n = 0; n < 40; n++) this.motes.push({ image: this.add.image(0, 0, this.pics.dot()).setDepth(DEPTH.glow + 1), x: Math.random(), y: Math.random(), n });
    this.move(w.characters, w.creatures);
    this.setWeather(this.weather);
    this.frameUp();
    const next = w.season;
    if (next !== this.pics.season) { this.goal = this.pics.season; this.setSeason(next); }
  }

  setWeather(kind: Weather['kind']): void {
    this.weather = kind;
    for (const f of [...this.fall, ...this.drops]) f.destroy();
    this.fall = []; this.drops = []; this.dry?.roof.destroy(); this.dry = null;
    if (!this.world) return;
    const { n, snow } = fallOf(kind, false);
    if (n > 0) this.fall = [1, 0.7].map(k => this.add.tileSprite(0, 0, 8, 8, this.pics.fall(kind)).setOrigin(0).setDepth(DEPTH.fall).setAlpha(k * (snow ? 1 : 0.8)));
    if (n > 0 && !snow) for (let i = 0; i < n / 4; i++) this.drops.push(this.add.image(0, 0, this.pics.splash()).setDepth(DEPTH.shadow + 0.6));
    this.setTime(this.tick);
  }

  /** Paints the town in its new colors out of sight, a little between frames, and changes over once all is ready. */
  setSeason(next: Season): void {
    if (!this.world) { this.goal = next; return; }
    if (next === this.goal) return;
    this.goal = next;
    this.jobs = next === this.pics.season ? [] : groundJobs(next);
    if (this.jobs.length === 0) return;
    const ahead = (work: () => void): (() => void) => () => this.pics.in(next, work);
    this.jobs.push(...this.landInView().filter(([, x, y]) => this.chunks.has(`${x},${y}`)).map(([, x, y]) => ahead(() => void this.paintChunk(x, y))));
    const v = this.cameras.main.worldView, far = (o: Standing): number => Math.abs(o.image.x - v.centerX) + Math.abs(o.image.y - v.centerY);
    for (const o of [...this.things.values()].sort((a, b) => far(a) - far(b))) for (const wind of o.moves ? [0, 1, -1] : [0]) this.jobs.push(ahead(() => void o.draw(wind)));
  }
  private work(): void {
    const until = performance.now() + 8;
    do { const job = this.jobs.shift(); if (!job) return; job(); } while (this.jobs.length > 0 && performance.now() < until);
    if (this.jobs.length > 0) return;
    // Someone may have looked elsewhere meanwhile: the land they see now must be ready too.
    const missing = this.landInView().filter(([away, x, y]) => away === 0 && !this.painted.has(this.landName(x, y, this.goal)));
    if (missing.length > 0) this.jobs = missing.map(([, x, y]) => () => void this.pics.in(this.goal, () => this.paintChunk(x, y))); else this.changeOver();
  }
  private changeOver(): void {
    this.pics.season = this.goal;
    for (const [at, image] of this.chunks) {
      const [x, y] = at.split(',').map(Number) as [number, number], name = this.landName(x, y, this.goal);
      if (this.painted.has(name)) image.setTexture(name); else { image.destroy(); this.chunks.delete(at); }
    }
    for (const name of [...this.painted]) if ((name.split('~')[1] ?? 'summer') !== this.goal) { this.pics.drop(name); this.painted.delete(name); }
    for (const o of this.things.values()) { o.image.setTexture(o.draw(this.wind)); this.dress(o); }
    this.setTime(this.tick);
  }
  /** Flowers are gone in winter. */
  private dress(o: Standing): void { if (o.bare) for (const i of [o.image, ...o.parts]) (i as Image).setVisible(this.pics.season !== 'winter'); }

  /** Something has struck the town. Its traces stay for a day. */
  strike(kind: Disaster['kind'], tick: number): void {
    this.scars.push({ kind, tick });
    if (kind === 'quake' && !calm.matches) this.cameras.main.shake(700, 0.004);
    if (this.last) this.setThings(this.last);
  }

  /** Puts the lights out where nobody needs them. Goes by the clock too, so it is looked at whenever that moves on. */
  private darken(): void {
    const dark = new Set([...unlit(hoursOf(this.tick), (this.last ?? this.world)?.buildings.map(b => b.id) ?? [], [...this.movers.values()].flatMap(m => m.view ?? []))].map(b => `building-${b}`));
    if (dark.size !== this.dark.size || [...dark].some(d => !this.dark.has(d))) { this.dark = dark; document.body.dataset.dark = [...dark].map(d => d.replace('building-', '')).join(' '); this.setLight(); }
  }
  setTime(tick: number): void {
    const before = this.light.sky;
    this.tick = tick;
    this.darken();
    this.light = lightAt(hoursOf(tick), hazeOf(this.weather, this.pics.season), cloudOf(this.weather));
    this.sky?.setFillStyle(this.light.sky);
    if (this.light.sky !== before) for (const i of [...[...this.things.values()].flatMap(o => [o.image, ...(o.parts.filter(p => p.getData('wares')) as Image[])]), ...this.turning, ...this.pets.map(p => p.sprite)]) this.shine(i);
    this.setLight();
    this.shadows?.set(this.light.sun, cloudOf(this.weather).shadows);
    // Whatever stands in the shade of a house is dimmer.
    for (const o of this.things.values()) if (!o.block && !o.image.getData('flat')) this.dim(o.image, o.image.x, o.image.y - 6, true);
  }

  /** Ground that is set aside. */
  setAreas(areas: AreaView[]): void { const now = JSON.stringify(areas.map(a => [a.use, a.x, a.y, a.w, a.h])); if (now === this.shownAreas) return; this.shownAreas = now; this.areas = areas; if (this.last) this.setThings(this.last); }
  /** The names of those, as big on the screen from near as from afar. */
  private signs: Phaser.GameObjects.Text[] = [];
  private outlines: Phaser.GameObjects.Rectangle[] = [];
  private areas: AreaView[] = [];
  private shownAreas = '[]';

  /** Takes away the flowers that grew where somebody has dug. */
  private weed(at: Pos): void {
    const [l, top] = spot(at.x - 0.6, at.y - 0.4), [r, low] = spot(at.x + 3.6, at.y + 2.5);
    for (const [id, o] of [...this.things]) if (id.startsWith('decor-') && o.image.x > l && o.image.x < r && o.image.y > top && o.image.y < low) { this.clear(o); this.things.delete(id); }
  }
  setThings(t: Pick<Things, 'nodes' | 'buildings' | 'piles' | 'road'>): void {
    const w = this.world;
    if (!w) return;
    const seen = new Set<string>();
    this.last = t;
    this.placeBlocks(t);
    this.scars = this.scars.filter(d => this.tick - d.tick < TICKS_PER_DAY);
    for (const f of this.fires) for (const i of [f.flame, f.glow, f.smoke]) i.destroy();
    this.fires = [];
    for (const { kind, tick } of this.scars) for (const m of marksOf(kind, { ...w, ...t })) {
      if (kind === 'wildfire' && burning(this.tick - tick, this.weather)) this.kindle(m, tick);
      const id = `mark-${kind}-${m.x}-${m.y}`; seen.add(id);
      this.stand(id, m.x, m.y, () => this.pics.mark(kind, m.v), { flat: kind !== 'blight', shade: false })?.image.setAlpha(kind === 'blight' ? 1 : 0.8);
    }
    for (const n of t.nodes) {
      const part = n.amount <= 0 ? 0 : n.amount < 4 ? 1 : 2, seed = seedOf(n.id), id = `node-${n.id}`;
      if (n.kind === 'field') {
        // A field spreads over its neighbours, a tile at a time so that people can stand among the wheat.
        for (let j = 0; j < 2; j++) for (let i = -2; i < 3; i++) { const at = `${id}-${i}-${j}`, v = seed + i * 3 + j; if (n.tilled === 'dug') continue; seen.add(at); if (n.tilled) { this.stand(at, n.pos.x + i + 0.5, n.pos.y + j + 0.5, () => this.pics.pegged(i, j), { foot: 4, note: 'grass', shade: false }); continue; } this.stand(at, n.pos.x + i + 0.5, n.pos.y + j + 0.5, wind => this.pics.node('field', part, Math.abs(v), wind), { foot: 18, moves: part > 0, note: String(part), shade: false }); }
        continue;
      }
      seen.add(id);
      // Trees and rocks stand a little off the middle of their tile, so that they never look planted in rows.
      const loose = n.kind !== 'fishing_spot', dx = loose ? (hash(n.pos.x, n.pos.y, 5) - 0.5) * 0.9 : 0, dy = loose ? (hash(n.pos.x, n.pos.y, 6) - 0.5) * 0.9 : 0;
      this.stand(id, n.pos.x + 0.5 + dx, n.pos.y + 0.5 + dy, wind => this.pics.node(n.kind, part, seed, wind, own(w.looks.nodes, n.kind)),
        { flat: n.kind === 'fishing_spot', moves: ['tree', 'herb_patch', 'fishing_spot'].includes(n.kind) && !(n.kind === 'tree' && part === 0), tall: n.kind === 'tree', note: String(part), foot: n.kind === 'rock' || n.kind === 'ore_vein' ? 7 : 3 });
    }
    for (const b of t.buildings) {
      const asked = own(w.sizes, b.kind)?.look, /* A stall has no upstairs. A house with a floor above, or with one begun, stays a house in those colours. */ look = asked?.shape === 'stall' && b.kind === 'house' && (b.grade || b.works) ? { ...asked, shape: 'cottage' as const } : asked, d = { ...sizeOf(w.sizes, b), look }, id = `building-${b.id}`, broken = b.condition <= 0, block = this.blocks.find(k => k.x === b.pos.x && k.y === b.pos.y)!;
      seen.add(id);
      const bed = `garden-${b.id}`; if (b.garden) { const { at, step } = b.garden, v = Math.floor(hash(b.pos.x, b.pos.y, 110) * 4) + (4 - step) * 4; seen.add(bed); if (!this.things.has(bed)) this.weed(at); this.stand(bed, at.x + 1.5, at.y + 1, () => this.pics.decor('garden', v, 0), { flat: true }); }
      if (b.snowman) { const { at, step } = b.snowman, name = `snowman-${b.id}`, v = Math.floor(hash(at.x, at.y, 57) * 12) * 4 + step; seen.add(name); this.stand(name, at.x + 0.5, at.y + 0.5, () => this.pics.decor('snowman', v, 0), { note: String(step) }); }
      const trade = b.kind === 'house' ? w.characters.find(c => c.id === b.ownerId)?.job : undefined;
      // Where people begin with a hut, a fire at home burns only as long as there is a log on it.
      const lit = !['house', 'hut'].includes(b.kind) || !own(w.sizes, 'hut') || b.fire !== undefined;
      // What has grown keeps the looks it had.
      const style = (b.first ?? b.pos).x * 7 + (b.first ?? b.pos).y * 3;
      const floors = b.grade === undefined ? undefined : b.grade > 0 ? 2 as const : 1 as const, step = b.site?.step, pile = stockOf(b.site?.has ?? {}), draw = (): string => step !== undefined ? this.pics.site(b.kind, d.w, d.h, step, pile, style, d.look, trade, floors) : this.pics.building(b.kind, d.w, d.h, style, d.look, trade, lit, floors, b.works), { base, smoke, sails, door, slots, keeper } = (draw(), extraOf(draw())), goods = step === undefined && (!broken || b.kind === 'market') ? (b.stock ?? []).slice(0, slots?.length ?? 0) : [];
      const o = this.stand(id, b.pos.x + d.w / 2, b.pos.y + d.h / 2, draw, { tall: true, note: `${broken} ${step} ${b.grade} ${b.works} ${pile.stone} ${pile.wood} ${lit} ${b.sale?.wares} ${b.sale?.open} ${goods.map(g => `${g.item}${heap(g.qty)}`)}`, base, depth: block.depth });
      // The inside changes while the outside stays as it is: a new chair, or a clock that fell to pieces.
      const here = this.things.get(id); if (here && step === undefined && !broken && b.kind !== 'market' && b.kind !== 'well' && d.look?.shape !== 'stall') here.within = night => this.pics.room(b.kind, d.w, d.h, style, d.look, trade, night, piecesOf(b), lit, floors);
      // What they planted before the house, along its front.
      const front = b.flowers && here && step === undefined && !broken ? extraOf(draw()).front : undefined;
      if (front) clumpsAt(front.w / TW, front.door / TW, b.flowers!.n).forEach((at, i) => {
        const k = (at * TW) / front.w, l = here!.image.x - here!.image.width / 2, top = here!.image.y - here!.image.height, name = `flowers-${b.id}-${i}`; seen.add(name);
        this.stand(name, (l + front.from[0] + (front.to[0] - front.from[0]) * k) / TW, (top + front.from[1] + (front.to[1] - front.from[1]) * k) / TH, wind => this.pics.decor('flowers', posyOf(b.id, i), wind), { moves: true, depth: block.depth + 0.012 + i / 1000 });
      });
      if (!o) continue;
      if (step !== undefined) continue;
      const x = o.image.x - o.image.width / 2, y = o.image.y - o.image.height;
      // The fire is out of doors, and burns before a hut in ruins as well.
      if (b.kind === 'hut' && smoke) {
        o.ring = { x: x + smoke[0], y: y + smoke[1] + 11 };
        if (lit) { const flame = this.add.image(o.ring.x, o.ring.y, this.pics.flames(0)).setOrigin(0.5, 1).setDepth(o.image.depth + 0.02), glow = this.add.image(o.ring.x, o.ring.y - 8, this.pics.glow()).setDepth(DEPTH.glow).setBlendMode(Phaser.BlendModes.ADD).setScale(0.34), pool = this.pool(o.ring.x, o.ring.y, 1.7).setAlpha(this.light.lamps * 0.6).setData('strength', 0.6).setData('of', 'fire'); this.hearths.push({ flame, glow, seed: b.pos.x * 97 + b.pos.y * 31 }); this.lamps.push(pool); o.parts.push(flame, glow, pool); this.sources.add({ of: id, x: o.ring.x, y: o.ring.y, strength: 0.9, burns: true }); }
      }
      // In a settled town a market sells on, however worn it is.
      if (broken) { this.shine(o.image, 0x8f86a0); if (!goods.length) continue; }
      if (b.kind !== 'market' && b.kind !== 'well' && d.look?.shape !== 'stall') o.cold = !lit;
      if (sails) { const s = this.add.image(x + sails[0], y + sails[1], this.pics.sails(0)).setDepth(o.image.depth + 0.02); this.shine(s); this.turning.push(s); o.parts.push(s); }
      if (smoke && lit) for (let i = 0; i < 5; i++) { const s = this.add.image(0, 0, this.pics.puff()).setDepth(o.image.depth + 0.03); this.smoke.push({ image: s, x: x + smoke[0], y: y + smoke[1], at: i / 5 + hash(b.pos.x, i, 3) * 0.1 }); o.parts.push(s); }
      // On the counters lies what is for sale, each kind in a crate of its own, and nothing else.
      goods.forEach((g, n) => { for (let k = heap(g.qty) - 1; k >= 0; k--) { const [gx, gy] = slots![n]![k]!, pic = this.add.image(Math.round(x + gx), Math.round(y + gy), this.pics.parcel(g.item)).setOrigin(0.5, 1).setScale(0.85).setDepth(o.image.depth + 0.02 - k / 1000).setData('wares', true); this.shine(pic); o.parts.push(pic); } });
      if (keeper && step === undefined) { const posts = this.add.image(x, y, `${o.image.texture.key}-before`).setOrigin(0).setDepth(o.image.depth + 0.01).setData('wares', true); this.shine(posts, broken ? 0x8f86a0 : 0xffffff); o.parts.push(posts); }
      if (b.sale) {
        const sx = Math.round((b.pos.x + d.w - 0.4) * TW), sy = Math.round((b.pos.y + d.h + 0.35) * TH), board = this.add.image(sx, sy, this.pics.saleSign(b.sale.open)).setOrigin(0.5, 1).setDepth(o.image.depth + 0.04), ware = this.add.image(sx - 2, sy - 19, this.pics.parcel(b.sale.wares)).setDepth(o.image.depth + 0.05).setAlpha(b.sale.open ? 1 : 0.55); for (const p of [board, ware]) p.setData('stays', true); o.parts.push(board, ware);
      }
      if (!door) continue;
      // Light falls out of the door onto the ground before it.
      if (b.kind !== 'hut') { const dx = Math.round(x + door[0]), dy = Math.round(y + door[1]), spill = this.pool(dx - 6, dy + 8, 1.15).setAlpha(0).setData('strength', 0.5).setData('of', id); this.lamps.push(spill); o.parts.push(spill); this.sources.add({ of: id, x: dx, y: dy - 4, strength: 0.6 }); }
      const street = this.toStreet(Math.floor((x + door[0]) / TW), b.pos.y + d.h), long = Math.round((b.pos.y + d.h + street) * TH - y - door[1]);
      if (street && long > 8) { const p = this.add.image(x + door[0], y + door[1], this.pics.slabs(long)).setOrigin(0.5, 0).setDepth(DEPTH.shadow - 0.5).setData('stays', true); o.parts.push(p); }
    }
    if (t.road) {
      const all = new Set([...t.road.laid, ...t.road.coming, ...(t.road.worn ?? [])]), width = w.width;
      const lay = (i: number, laid: boolean | 'worn', n: number): void => {
        const x = i % width, y = Math.floor(i / width), open = [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([dx, dy]) => !all.has((y + dy!) * width + x + dx!)), id = `road-${i}`, v = (x * 7 + y * 3) % 4;
        seen.add(id); this.stand(id, x + 0.5, y + 0.5, () => (laid ? this.pics.paving(v, open, laid === 'worn') : this.pics.roadbed(v, open, n % 2 === 0)), { flat: true, note: `${laid}` })?.image.setDepth(DEPTH.shadow - 0.55);
      };
      t.road.laid.forEach((i, n) => lay(i, true, n)); t.road.coming.forEach((i, n) => lay(i, false, n)); t.road.worn?.forEach((i, n) => lay(i, 'worn', n));
    }
    for (const a of this.areas) {
      const right = a.x + a.w, low = a.y + a.h, edge: [number, number, boolean][] = [];
      for (const [x, y] of [[a.x, a.y], [right, a.y], [a.x, low], [right, low]] as const) edge.push([x, y, true]);
      for (let x = a.x + 2; x < right - 1; x += 2) edge.push([x, a.y, false], [x, low, false]);
      for (let y = a.y + 2; y < low - 1; y += 2) edge.push([a.x, y, false], [right, y, false]);
      // The whole of it, faintly, so that its size can be told from afar.
      const whole = `area-${a.use}`; seen.add(whole); const o = this.stand(whole, a.x, low, () => this.pics.post(a.use, true), { shade: false, note: `${a.w} ${a.h}` });
      if (o) {
        // One name for each, however its posts change or whatever lies under them.
        const sign = this.add.text(o.image.x, o.image.y + 2, capital(AREA_NAMES[a.use].replace('the town ', '')), { fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: '12px', color: '#fff3d6', backgroundColor: '#5a3a2ee6', padding: { x: 5, y: 2 } }).setOrigin(0.3, 0).setResolution(2).setDepth(DEPTH.label - 1);
        sign.setName(a.use).setData('y', sign.y); this.signs.push(sign); o.parts.push(sign); o.image.setVisible(false);
        // Near by, the posts are enough.
        const line = this.add.rectangle(a.x * TW, a.y * TH, a.w * TW, a.h * TH, AREA_COLOURS[a.use], 0.1).setOrigin(0).setStrokeStyle(5, AREA_COLOURS[a.use], 0.75).setDepth(DEPTH.shadow - 0.6); const under = this.add.rectangle(line.x, line.y, line.width, line.height).setOrigin(0).setStrokeStyle(11, 0x3a2418, 0.45).setDepth(line.depth - 0.01); this.outlines.push(under, line); o.parts.push(under, line);
      }
      for (const [x, y, tall] of edge) {
        const id = `area-${a.use}-${x}-${y}`; if (w.terrain[Math.min(y, w.height - 1) * w.width + Math.min(x, w.width - 1)] === 'water') continue;
        seen.add(id); this.stand(id, x, y, () => this.pics.post(a.use, tall), { shade: tall, note: `${tall}` });
      }
    }
    t.piles.forEach((p: Pile, i) => { const id = `pile-${i}-${p.pos.x}-${p.pos.y}`; seen.add(id); this.stand(id, p.pos.x + 0.5, p.pos.y + 0.5, () => this.pics.pile(), {}); });
    for (const [id, o] of this.things) if (!id.startsWith('decor') && !seen.has(id)) { this.clear(o); this.things.delete(id); }
    this.setLight();
  }
  /** Gives something standing the color of the light, over any tint of its own. */
  /** Notes how much shade somebody or something stands in. */
  private dim(i: Image, x: number, y: number, atOnce = false): void { const now = this.shadows?.shaded(x, y) ?? 0, was = (i.getData('dim') as number | undefined) ?? 0; if (Math.abs(now - was) > 0.02) { i.setData('dim', was + (now - was) * 0.2); if (atOnce || Math.abs(now - was) < 0.05) i.setData('dim', now); this.shine(i); } }
  private shine(i: Image, own = (i.getData('own') as number | undefined) ?? 0xffffff): void {
    // What lies flat is under the evening sky already.
    const sky = i.getData('flat') ? 0xffffff : this.light.sky, dim = 1 - ((i.getData('dim') as number | undefined) ?? 0) * 0.62, part = (n: number): number => Math.round((((own >> n) & 255) * ((sky >> n) & 255) * (n === 0 ? (1 + dim) / 2 : dim)) / 255) << n;
    i.setData('own', own).setTint(part(16) | part(8) | part(0));
  }
  private placeBlocks(t: Pick<Things, 'buildings' | 'road'>): void {
    this.blocks = t.buildings.map(b => { const d = sizeOf(this.world!.sizes, b); return { ...b.pos, w: d.w, h: d.h, depth: DEPTH.standing + (b.pos.y + d.h / 2) * TH }; });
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
    // A trodden way that begins beside the steps is enough.
    if ([-1, 1].some(d => w.terrain[y * w.width + x + d] === 'path')) return 0;
    for (let n = 0; n < 7; n++) { const t = w.terrain[(y + n) * w.width + x]; if (t === 'path') return n; if (t !== 'grass') return 0; }
    return 0;
  }
  private setLight(): void { if (this.world) for (const l of this.lamps) l.setAlpha(this.light.lamps * (l.getData('strength') as number)).setVisible(this.light.lamps > 0.01 && !this.dark.has(l.getData('of') as string) && !this.opened.has(l.getData('of') as string)); }

  /**
   * Puts up a picture with its shadow and lights. Does nothing, and returns undefined, if it is there already.
   * `foot` is how far above its lower edge a picture meets the ground, or `base` gives the exact point.
   */
  private stand(id: string, x: number, y: number, draw: (wind: number) => string, o: { flat?: boolean; moves?: boolean; tall?: boolean; note?: string; shade?: boolean; foot?: number; base?: [number, number]; depth?: number; bare?: boolean }): Standing | undefined {
    // The season is no reason to put something up anew: `changeOver` gives it its new picture.
    const name = draw(0), key = `${name.replace(/~.*/, '')} ${x} ${y} ${o.note ?? ''}`, old = this.things.get(id);
    if (old?.key === key) return undefined;
    if (old) this.clear(old);
    const [sx, sy] = spot(x, y).map(Math.round), depth = o.depth ?? this.depthAt(x, y), foot = o.foot ?? 3, image = this.add.image(sx, sy, name).setOrigin(0.5, 1).setDepth(o.flat ? 0 : depth).setData('flat', !!o.flat), parts: Phaser.GameObjects.GameObject[] = [];
    if (o.base) image.setPosition(sx - o.base[0] + image.width / 2, sy - o.base[1] + image.height); else image.y += o.flat ? image.height / 2 : foot;
    const left = image.x - image.width / 2, top = image.y - image.height;
    const solid = o.base ? extraOf(name).solid : undefined, block = solid ? this.shadows!.block(solid, sx, sy, image) : undefined, caster = !o.base && !o.flat && o.shade !== false ? this.shadows!.cast(image, foot) : undefined;
    this.shine(image);
    const halos = lights.get(name);
    let glow: Image | undefined;
    if (halos) {
      const lamp = id.startsWith('decor'), shine = this.add.image(left, top, `glow-${name}`).setOrigin(0).setDepth(depth + 0.01), on = (l: Image, strength: number): void => { l.setData('strength', strength).setData('of', id).setAlpha(this.light.lamps * strength); this.lamps.push(l); parts.push(l); };
      on(shine, 0.95); glow = shine;
      if (lamp) { this.sources.add({ of: id, x: sx, y: sy, strength: 1 }); on(this.pool(sx, sy, 2.6), 0.62); }
      for (const [hx, hy, small] of halos) on(this.add.image(left + hx, top + hy + (lamp ? 14 : 4), this.pics.glow()).setDepth(DEPTH.glow).setBlendMode(Phaser.BlendModes.ADD).setScale(lamp ? 0.95 : small ? 0.42 : 0.38), lamp ? 0.8 : 0.42);
    }
    const made: Standing = { key, image, parts, tall: !!o.tall, draw, moves: !!o.moves, bare: !!o.bare, ...(glow ? { glow } : {}), ...(block ? { block } : {}), ...(caster ? { caster } : {}) };
    this.dress(made);
    this.things.set(id, made);
    return made;
  }
  /** Light lying on the ground. */
  private pool(x: number, y: number, size: number): Image { return this.add.image(x, y, this.pics.glow()).setDepth(DEPTH.sky + 0.5).setBlendMode(Phaser.BlendModes.ADD).setScale(size, size * 0.52); }
  private clear(o: Standing): void {
    const gone = new Set<unknown>(o.parts); this.signs = this.signs.filter(l => !gone.has(l)); this.outlines = this.outlines.filter(l => !gone.has(l));
    this.lamps = this.lamps.filter(l => !gone.has(l)); this.turning = this.turning.filter(l => !gone.has(l)); this.smoke = this.smoke.filter(l => !gone.has(l.image)); this.hearths = this.hearths.filter(l => !gone.has(l.flame));
    for (const p of o.parts) p.destroy();
    if (o.block) this.shadows?.drop(o.block); if (o.caster) this.shadows?.drop(o.caster);
    for (const [id, x] of this.things) if (x === o) for (const s of this.sources) if (s.of === id) this.sources.delete(s);
    o.image.destroy();
  }

  private addPets(w: World): void {
    w.buildings.filter(b => b.kind === 'house').slice(0, 7).forEach((b, i) => {
      const d = sizeOf(w.sizes, b), home = { x: b.pos.x + d.w / 2, y: b.pos.y + d.h + 1 };
      for (let n = 0; n < (i % 3 === 0 ? 3 : i % 3 === 1 ? 1 : 0); n++) this.pets.push({ sprite: this.add.image(0, 0, this.pics.chicken(0)).setOrigin(0.5, 1).setScale(BODY), at: { x: home.x + n * 0.6 - 0.6, y: home.y }, home, to: home, wait: n * 900 });
      if (i % 3 === 2) { const at = { x: home.x + 1.6, y: home.y - 0.5 }, [x, y] = spot(at.x, at.y); this.pets.push({ sprite: this.add.image(x, y, this.pics.cat(0)).setOrigin(0.5, 1).setScale(BODY).setDepth(this.depthAt(at.x, at.y)), at, home, to: home, wait: Infinity, house: b.id }); }
    });
    for (const p of this.pets) this.shine(p.sprite);
  }

  move(characters: CharacterView[], creatures: Creature[]): void {
    // A house shows what its owner lives by. The town may be watched for weeks, and they may live by something else by then.
    const w = this.world; let moved = false; if (w) for (const c of characters) { const i = w.characters.findIndex(x => x.id === c.id), was = w.characters[i]; if (!was) w.characters.push(c); else if (was.job !== c.job) w.characters[i] = c; else continue; moved ||= (this.last ?? w).buildings.some(b => b.ownerId === c.id); }
    if (moved) this.setThings(this.last ?? w!);
    for (const c of characters) this.place(c.id, c.pos, c);
    for (const a of creatures) { this.place(a.id, a.pos, undefined, a.species); const m = this.movers.get(a.id); if (m) { m.mood = a.mood; m.food0 = a.food; } }
  }

  private lookOf(species: string): Look | undefined { return this.world && own(this.world.looks.species, species); }

  private place(id: Id, pos: Pos, view?: CharacterView, species?: string): void {
    const now = this.time.now, to = { x: pos.x + 0.5, y: pos.y + 0.5 };
    let m = this.movers.get(id);
    if (!m) {
      const sprite = this.add.image(0, 0, view ? this.pics.person(view, 'down', { kind: 'still' }) : this.pics.creature(species!, 0, this.lookOf(species!)));
      sprite.setOrigin(0.5, view ? FOOT.y / sprite.height : 0.95).setScale(BODY);
      const shade = this.add.image(0, 0, this.pics.blob()).setDepth(DEPTH.shadow + 0.5).setAlpha(SHADOW).setScale(BODY);
      m = { sprite, shade, at: to, from: to, to, start: now, ms: 1, moved: now, seed: seedOf(id), ...(species ? { species } : {}) };
      if (view) {
        sprite.setData('id', id).setInteractive({ hitArea: new Phaser.Geom.Rectangle(20, 12, 48, 74), hitAreaCallback: Phaser.Geom.Rectangle.Contains, useHandCursor: true });
        m.label = this.add.text(0, 0, view.name, { fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: '12px', color: '#3b2436', backgroundColor: '#fff3d6e6', padding: { x: 5, y: 2 } })
          .setOrigin(0.5, 1).setResolution(2).setDepth(DEPTH.label);
      }
      this.movers.set(id, m);
    } else if (m.to.x !== to.x || m.to.y !== to.y) {
      // Takes as long as the last step did, so walking looks even at any speed the rules set.
      if (m.out || m.trail) { const t = (m.trail ??= { way: [], at: now }); t.way.push(spot(m.at.x, m.at.y)); t.more = (t.more ?? 0) + 1; }
      m.from = m.at; m.to = to; m.start = now;
      m.ms = Math.abs(to.x - m.from.x) + Math.abs(to.y - m.from.y) > 3 ? 1 : Phaser.Math.Clamp(now - m.moved, 180, 1000);
      m.moved = now;
    }
    if (view) m.view = view;
  }

  /** The fire they cooked on in the open goes out, and its light with it. */
  private snuff(m: Mover): void { m.twigs?.destroy(); delete m.twigs; if (m.heat) { m.heat.pool.destroy(); this.sources.delete(m.heat.source); delete m.heat; } }
  /** Takes someone who has left out of the picture. */
  remove(id: Id): void {
    const m = this.movers.get(id);
    if (!m) return;
    // The last arrow has to reach it first, and its own last leap to end.
    const now = this.time.now; if (m.species && !calm.matches && m.falls === undefined) { const struck = m.struck ? LEAP_MS - (now - m.struck.at) : 0; m.falls = now + Math.max(ARROW, struck); m.shade.setVisible(false); return; }
    if (m.species && !calm.matches) this.tweens.add({ targets: m.sprite, alpha: 0, angle: m.sprite.flipX ? -80 : 80, duration: 700, ease: 'Quad.in', onComplete: () => m.sprite.destroy() }); else m.sprite.destroy();
    m.shade.destroy(); m.label?.destroy(); m.feather?.destroy(); m.bubble?.destroy(); m.food?.destroy(); m.piece?.destroy(); this.snuff(m); m.hole?.destroy(); m.arrow?.destroy(); m.line?.destroy(); m.float?.destroy(); m.pins?.destroy(); m.ball?.destroy(); m.breath?.forEach(c => c.destroy()); m.pebble?.destroy(); m.posy?.destroy(); m.drops?.forEach(c => c.destroy()); m.rings?.forEach(c => c.destroy()); m.chips?.forEach(c => c.destroy());
    this.movers.delete(id);
  }

  /** The shot that settles the hunt: it flies all the way, whether it hits or goes over it. One that is in the air already flies on. */
  loose(who: Id, beast: Id, hit: boolean): void {
    const m = this.movers.get(who), at = this.movers.get(beast)?.sprite; if (!m?.bowed || calm.matches) return;
    const now = this.time.now, shot = ((now + m.seed % 4000) % (SHOT * 4)) / SHOT - 2, aim = at ? { x: at.x, y: at.y - 14 - (hit ? 0 : 16) } : m.bowed.aim; m.loosed = { at: shot >= 0 && shot < 0.6 ? now - shot * SHOT : now, job: { ...m.bowed, aim } };
  }
  /** The beast leaps at whoever it has wounded. In what was recorded long ago only its kind is known: there it is the nearest. */
  pounce(who: Id, species: string, id?: Id): void {
    const m = this.movers.get(who); let beast = id ? this.movers.get(id) : undefined, near = 5;
    if (!m) return;
    if (!id) for (const o of this.movers.values()) if (o.species === species) { const d = Math.hypot(o.at.x - m.at.x, o.at.y - m.at.y); if (d < near) { near = d; beast = o; } }
    const at = this.time.now, away = beast && beast.at.x > m.at.x ? -1 : 1;
    m.struck = { at, x: 0, y: 0, away };
    if (beast) { const [bx, by] = spot(beast.at.x, beast.at.y), [mx, my] = spot(m.at.x, m.at.y); beast.struck = { at, x: mx - bx, y: my - by, away }; }
  }
  /** Turns two people to each other for a moment. */
  talk(a: Id, b: Id): void { for (const [who, to] of [[a, b], [b, a]] as const) { const m = this.movers.get(who); if (m) { m.gaze = { id: to, until: this.time.now + GAZE }; m.sign = { kind: 'talk', with: to, until: this.time.now + GAZE }; } } }
  /** A sign over the two who made a deal, but only where they are really at it: at that counter, or beside each other. Whoever only owned the goods has none. */
  deal(a: Id | undefined, b: Id | undefined, shop = '', keeper?: Id): void {
    const stalls = (this.last ?? this.world)?.buildings.filter(x => (shop ? x.id === shop : x.kind === 'market') && !x.site) ?? [], at = (m: Mover): boolean => stalls.some(x => { const d = sizeOf(this.world!.sizes, x); return m.to.x >= x.pos.x - 2 && m.to.y >= x.pos.y - 2 && m.to.x < x.pos.x + d.w + 2 && m.to.y < x.pos.y + d.h + 2; });
    for (const [who, to] of [[keeper ?? a, b], [b, keeper ?? a]] as const) { const m = who ? this.movers.get(who) : undefined; if (m && (at(m) || this.beside(m, to))) m.sign = { kind: 'trade', until: this.time.now + SHAKEN }; }
  }
  private beside(m: Mover, id: Id | undefined): boolean { const o = id ? this.movers.get(id) : undefined; return !!o && m.view?.status === 'awake' && o.view?.status === 'awake' && Math.abs(o.to.x - m.to.x) + Math.abs(o.to.y - m.to.y) <= 3; }
  private overheads = '';
  private drawSign(m: Mover, v: CharacterView, x: number, y: number, now: number, zoom: number): void {
    // While they are still at it, and for a moment after. Whoever walks off has stopped talking.
    if (m.sign?.kind === 'talk' && !this.beside(m, m.sign.with)) delete m.sign;
    const said = this.beside(m, v.talks), kind: Sign | null = v.status !== 'awake' || !m.sprite.visible ? null : v.plays ? 'tune' : m.sign && now < m.sign.until ? m.sign.kind : said ? 'talk' : null;
    if (m.sign && now >= m.sign.until) delete m.sign;
    if (!kind) { m.bubble?.destroy(); delete m.bubble; delete m.shown; return; }
    m.bubble ??= this.add.image(0, 0, this.pics.sign(kind, 0)).setOrigin(0.5, 1).setDepth(DEPTH.label + 1); m.shown = kind;
    m.bubble.setTexture(this.pics.sign(kind, calm.matches || kind === 'trade' ? 0 : kind === 'tune' ? Math.floor(now / 520) % 2 : Math.floor(now / 260) % 4)).setPosition(Math.round(x), Math.round(y - 2 / zoom)).setScale((zoom >= 1 ? 3 : 2) / zoom);
  }

  /** Whoever has moved the picture is left where they are, until they ask for somebody. */
  follow(id: Id | null, asked = false): void { this.followed = id; if (asked || this.controlled) this.dragged = false; }
  setClose(close: boolean): void { this.close = close; this.dragged = false; this.level = null; this.eye = null; this.glide = null; this.fit(); }
  /** Whether the picture is somewhere else than on the person followed. */
  get adrift(): boolean { return !!this.followed && (this.dragged || this.whole || this.size < 1); }
  /** How large things are drawn, in points of the page. */
  private get size(): number { return (this.glide?.to ?? this.cameras.main.zoom) / this.density; }
  private looksAt(): Pos { const c = this.cameras.main; return { x: c.scrollX + c.width / 2, y: c.scrollY + c.height / 2 }; }
  /** How large the picture is when it opens on somebody. */
  private near(width: number, height: number): number { return Math.max(1, Math.round(Math.max(width, height * 0.8) / (TILES_ACROSS * TW))); }
  /** The smallest the picture may be: where the whole town fits, if it does. */
  private least(width: number, height: number, dots: number): number { const all = this.world && fitTown(this.houses(this.world), width * dots, height * dots, [], dots > 1); return this.controlled ? 1 : all ? Math.min(1, all.zoom / dots) : 0.5; }
  /** Told how large the picture is now, and whether it can come nearer or go farther. */
  zoomed: (size: number, nearer: boolean, farther: boolean) => void = () => {};
  /** One step nearer or farther, with what is under this point of the page staying there. */
  zoom(up: boolean, at?: Pos): void {
    if (!this.world || !this.started) return;
    const box = this.game.canvas.getBoundingClientRect(), wide = box.width, high = box.height, dots = densityFor(this.houses(this.world), wide, high, devicePixelRatio);
    const all = fitTown(this.houses(this.world), wide * dots, high * dots, [], dots > 1), least = this.least(wide, high, dots), was = this.size, is = nextZoom(was, up, least, this.near(wide, high));
    if (Math.abs(is - was) < 0.01) return;
    if (!up && !this.controlled && all && is === least) { this.close = false; this.dragged = false; this.level = null; this.eye = null; this.glide = null; return this.fit(); }
    // Whoever is followed stays in the middle. Coming down from above, one goes where one points.
    const held = !!this.followed && !this.dragged && !this.whole, off = held || !at ? { x: 0, y: 0 } : { x: at.x - box.x - wide / 2, y: at.y - box.y - high / 2 }, eye = this.looksAt(), dense = this.density;
    if (!held) this.dragged = true;
    this.close = true; this.level = is; this.eye = held ? null : keepUnder(eye, off, was, is);
    if (dense !== 1) return this.fit();
    this.frameUp(); if (calm.matches) return;
    this.glide = { from: was, to: is, at: this.time.now, eye, off }; this.gliding(this.time.now);
  }
  private gliding(now: number): void {
    const g = this.glide; if (!g) return; const k = Math.min(1, (now - g.at) / GLIDE), z = g.from * (g.to / g.from) ** k, cam = this.cameras.main; cam.setZoom(z);
    if (this.dragged) { const eye = keepUnder(g.eye, g.off, g.from, z); cam.centerOn(eye.x, eye.y); }
    if (k >= 1) { this.glide = null; if (this.dragged && this.eye) cam.centerOn(Math.round(this.eye.x), Math.round(this.eye.y)); }
  }
  get started(): boolean { return !!this.pics; }
  /** The room there is for the picture. Working it out from the picture itself would let it grow by a dot each time. */
  private frame: { width: number; height: number } | undefined;
  /** Fills this much of the page with the picture. */
  fit(width = this.frame?.width ?? this.scale.width / this.density, height = this.frame?.height ?? this.scale.height / this.density): void {
    this.frame = { width, height };
    this.density = this.close || !this.world ? 1 : densityFor(this.houses(this.world), width, height, devicePixelRatio);
    this.scale.setZoom(1 / this.density); this.scale.resize(Math.ceil(width * this.density), Math.ceil(height * this.density));
    // Phaser leaves the size it gave the canvas for the finer picture.
    if (this.density === 1 && this.game.canvas.style.width) { this.game.canvas.style.width = this.game.canvas.style.height = ''; this.scale.refresh(); }
  }
  /** The date and the buttons on top of the picture, in its dots. */
  private covers(): { x: number; y: number; w: number; h: number }[] {
    const o = this.game.canvas.getBoundingClientRect(), d = this.density;
    return [...document.querySelectorAll('#top > .box, #doors > .box')].map(e => e.getBoundingClientRect()).filter(r => r.width > 0).map(r => ({ x: (r.x - o.x) * d, y: (r.y - o.y) * d, w: r.width * d, h: r.height * d }));
  }
  private houses(w: World): { x: number; y: number; w: number; h: number }[] { return w.buildings.map(b => { const d = sizeOf(w.sizes, b); return { x: b.pos.x * TW, y: b.pos.y * TH, w: d.w * TW, h: d.h * TH }; }); }

  private whole = false;
  /** Whole-number zoom keeps the pixels square. */
  private frameUp(): void {
    const { width, height } = this.scale, cam = this.cameras.main;
    const close = this.near(width, height);
    const w = this.world, all = this.close || !w ? null : fitTown(this.houses(w), width, height, (this.last ?? w).nodes.filter(n => n.kind === 'field').map(n => ({ x: (n.pos.x - 2) * TW, y: n.pos.y * TH, w: 5 * TW, h: 2 * TH })), this.density > 1, this.covers());
    this.whole = !!all; document.body.toggleAttribute('data-whole', this.whole); cam.setZoom(this.close ? this.level ?? close : all ? all.zoom : width >= 900 ? 1 : 0.5); document.body.dataset.zoom = String(Math.round((cam.zoom / this.density) * 100) / 100);
    const size = cam.zoom / this.density, least = this.least(width / this.density, height / this.density, w ? densityFor(this.houses(w), width / this.density, height / this.density, devicePixelRatio) : 1); this.zoomed(size, nextZoom(size, true, least, this.near(width / this.density, height / this.density)) > size * 1.01, nextZoom(size, false, least) < size * 0.99);
    // Land that is not as high as the view stands in the middle of it, clear of the clock and the buttons.
    const high = w ? w.height * TH : 0, short = all && high < height / all.zoom;
    if (w) { const over = short ? Math.ceil((height / all.zoom - high) / 2) : 0; cam.setBounds(0, -over, w.width * TW, high + 2 * over); }
    if (all) cam.centerOn(Math.round(all.x), Math.round(short ? high / 2 : all.y));
    else if (this.dragged && this.eye) cam.centerOn(Math.round(this.eye.x), Math.round(this.eye.y));
    else if (!this.followed && this.world) cam.centerOn(...spot(this.world.width / 2, this.world.height / 2));
  }

  private landName(x: number, y: number, season: Season): string { return `land-${x}-${y}${season === 'summer' ? '' : `~${season}`}`; }
  private paintChunk(x: number, y: number): string {
    const name = this.pics.chunk(`land-${x}-${y}`, () => this.land!.chunk(x, y, this.pics.season));
    this.painted.add(name);
    return name;
  }
  /** The squares of land in view or close to it, nearest first, each with how far out of view it is. Land farther off waits until someone goes there. */
  private landInView(): [away: number, x: number, y: number][] {
    const w = this.world!, cam = this.cameras.main, W = cam.width / cam.zoom, H = cam.height / cam.zoom, mx = cam.scrollX + cam.width / 2, my = cam.scrollY + cam.height / 2, out: [number, number, number][] = [];
    for (let y = 0; y < Math.ceil((w.height * TH) / CHUNK); y++) for (let x = 0; x < Math.ceil((w.width * TW) / CHUNK); x++) {
      const away = Math.max(0, Math.abs((x + 0.5) * CHUNK - mx) - CHUNK / 2 - W / 2) + Math.max(0, Math.abs((y + 0.5) * CHUNK - my) - CHUNK / 2 - H / 2);
      if (away < CHUNK * 1.5) out.push([away, x, y]);
    }
    return out.sort((a, b) => a[0] - b[0]);
  }
  /** Paints the land in view first, then the rest a square at a time so that nothing stutters. */
  private paintLand(): void {
    const w = this.world;
    if (!w || this.chunks.size >= Math.ceil((w.width * TW) / CHUNK) * Math.ceil((w.height * TH) / CHUNK)) return;
    const until = performance.now() + 14;
    for (const [away, x, y] of this.landInView()) {
      if (this.chunks.has(`${x},${y}`)) continue;
      if (away > 0 && performance.now() > until) break;
      this.chunks.set(`${x},${y}`, this.add.image(x * CHUNK, y * CHUNK, this.paintChunk(x, y)).setOrigin(0).setDepth(DEPTH.land));
      if (away > 0) break;
    }
  }

  override update(now: number, delta: number): void {
    this.gliding(now);
    const cam = this.cameras.main, zoom = cam.zoom / this.density, still = calm.matches;
    this.openRooms(now, still);
    const out = [...this.movers].flatMap(([id, m]) => (m.view && !m.inside ? [{ id, x: m.to.x, y: m.to.y }] : [])), places = spread(out), ease = still ? 1 : Math.min(1, delta / 160);
    this.felling = besideTrees(this.felling, [...this.movers].flatMap(([id, m]) => (m.view?.felling && !m.inside ? [{ id, ...m.view.felling }] : [])));
    for (const [id, m] of this.movers) { const want = places.get(id) ?? 0, a = m.aside ?? want; m.aside = Math.abs(want - a) < 0.5 ? want : a + (want - a) * ease; this.drawMover(m, now, zoom); }
    const pieces = [...this.movers].filter(([, m]) => m.piece).map(([id]) => id).join(' '); if (pieces !== document.body.dataset.pieces) document.body.dataset.pieces = pieces;
    const chips = [...this.movers].filter(([, m]) => m.view?.felling && m.chips?.some(c => c.visible)).map(([id]) => id).join(' '); if (chips !== document.body.dataset.chips) document.body.dataset.chips = chips;
    const beside = [...this.movers].filter(([, m]) => m.in === 'tree').map(([id]) => id).join(' '); if (beside !== document.body.dataset.beside) document.body.dataset.beside = beside;
    const sides = [...this.felling].map(([id, p]) => `${id}:${p.side}:${p.n}`).sort().join(' '); if (sides !== document.body.dataset.sides) document.body.dataset.sides = sides;
    const cooking = [...this.movers].filter(([, m]) => m.in === 'fire').map(([id]) => id).join(' '); if (cooking !== document.body.dataset.cooking) document.body.dataset.cooking = cooking;
    this.clearNames(now, zoom, ease);
    const up = [...this.movers].flatMap(([id, m]) => (m.shown ? [`${m.shown}:${id}`] : [])).join(' '); if (up !== this.overheads) document.body.dataset.over = this.overheads = up;
    const who = this.followed ? this.movers.get(this.followed)?.sprite : undefined, target = this.dragged ? undefined : who, seen = who?.visible ? who : undefined;
    // With the whole town in view there is no need to move for anyone.
    if (target && !this.whole) cam.centerOn(Math.round(target.x), Math.round(target.y - 30));
    this.work();
    this.paintLand();
    const v = cam.worldView, wind = still ? 0 : WIND[Math.floor(now / 520) % 4], gust = wind !== this.wind;
    this.wind = wind;
    // Whoever is being followed can always be seen, even behind a tree and a roof.
    const before = new Map<Image, number>(); if (seen) for (const all of [this.things, this.opened]) for (const o of all.values()) { const i = o.image; if (i.visible && i.depth > seen.depth && (!('tall' in o) || o.tall)) before.set(i, this.hides(i, seen)); }
    const veil = veils(before);
    for (const o of this.things.values()) {
      const i = o.image, near = i.x + i.width > v.x && i.x - i.width < v.right && i.y > v.y && i.y - i.height < v.bottom;
      if (gust && o.moves && near) i.setTexture(o.draw(wind));
      // A room that is open can be seen as well.
      if (!o.tall) continue;
      i.setAlpha(near && i.visible && (veil.has(i) || this.inTheWay(i)) ? 0.42 : 1);
      o.glow?.setAlpha(i.alpha * this.light.lamps * 0.95);
      o.block?.face.setAlpha(i.alpha).setVisible(i.visible);
    }
    this.shadows?.draw(cam, [...[...this.movers.values()].flatMap(m => (m.sprite.visible && !m.inside && (!m.view || m.view.status === 'awake') ? [{ image: m.sprite, x: m.sprite.x, y: m.sprite.y }] : [])), ...this.pets.flatMap(p => (p.sprite.visible ? [{ image: p.sprite, x: p.sprite.x, y: p.sprite.y }] : []))], [...this.sources].filter(s => s.burns || (!this.dark.has(s.of) && !this.opened.has(s.of))), this.light.lamps);
    for (const o of this.opened.values()) o.image.setAlpha(veil.has(o.image) ? 0.42 : 1);
    this.drawFall(now, v, zoom, still);
    this.drawPassing(now); this.drawFires(now, still);
    if (still) return;
    this.waters.forEach((w, n) => w.setTilePosition(Math.floor(now / (n ? 260 : -420)), Math.floor(now / (n ? 700 : 900))));
    for (const s of this.turning) s.setTexture(this.pics.sails(now));
    for (const s of this.smoke) { const k = (now / 5200 + s.at) % 1; s.image.setPosition(Math.round(s.x + Math.sin(k * 5) * 3 + k * 14), Math.round(s.y - k * 46)).setScale(0.35 + k * 1.1).setAlpha((1 - k) * 0.5).setTint(this.light.sky); }
    this.drawPets(now, delta);
    this.drawMotes(now, v);
  }

  /** Whether it stands in front of a room that is open. Neither of them moves, so each pair of pictures is looked at once. */
  private inTheWay(i: Image): boolean {
    for (const { image: room } of this.opened.values()) {
      if (i.depth <= room.depth) continue;
      const key = `${i.x} ${i.y} ${i.texture.key} ${room.x} ${room.y} ${room.texture.key}`, old = i.getData('covers') as { key: string; is: boolean } | undefined;
      if (old?.key !== key) i.setData('covers', { key, is: covers(this.pane(i), this.pane(room)) });
      if ((i.getData('covers') as { is: boolean }).is) return true;
    }
    return false;
  }
  private pane(i: Image): Pane { return { x: i.x - i.width * i.originX, y: i.y - i.height * i.originY, w: i.width, h: i.height, solid: (x, y) => !!this.textures.getPixelAlpha(Math.floor(x), Math.floor(y), i.texture.key) }; }
  /** Which places on somebody a picture covers, a bit for each. */
  private hides(i: Image, who: Image): number {
    const x = Math.round(who.x - i.x + i.width * i.originX), y = Math.round(who.y - i.y + i.height * i.originY);
    if (x < -14 || y < 0 || x > i.width + 14 || y - 60 > i.height) return 0;
    // Reading a picture is slow, so it is done again only after one of them has moved.
    const key = `${x} ${y} ${i.texture.key}`, old = i.getData('hides') as { key: string; bits: number } | undefined;
    if (old?.key === key) return old.bits;
    let bits = 0;
    ([[0, -54], [0, -38], [0, -16], [-11, -38], [11, -38]] as const).forEach(([a, b], n) => { if (this.textures.getPixelAlpha(x + a, y + b, i.texture.key)) bits |= 1 << n; });
    i.setData('hides', { key, bits });
    return bits;
  }

  /** Tells the page, and its tests, which buildings are open. */
  /** Goods and coins on their way from one to the other. The way back starts when the goods are half there. */
  private passing: { of: Passing; at: number; image: Image }[] = [];
  pass(all: Passing[]): void {
    if (this.passing.length > CROWDED) return;
    all.forEach((of, n) => this.passing.push({ of, at: this.time.now + n * PASS_MS / 2, image: this.add.image(0, 0, this.pics.parcel(of.what)).setDepth(DEPTH.label + 2).setScale(2).setVisible(false) }));
    this.notePassing();
  }
  private notePassing(): void { document.body.dataset.passing = this.passing.map(p => p.of.what).join(' '); }
  private drawPassing(now: number): void {
    const hand = (id: Id | undefined): Pos | undefined => { const m = id ? this.movers.get(id) : undefined; return m?.sprite.visible ? { x: m.sprite.x, y: m.sprite.y - 34 } : undefined; }, before = this.passing.length;
    this.passing = this.passing.filter(p => {
      if (now < p.at) return true;
      const k = (now - p.at) / PASS_MS, at = along(k, hand(p.of.from), hand(p.of.to));
      if (at) p.image.setVisible(true).setPosition(Math.round(at.x), Math.round(at.y)).setAlpha(at.alpha);
      else { p.image.setVisible(false); if (k > 1) p.image.destroy(); }
      return k <= 1;
    });
    if (this.passing.length !== before) this.notePassing();
  }
  /** Fires that burn before the huts. */
  private hearths: { flame: Image; glow: Image; seed: number }[] = [];
  /** Trees on fire. They go out by themselves, or in the rain. */
  private fires: { flame: Image; glow: Image; smoke: Image; since: number; x: number; y: number; seed: number }[] = [];
  private kindle(m: { x: number; y: number }, since: number): void {
    const [x, y] = spot(m.x, m.y), depth = this.depthAt(m.x, m.y), seed = Math.floor(hash(m.x, m.y, 7) * 4000), up = (pic: string, d: number): Image => this.add.image(x, y, pic).setDepth(d);
    this.fires.push({ flame: up(this.pics.flames(0), depth + 0.01).setOrigin(0.5, 1).setScale(3), glow: up(this.pics.glow(), DEPTH.glow).setBlendMode(Phaser.BlendModes.ADD).setScale(0.6), smoke: up(this.pics.puff(), depth + 0.02).setTint(0x6a5a68), since, x, y, seed });
  }
  private drawFires(now: number, still: boolean): void {
    for (const h of this.hearths) { const t = still ? 0 : now + h.seed; h.flame.setTexture(this.pics.flames(Math.floor(t / 130) % 4)); h.glow.setAlpha(0.12 + this.light.lamps * 0.4 + Math.sin(t / 170) * 0.04); }
    for (const f of this.fires) {
      const on = burning(this.tick - f.since, this.weather), t = still ? 0 : now + f.seed, k = (t / 2600) % 1;
      f.flame.setVisible(on).setTexture(this.pics.flames(Math.floor(t / 130) % 4)); f.glow.setVisible(on).setPosition(f.x, f.y - 20).setAlpha(0.45 + Math.sin(t / 170) * 0.08);
      f.smoke.setVisible(on && !still).setPosition(Math.round(f.x + Math.sin(k * 6) * 5 + k * 18), Math.round(f.y - 40 - k * 70)).setScale(0.8 + k * 2).setAlpha((1 - k) * 0.55);
    }
    document.body.dataset.hearths = String(this.hearths.length);
    document.body.dataset.fires = String(this.fires.filter(f => f.flame.visible).length);
  }
  private noteRooms(): void { document.body.dataset.looks = [...this.opened.values()].map(o => o.image.texture.key).join(' '); document.body.dataset.rooms = [...this.opened.keys()].map(k => k.replace('building-', '')).join(' '); }

  /** Takes the roof off wherever there is something to see: work close by, or whoever is being followed. */
  private openRooms(now: number, still: boolean): void {
    const inside = new Map<string, Mover[]>();
    for (const m of this.movers.values()) {
      const v = m.view;
      if (!v) continue;
      // Out of one house first, and only then into the next.
      const moves = !!v.indoors && now >= m.start + m.ms && ((!!m.inside && m.inside.id !== v.indoors && !!m.walker && this.opened.has(`building-${m.inside.id}`)) || (!m.inside && !!m.trail));
      if (moves) { if (m.inside) m.out = true; } else if (v.indoors && now >= m.start + m.ms) {
        if (m.inside?.id !== v.indoors) delete m.walker;
        m.inside = { id: v.indoors, since: m.inside?.id === v.indoors ? m.inside.since : now, until: now + LINGER, ...(v.making ? { making: v.making } : {}) }; delete m.out;
      } else if (m.inside && (now < m.start + m.ms || now > m.inside.until)) {
        // Whoever is seen in there goes out by the door, however long that takes. The others are simply gone.
        if (!m.walker || !this.opened.has(`building-${m.inside.id}`)) this.leaves(m); else m.out = true;
      }
      if (m.inside) { const id = `building-${m.inside.id}`; inside.set(id, [...(inside.get(id) ?? []), m]); }
    }
    for (const [id, who] of inside) {
      const o = this.things.get(id);
      if (!o?.within || !who.some(m => m.view!.id === this.followed || (this.close && m.inside!.making))) continue;
      const old = this.opened.get(id);
      if (old?.of === o) { old.until = now + LINGER / 2; continue; }
      if (old) this.shutRoom(id, old, true);
      this.openRoom(id, o, now);
    }
    for (const [id, o] of this.opened) if (now > o.until || this.things.get(id) !== o.of) this.shutRoom(id, o);
    const evening = this.light.lamps, sky = this.light.sky, warm = 0xffe2b4, part = (n: number, t: number): number => Math.round(((sky >> n) & 255) * (1 - t) + ((warm >> n) & 255) * t) << n;
    for (const [id, o] of this.opened) {
      const who = (inside.get(id) ?? []).filter(m => !m.out).sort((a, b) => (a.view!.id < b.view!.id ? -1 : 1)), works = (m: Mover): boolean => !!m.inside!.making && m.view!.status === 'awake', made = who.find(works)?.inside?.making;
      const lit = made ? evening * 0.8 : evening * 0.22, tint = part(16, lit) | part(8, lit) | part(0, lit), busy = !!made && !still;
      const look = o.of.within!(evening > 0.5).name; o.image.setTint(tint); if (o.image.texture.key !== look) { o.image.setTexture(look); this.noteRooms(); }
      // Makers stand at their work, guests keep to the table.
      // Whoever has no work here takes the seat, or a place to stand, and keeps it.
      const beds = o.room.beds ?? [], rests = (m: Mover): boolean => m.view!.status === 'asleep' && beds.length > 0, idle = who.filter(m => !works(m) && !rests(m)), sit = o.room.sit;
      o.places = keepPlaces(o.places, idle.map(m => m.view!.id));
      // Whoever is ill comes first: the first bed is theirs.
      const abed = who.filter(rests).sort((a, b) => Number(!!b.view!.ill) - Number(!!a.view!.ill)); o.beds = keepPlaces(o.beds, abed.map(m => m.view!.id), beds.length + (o.room.rolls?.length ?? 0));
      const rolls = o.room.rolls ?? [], down = new Set([...o.beds.values()].map(n => n - beds.length).filter(r => r >= 0 && r < rolls.length)); o.down = [...down].sort((a, b) => a - b).map(r => o.room.mats![r]!);
      // Those who have work come first, each with their tool. The first of them stands at the table, and nobody stands where somebody lies.
      const seats = (sit ? 1 : 0) + (o.room.looks?.length ?? 0), upright = [...who.filter(works).slice(1).map((m, i) => ({ id: m.view!.id, n: i + 1 })), ...idle.map(m => ({ id: m.view!.id, n: o.places.get(m.view!.id)! - seats })).filter(x => x.n >= 0)], stood = standing(upright.map(x => x.n), o.room.spots.length, new Set([...down].flatMap(r => o.room.covers?.[r] ?? []))), at_ = new Map(upright.map((x, i) => [x.id, stood[i]!]));
      const bakes = !!made && !!o.room.oven && toolFor(made.item, made.part) === 'peel';
      for (const m of [...inside.get(id) ?? []]) if (m.out) m.sprite.setData('light', tint);
      who.forEach(m => {
        const vid = m.view!.id, place = o.places.get(vid), put = (at: readonly [number, number], left: boolean, more: { bench?: boolean; aside?: number; aisle?: [number, number] | undefined; up?: boolean; sit?: boolean; bed?: boolean } = {}): void => {
          m.sprite.setData('sit', more.sit ? left : null).setData('left', left).setData('bench', !!more.bench).setData('light', tint);
          m.sprite.setData('goal', { at: [at[0] + (more.aside ?? 0), at[1]], ...(more.bed ? { bed: true } : {}), ...(more.up ? { up: true } : {}), aisle: more.aisle } satisfies Goal);
        };
        if (rests(m)) { const n = o.beds.get(vid)!, r = n - beds.length, more = r - rolls.length, k = more < 0 ? n : more % beds.length; if (r >= 0 && more < 0) return put(rolls[r]!, false, { bed: true, aisle: o.room.besides?.[r] }); return put(beds[k]!, false, { bed: true, aside: more < 0 ? 0 : (1 + Math.floor(more / beds.length)) * 9, up: !!o.room.climb, aisle: o.room.aisles?.[k] }); }
        // Whoever has no work to look at faces into the room.
        if (sit && place === 0) return put(sit.at, sit.flip, { sit: true });
        if (place !== undefined && o.room.looks && place <= o.room.looks.length) return put(o.room.seats![place - 1]!, o.room.looks[place - 1]!, { sit: true });
        const other = at_.get(vid), at = other ? o.room.spots[other.at]! : bakes ? o.room.oven!.at : o.room.maker();
        put(at, !other || at[0] > o.room.base[0], { bench: place === undefined, aside: (other?.aside ?? 0) * 9 });
      });
      o.ware?.setVisible(!!made).setTint(tint); if (made) o.ware?.setTexture(this.pics.wares(made.item, made.part)).setOrigin(0.5, 23 / 26).setPosition(o.x + (bakes ? o.room.oven!.work : o.room.work)[0], o.y + (bakes ? o.room.oven!.work : o.room.work)[1]);
      for (const [r, pic] of o.rolls) if (!down.has(r)) { pic.destroy(); o.rolls.delete(r); }
      for (const r of down) { const [x, y] = o.room.rolls![r]!; let pic = o.rolls.get(r); if (!pic) { const { name, head } = this.pics.bedroll(r, o.room.mats![r]![2] > o.room.mats![r]![3]); pic = this.add.image(o.x + x - head[0], o.y + y - head[1], name).setOrigin(0).setDepth(o.image.depth + 0.004 + y / 1e6); o.rolls.set(r, pic); } pic.setTint(tint); }
      this.stockUp(id, o); for (const g of o.stock) g.setTint(tint);
      o.stone?.setTint(tint).setTexture(this.pics.millstone(busy ? Math.floor(now / 90) % 8 : 0));
      o.fire?.setTexture(this.pics.flames(still ? 0 : Math.floor(now / 130) % 4));
      o.glow?.setAlpha(0.14 + evening * 0.66 + (still ? 0 : Math.sin(now / 170) * 0.05));
      o.steam.forEach((s, n) => { const k = (now / 2600 + n / o.steam.length) % 1, [sx, sy] = o.room.steam!; s.setVisible(busy && made!.part > 0).setPosition(Math.round(o.x + sx + Math.sin(k * 6 + n) * 3), Math.round(o.y + sy - k * 30)).setScale(0.34 + k * 0.7).setAlpha((1 - k) * 0.85).setTint(evening > 0.5 ? tint : 0xd3dcee); });
    }
  }
  /** What the house has, piece by piece, where such things are kept. */
  private stockUp(id: string, o: Open): void {
    const b = (this.last ?? this.world)!.buildings.find(b => `building-${b.id}` === id), has = b?.stock ?? [], held = has.map(g => `${g.item}${g.qty}`).join(); if (held === o.held) return;
    for (const g of o.stock) g.destroy(); o.held = held; document.body.dataset.shelves = held;
    o.stock = laidOut(has, o.room.stores).map(({ item, at: [x, y] }) => this.add.image(o.x + x, o.y + y, this.pics.kept(item)).setOrigin(0.5, 16 / 18).setDepth(o.image.depth + 0.003 + y / 1e6));
  }
  private openRoom(id: string, of: Standing, now: number): void {
    const { name, room } = of.within!(this.light.lamps > 0.5), i = of.image, { base } = extraOf(of.draw(0)), x = i.x - i.width / 2 + base[0] - room.base[0], y = i.y - i.height + base[1] - room.base[1], d = i.depth;
    const put = (p: readonly [number, number], pic: string, up: number): Image => this.add.image(x + p[0], y + p[1], pic).setDepth(d + up);
    const o: Open = { of, x, y, room, until: now + LINGER, places: new Map(), beds: new Map(), image: this.add.image(x, y, name).setOrigin(0).setDepth(d), steam: [], stock: [], rolls: new Map(), down: [], held: '', ware: put(room.work, this.pics.wares('', 0), 0.01) };
    if (room.stone) o.stone = put(room.stone, this.pics.millstone(0), 0.005).setOrigin(0.5, 13 / 28);
    if (room.fire && !of.cold) { o.fire = put(room.fire, this.pics.flames(0), 0.006).setOrigin(0.5, 1); o.glow = put(room.fire, this.pics.glow(), 0).setDepth(DEPTH.glow).setBlendMode(Phaser.BlendModes.ADD).setScale(0.95); }
    if (room.steam) for (let n = 0; n < 4; n++) o.steam.push(put(room.steam, this.pics.puff(), 0.008));
    this.opened.set(id, o); this.noteRooms();
    i.setVisible(false); for (const p of of.parts) if (!p.getData('stays')) (p as Image).setVisible(false);
  }
  private shutRoom(id: string, o: Open, /** It is opened anew at once, as it is now. */ again = false): void {
    for (const p of [o.image, o.ware, o.fire, o.glow, o.stone, ...o.steam, ...o.stock, ...o.rolls.values()]) p?.destroy();
    this.opened.delete(id); this.noteRooms();
    // Whoever was on the way out has gone through the door meanwhile.
    if (!again) for (const m of this.movers.values()) if (m.out && m.walker && m.inside && `building-${m.inside.id}` === id) { const [x, y] = m.walker.exit.at; this.comesOut(m, [o.x + x, o.y + y], this.time.now); }
    if (this.things.get(id) === o.of) { o.of.image.setVisible(true); for (const p of o.of.parts) (p as Image).setVisible(true); }
    this.setLight();
  }

  /** They are at the door, on the outside: from there over open ground to the way they took. Without one, or where nothing is to move, they are simply where they are. */
  private comesOut(m: Mover, door: [number, number], now: number): void {
    const way = m.trail?.way ?? [], to = way[0] ?? spot(m.at.x, m.at.y), round = calm.matches ? null : this.overland(door, to); this.leaves(m); delete m.from2; delete m.in;
    if (round) { m.drawn = door; m.trail = { way: [...round, ...way.slice(1)], at: now }; } else { delete m.trail; delete m.drawn; }
  }
  /** A way between two places near each other that keeps off the water, the rock and the houses. */
  private overland(from: readonly [number, number], to: readonly [number, number]): [number, number][] | null {
    const w = this.world!, boxes = (this.last ?? w).buildings.map(b => ({ x: b.pos.x, y: b.pos.y, ...sizeOf(w.sizes, b), hut: b.kind === 'hut' })).filter(b => Math.hypot((b.x - from[0] / TW) , (b.y - from[1] / TH)) < 24);
    return roundAbout(from, to, (x, y) => { const t = w.terrain[Math.floor(y / TH) * w.width + Math.floor(x / TW)]; return t !== undefined && t !== 'water' && t !== 'wall' && !boxes.some(b => under(b, x, y, 2)); });
  }
  private leaves(m: Mover): void { /* Nobody comes through the wall from where they were seen last. */ if (m.in === 'room' || m.inside) { delete m.drawn; delete m.from2; delete m.in; delete m.trail; } delete m.inside; delete m.walker; delete m.out; }
  /** Where they are who still go after themselves, or null once they have caught up. */
  private catchUp(m: Mover, now: number): { x: number; y: number; left: boolean; depth?: number } | null {
    const t = m.trail!; let left = (CATCH_UP * Math.min(100, now - t.at)) / 1000, [x, y] = m.drawn!, west = m.sprite.flipX; t.at = now;
    while (left > 0) { const to = t.way[0] ?? [m.sprite.x, m.sprite.y], d = Math.hypot(to[0] - x, to[1] - y); if (Math.abs(to[0] - x) > 1) west = to[0] < x; if (d > left) { x += ((to[0] - x) * left) / d; y += ((to[1] - y) * left) / d; break; } [x, y] = to as [number, number]; left -= d; if (t.way.length === 0) return null; t.way.shift(); }
    // Steps taken meanwhile are added at the end of the way, and are counted there.
    const c = t.round, n = c ? t.way.length - (t.more ?? 0) : 0; return { x, y, left: west, ...(c && n > c.behind ? { depth: c.depth } : c && n > c.before ? { depth: c.depth + 0.02 } : {}) };
  }
  /** A creature looks where it goes, and when it stands still, at whoever is beside it. */
  private looksLeft(m: Mover, moving: boolean): boolean {
    if (m.mood === 'feeding' && m.food0 && m.food0.x !== m.at.x) return m.left = m.food0.x < m.at.x;
    if (moving && m.to.x !== m.from.x) return m.left = m.to.x < m.from.x;
    let near = LOOKS_WITHIN;
    if (!moving) for (const o of this.movers.values()) if (o.view && o.view.status === 'awake' && !o.inside && o.at.x !== m.at.x) {
      const d = Math.hypot(o.at.x - m.at.x, o.at.y - m.at.y);
      if (d < near) { near = d; m.left = o.at.x < m.at.x; }
    }
    return !!m.left;
  }
  /** People close together would hide each other's names. */
  private clearNames(time: number, zoom: number, ease: number): void {
    for (const l of this.signs) l.setScale(1 / zoom);
    for (const l of this.outlines) l.setVisible(!this.close);
    const shown = [...this.movers].flatMap(([id, m]) => (m.label?.visible ? [{ id, m, l: m.label }] : []));
    // Whoever walks by is soon gone: a name does not make way for them.
    const faces = shown.length === 0 ? [] : [...this.movers].flatMap(([id, m]) => (m.view?.status === 'awake' && m.sprite.visible && time >= m.start + m.ms + 400 ? [{ id, x: m.sprite.x, y: m.sprite.y - (FOOT.y - CHIN) * BODY, w: FACE.w, h: FACE.h }] : []));
    const up = stackNames(shown.map(({ id, m, l }) => ({ id, x: l.x, y: l.y + (m.lift ?? 0), w: l.displayWidth + 2 / zoom, h: l.displayHeight + ((m.feather ? 26 : 2) + (m.shown ? (zoom >= 1 ? 41 : 28) : 0)) / zoom, walks: time < m.start + m.ms + 400 })), faces, FURTHEST / zoom);
    for (const { id, m, l } of shown) {
      const was = m.lift ?? 0, want = up.get(id)!;
      // Up at once, so that it is never over the other. Down again gently.
      const now = want > was || was - want < 0.5 ? want : was + (want - was) * ease;
      m.lift = now; l.y += was - now; if (m.feather) m.feather.y += was - now;
    }
    // The names of the grounds make way for the names of people.
    // A name whose corner is in sight is not cut off by the edge of the picture.
    const sight = this.cameras.main.worldView, high = (l: Phaser.GameObjects.Text): number => { const y = l.getData('y') as number; return y > sight.bottom ? y : Math.min(y, sight.bottom - l.displayHeight - 4 / zoom); };
    const apart = stackNames(this.signs.map(l => ({ id: l.name, x: l.x + l.displayWidth * (0.5 - l.originX), y: high(l) + l.displayHeight, w: l.displayWidth + 2 / zoom, h: l.displayHeight + 2 / zoom })), shown.map(({ id, l }) => ({ id: `name ${id}`, x: l.x, y: l.y, w: l.displayWidth, h: l.displayHeight })), FURTHEST / zoom);
    for (const l of this.signs) l.setY(high(l) - (apart.get(l.name) ?? 0));
    const told = JSON.stringify(this.signs.map(l => ({ of: l.name, x: Math.round((l.x - l.displayWidth * l.originX - sight.x) * zoom), y: Math.round((l.y - sight.y) * zoom), w: Math.round(l.displayWidth * zoom), h: Math.round(l.displayHeight * zoom) })));
    if (told !== document.body.dataset.signs) document.body.dataset.signs = told;
  }
  /** Where to draw somebody so that the end of their tool is at their work, and whether they look to the left. */
  private atWork(m: Mover, v: CharacterView, tool: Tool): { x: number; y: number; left: boolean; depth: number; float?: { x: number; y: number }; aim?: { x: number; y: number }; high?: true } | undefined {
    const w = v.works; if (!w) return undefined;
    // A wall that stands is struck at the height of the chest, and what is only begun, down at the ground.
    const begun = 'building' in w ? (this.last ?? this.world)?.buildings.find(b => b.id === w.building)?.site?.step : undefined, high = 'building' in w && !w.flowers && tool === 'hammer' && (begun === undefined || begun >= 3), { out, up } = tipOf(tool, high);
    if ('building' in w && w.flowers) {
      // At the clump that is nearest to them, with the water coming down on it.
      let best: Image | undefined; for (let i = 0; ; i++) { const f = this.things.get(`flowers-${w.building}-${i}`)?.image; if (!f) break; if (!best || Math.abs(f.x - m.sprite.x) < Math.abs(best.x - m.sprite.x)) best = f; }
      return best && { x: best.x + out + 6, y: best.y + 3, left: true, depth: best.depth + 0.02 };
    }
    if ('building' in w) {
      const o = this.things.get(`building-${w.building}`), wall = o && extraOf(o.draw(0)).wall; if (!wall) return undefined;
      const { from, to } = wall, l = o.image.x - o.image.width / 2, top = o.image.y - o.image.height, k = Math.max(0.12, Math.min(0.9, (m.sprite.x + out - l - from[0]) / (to[0] - from[0])));
      return { x: l + from[0] + (to[0] - from[0]) * k - out, y: top + from[1] + (to[1] - from[1]) * k + (high ? 15 : Math.max(9, up)), left: false, depth: o.image.depth + 0.03, ...(high ? { high: true as const } : {}) };
    }
    const beast = 'creature' in w ? this.movers.get(w.creature) : undefined; if ('creature' in w && !beast) return undefined;
    // A plant does not stand in the very middle of its tile.
    const plant = 'node' in w && w.node && tool !== 'rod' ? this.things.get(`node-${w.node}`)?.image : undefined;
    const [x, y] = beast ? [beast.sprite.x, beast.sprite.y] : plant ? [plant.x, plant.y - 4] : spot((w as Pos).x + 0.5, (w as Pos).y + 0.5), left = beast ? m.sprite.x > x : (m.aside ?? 0) !== 0 ? m.aside! > 0 : m.at.x > (w as Pos).x + 0.5;
    // Whoever fishes stays on the bank and casts.
    if (tool === 'rod') { const { x: tx, y: ty } = w as Pos, wet = (n: number): boolean => this.world?.terrain[ty * this.world.width + tx + n] === 'water', ahead = Math.abs(m.sprite.x - x) < TW * 0.6;
      // With the water right before or behind them they cast a little to the side, or the line would cross their face.
      const way = ahead ? wet(-1) && !wet(1) : m.sprite.x > x; return { x: m.sprite.x, y: m.sprite.y, left: way, depth: m.sprite.depth, float: ahead ? { x: x + (way ? -1 : 1) * TW * 0.85, y } : { x, y } }; }
    if (tool === 'bow') {
      // What is above or below them they shoot at past their own hat: they stand a little to the side of it.
      const steep = Math.abs(m.sprite.y - y) > Math.abs(m.sprite.x - x) * 2, over = steep ? (left ? 1 : -1) * bowAt(6).out : 0; return { x: steep ? x + over : m.sprite.x, y: m.sprite.y, left, depth: m.sprite.depth, aim: { x, y: y - 14 } }; }
    const far = out + (plant ? 4 : tool === 'hands' || beast ? 8 : 0), fy = y + (beast ? 5 : Math.min(up, 6) + 2);
    return { x: x + (left ? far : -far), y: fy, left, depth: this.depthAt(x / TW, fy / TH) + 0.01 };
  }
  /** The place behind the counter of the market they keep, and the ways round its two ends. */
  private stallAt(shop: Id): { x: number; y: number; depth: number; ends: Pos[][] } | undefined {
    const b = (this.last ?? this.world)?.buildings.find(b => b.id === shop && b.kind === 'market' && !b.site), o = b && this.things.get(`building-${b.id}`), had = o && extraOf(o.draw(0)); if (!had?.keeper) return undefined;
    const at = ([x, y]: [number, number]): Pos => ({ x: Math.round(o!.image.x - o!.image.width / 2 + x), y: Math.round(o!.image.y - o!.image.height + y) }); return { ...at(had.keeper), depth: o!.image.depth + 0.005, ends: (had.ends ?? []).map(e => e.map(at)) };
  }
  /** Round the end of a counter rather than through it: where they are by now, and whether they are behind it. */
  private roundCounter(m: Mover, now: number): { x: number; y: number; left: boolean; behind: boolean } | null {
    const f = m.from2!, all = [{ x: f.x, y: f.y }, ...f.via!, { x: m.sprite.x, y: m.sprite.y }]; let far = ((now - f.at) / 1000) * COUNTER_PACE;
    for (let i = 1; i < all.length; i++) { const a = all[i - 1]!, b = all[i]!, long = Math.hypot(b.x - a.x, b.y - a.y); if (far < long) return { x: a.x + ((b.x - a.x) * far) / long, y: a.y + ((b.y - a.y) * far) / long, left: b.x < a.x, behind: i === all.length - 1 }; far -= long; } return null;
  }
  /** From behind the counter to where they are by now: round its end, or back the way they had come so far, and then over open ground. */
  private leavesStall(m: Mover, now: number): void {
    const c = m.counter!, to = spot(m.at.x, m.at.y), here = m.drawn!, f = m.from2?.via ? m.from2 : undefined, way: [number, number][] = []; let behind = 1;
    if (f) {
      const all = [{ x: f.x, y: f.y }, ...f.via!, c.at]; let far = ((now - f.at) / 1000) * COUNTER_PACE, i = 1; for (; i < all.length - 1; i++) { const long = Math.hypot(all[i]!.x - all[i - 1]!.x, all[i]!.y - all[i - 1]!.y); if (far < long) break; far -= long; }
      behind = i === all.length - 1 ? 1 : 0; for (const p of all.slice(behind ? all.length - 3 : i, i).reverse()) way.push([p.x, p.y]);
    } else { const end = [...c.ends].sort((a, b) => Math.hypot(a[0]!.x - to[0], a[0]!.y - to[1]) - Math.hypot(b[0]!.x - to[0], b[0]!.y - to[1]))[0]; if (end) way.push([end[1]!.x, end[1]!.y], [end[0]!.x, end[0]!.y]); }
    const last = way.at(-1) ?? here, on = this.overland(last, to) ?? [to]; m.trail = { way: [...way, ...on], at: now, round: { depth: c.depth, behind: way.length + on.length - behind, before: on.length } }; delete m.from2;
  }
  /** Who stands where beside the tree they cut. */
  private felling = new Map<string, ByTree>();
  private drawMover(m: Mover, now: number, zoom: number): void {
    if (m.falls !== undefined && now >= m.falls) { for (const [id, x] of this.movers) if (x === m) return this.remove(id); return; }
    const k = Math.min(1, (now - m.start) / m.ms), v = m.view;
    m.at = { x: m.from.x + (m.to.x - m.from.x) * k, y: m.from.y + (m.to.y - m.from.y) * k };
    const blow = m.struck && leap(now - m.struck.at, calm.matches); if (!blow) delete m.struck;
    const [middle, y] = spot(m.at.x, m.at.y), x = Math.round(middle + (m.aside ?? 0) + (blow && v ? blow.flinch * m.struck!.away : 0));
    m.sprite.setPosition(x, y).setDepth(this.depthAt(m.at.x, m.at.y));
    m.shade.setPosition(x + 3 * BODY, y).setAlpha(SHADOW * this.light.shadows);
    if (!v) {
      const hop = Math.floor((now + (k < 1 ? 0 : m.seed)) / (m.mood === 'fleeing' ? 80 : m.mood === 'bay' ? 320 : k < 1 ? 140 : m.mood === 'asleep' ? 1400 : 700)) % 2;
      m.sprite.setTexture(this.pics.creature(m.species!, hop, this.lookOf(m.species!), m.mood)).setFlipX(this.looksLeft(m, k < 1));
      if (blow) m.sprite.setPosition(x + m.struck!.x * blow.toward, y + m.struck!.y * blow.toward - 14 * blow.toward);
      this.shine(m.sprite);
      return;
    }
    // A short wait between two steps does not count as stopping.
    const room = m.inside ? this.opened.get(`building-${m.inside.id}`) : undefined, loosed = m.loosed && now - m.loosed.at < 480 && !m.inside ? m.loosed : undefined, pose: Pose = loosed ? { kind: 'work', tool: 'bow', frame: 2 } : this.stance(m, this.pose(v, k < 1, now + m.seed % 4000, m.inside?.making), !!room), doing = pose.kind === 'work' ? 'work' : now < m.start + m.ms + 400 ? 'walk' : 'rest';
    // In a room they go from place to place on their feet, and do nothing else until they are there.
    const goal = m.sprite.getData('goal') as Goal | undefined; let on: Stand | undefined;
    if (room && goal) {
      const fresh = !m.walker && now - m.inside!.since < 500 && !!m.drawn && m.in !== 'room' && Math.hypot(m.drawn[0] - room.x - room.room.base[0], m.drawn[1] - room.y - room.room.base[1]) < 400;
      // The room may have become another around them: a new floor above, or more ground. They go on from where they are in it.
      if (m.walker && !m.walker.isIn(room.room)) m.walker = Indoors.again(room.room, m.out ? m.walker.exit : goal, m.paces && m.drawn ? [m.drawn[0] - room.x, m.drawn[1] - room.y] : null);
      m.walker ??= Indoors.at(room.room, goal, fresh ? [m.drawn![0] - room.x, m.drawn![1] - room.y] : undefined, (from, door) => this.overland([from[0] + room.x, from[1] + room.y], [door[0] + room.x, door[1] + room.y])?.map(([x, y]) => [x - room.x, y - room.y] as const) ?? null);
      m.walker.lie(room.down, now); on = m.walker.step(now, m.out ? m.walker.exit : goal, calm.matches);
      m.paces = on.walks && !on.up;
      if (m.out && !on.walks) {
        this.comesOut(m, [room.x + on.x, room.y + on.y], now); return this.drawMover(m, now, zoom);
      }
    }
    // They have come up to the door and are about to step in.
    const enters = !m.inside && !!v.indoors && v.status === 'asleep';
    // A new angle at every stop, and now and then while standing about. Sleepers and workers keep theirs.
    const turn = doing === 'rest' && v.status === 'awake' ? Math.floor((now + m.seed % TURN_MS) / TURN_MS) : 0, to = m.gaze && now < m.gaze.until ? this.movers.get(m.gaze.id) : undefined;
    const seat = room && !on?.walks && v.status === 'awake' && (pose.kind === 'still' || pose.kind === 'blink') ? m.sprite.getData('sit') as boolean | null : null;
    const low = !m.inside && doing === 'rest' && sitsDown(v, now - m.start - m.ms, this.weather, m.sat, this.pics.season); m.sat = low;
    const { view, flip } = low ? { view: 'front' as const, flip: hash(m.to.x, m.to.y, m.seed % 9973) < 0.5 } : typeof seat === 'boolean' ? { view: 'front' as const, flip: seat } : room ? { view: 'side' as const, flip: m.sprite.getData('left') as boolean } : v.bowls && doing === 'rest' ? { view: 'side' as const, flip: false } : (v.skips || v.gazes) && doing === 'rest' ? toward(v.facing === 'left' ? -1 : v.facing === 'right' ? 1 : 0, v.facing === 'up' ? -1 : v.facing === 'down' ? 1 : 0) : to && doing === 'rest' && v.status === 'awake' && (to.at.x !== m.at.x || to.at.y !== m.at.y) ? toward((to.at.x - m.at.x) * TW, (to.at.y - m.at.y) * TH) : turned(v.facing, v.serves && doing === 'rest' ? 'serve' : doing, hash(m.to.x * 2 + m.seed % 9973, m.to.y * 2, turn)), abed = !!room?.room.beds?.length && v.status === 'asleep' && !on?.walks;
    m.sprite.setTexture(this.pics.person(v, abed ? 'down' : view, abed ? { kind: 'bed' } : low ? { kind: pose.kind as 'still' | 'blink', sit: 'ground' } : typeof seat === 'boolean' ? { kind: pose.kind as 'still' | 'blink', sit: true } : pose)).setFlipX(flip && !abed)
      .setAlpha(v.status === 'awake' ? 1 : 0.9);
    // At home they are out of sight. Out of doors they lie on the ground.
    const inside = !!m.inside && !room, lying = v.status !== 'awake' && !m.inside && !enters, own = blow?.red ? 0xff7a6a : v.status === 'collapsed' ? 0x8888aa : v.ill ? 0xd2ecc4 : 0xffffff;
    m.sprite.setVisible(!inside).setAngle(lying ? -90 : 0); m.shade.setVisible(!inside && !abed);
    if (lying) m.sprite.setPosition(x + 28 * BODY, y - 8 * BODY);
    // Where they stood a moment ago: at their work that is not in the middle of their tile.
    this.dim(m.sprite, m.drawn?.[0] ?? m.sprite.x, m.drawn?.[1] ?? m.sprite.y); this.shine(m.sprite, own);
    if (room) {
      const sx = Math.round(room.x + (on?.x ?? 0)), sy = Math.round(room.y + (on?.y ?? 0)), depth = room.image.depth + (on?.hidden ? -0.02 : 0.02 + (on?.y ?? 0) / 1e5), light = m.sprite.getData('light') as number, both = (n: number): number => Math.round((((own >> n) & 255) * ((light >> n) & 255)) / 255) << n;
      m.sprite.setPosition(sx, abed ? sy + (FOOT.y - CHIN) * BODY : sy).setDepth(depth).setTint(both(16) | both(8) | both(0));
      if (on?.walks) m.sprite.setTexture(this.pics.person(v, 'side', { kind: 'walk', frame: Math.floor(now / 110) % 6 })).setFlipX(on.left);
    }
    // Whoever cooks before a hut does it at the fire, wherever along the front they stand.
    const still = k >= 1 && !room && !m.trail, ring = v.atFire && still ? this.things.get(`building-${v.atFire}`)?.ring : undefined, by = v.felling && still ? this.felling.get(v.id) : undefined, trunk = by && this.things.get(`node-${by.tree}`)?.image, left = by?.side === 'left';
    if (ring) m.sprite.setPosition(Math.round(ring.x - BY_FIRE), Math.round(ring.y + 5)).setTexture(this.pics.person(v, 'side', pose)).setFlipX(false);
    // Whoever keeps the stall stands behind its counter, facing those who come.
    const stall = v.serves && still && !ring ? this.stallAt(v.serves) : undefined; if (stall) m.sprite.setPosition(stall.x, stall.y).setDepth(stall.depth).setTexture(this.pics.person(v, 'front', pose)).setFlipX(false);
    // A tree would hide whoever cuts it from behind or from close beside it, so they are drawn next to the trunk.
    if (trunk && by) { const p = placeByTree(by), wide = v.felling?.rock ? (left ? -BY_ROCK : BY_ROCK) : 0; m.sprite.setPosition(Math.round(trunk.x + p.x * BODY + wide), Math.round(trunk.y + p.y)).setDepth(trunk.depth + 0.01 + (p.y + 20) / 1e4).setTexture(this.pics.person(v, 'side', pose)).setFlipX(!left); }
    // Whoever works wood in the open is turned to it.
    const wood = still && !ring && !trunk ? workpiece(v) : null, west = v.facing === 'left';
    const act = pose.kind === 'work' ? pose.tool : undefined, job = loosed?.job ?? (act && still && !m.inside && !ring && !trunk && !wood ? this.atWork(m, v, act) : undefined), bent = job?.aim ? bendOf(job) : 0;
    if (!loosed) delete m.loosed; if (job?.aim) m.bowed = job as Bowed; else delete m.bowed;
    if (job) m.sprite.setPosition(Math.round(job.x), Math.round(job.y)).setDepth(job.depth).setTexture(this.pics.person(v, 'side', job.aim && pose.kind === 'work' ? { ...pose, aim: bent } : job.high && pose.kind === 'work' ? { ...pose, bench: true } : pose)).setFlipX(job.left);
    else if (act && still && !m.inside && !ring && !trunk && !wood && busyWith(v.doing)) m.sprite.setTexture(this.pics.person(v, 'side', pose)).setFlipX(west);
    if (wood) m.sprite.setTexture(this.pics.person(v, 'side', pose)).setFlipX(west);
    if (enters) m.sprite.setTexture(this.pics.person(v, turned(v.facing, 'walk', 0).view, { kind: 'walk', frame: Math.floor(now / 110) % 6 }));
    const at = room ? 'room' : ring ? 'fire' : stall ? 'stall' : trunk ? 'tree' : job ? 'work' : undefined;
    // A step to a tree or a fire takes a moment, so that neither they nor the view jump. In a room they walk, and whoever comes out goes after where they are by now.
    if (room) delete m.from2; else if (m.in === 'stall' && at !== 'stall' && m.counter && m.drawn && !m.trail && !m.inside && !calm.matches) this.leavesStall(m, now); else if (calm.matches && m.in === 'stall' && at !== 'stall') delete m.from2; else if (m.drawn && m.in !== at && !m.trail) m.from2 = { x: m.drawn[0], y: m.drawn[1], at: now };
    if (m.in !== at && m.from2 && at === 'stall') {
      const from = m.from2, off = (e: Pos[]): number => Math.hypot(e[0]!.x - from.x, e[0]!.y - from.y), end = [...stall!.ends].sort((a, b) => off(a) - off(b))[0];
      if (calm.matches) delete m.from2; else if (end) from.via = [...(this.overland([from.x, from.y], [end[0]!.x, end[0]!.y]) ?? [[end[0]!.x, end[0]!.y]]).map(([x, y]) => ({ x, y })), end[1]!];
    }
    m.in = at; if (stall) m.counter = { depth: stall.depth, at: { x: stall.x, y: stall.y }, ends: stall.ends };
    if (m.from2?.via) {
      const p = this.roundCounter(m, now); if (!p) delete m.from2; else m.sprite.setPosition(Math.round(p.x), Math.round(p.y)).setDepth(m.counter ? m.counter.depth + (p.behind ? 0 : 0.02) : this.depthAt(p.x / TW, p.y / TH)).setTexture(this.pics.person(v, 'side', { kind: 'walk', frame: Math.floor(now / 110) % 6 })).setFlipX(p.left);
    } else if (m.from2) { const t = (now - m.from2.at) / STEP_IN; if (t >= 1 || Math.hypot(m.sprite.x - m.from2.x, m.sprite.y - m.from2.y) > 400) delete m.from2; else m.sprite.setPosition(m.from2.x + (m.sprite.x - m.from2.x) * t, m.from2.y + (m.sprite.y - m.from2.y) * t); }
    const after = m.trail && m.drawn && !room && !m.inside ? this.catchUp(m, now) : undefined; if (after === null || (m.inside && !m.out)) delete m.trail;
    if (after) m.sprite.setPosition(Math.round(after.x), Math.round(after.y)).setDepth(after.depth ?? this.depthAt(after.x / TW, after.y / TH)).setAngle(0).setTexture(this.pics.person(v, 'side', { kind: 'walk', frame: Math.floor(now / 80) % 6 })).setFlipX(after.left);
    m.drawn = [m.sprite.x, m.sprite.y]; if (room || ring || trunk || job || stall || m.from2 || after) m.shade.setPosition(m.sprite.x + 3 * BODY, m.sprite.y).setDepth(room ? room.image.depth + 0.004 : DEPTH.shadow + 0.5); else m.shade.setDepth(DEPTH.shadow + 0.5);
    if (wood) { m.piece ??= this.add.image(0, 0, this.pics.piece(wood, 0)).setOrigin(0.5, 1); const food = wood !== 'plank' && wood !== 'tool', far = food ? BY_STUMP : BY_WOOD; m.piece.setTexture(this.pics.piece(wood, v.making!.part)).setPosition(m.sprite.x + (west ? -far : far), m.sprite.y + 4).setFlipX(food === west).setDepth(m.sprite.depth + (food ? 0.01 : -0.001)); this.shine(m.piece); } else if (m.piece) { m.piece.destroy(); delete m.piece; }
    // A few twigs burn beside what they cook in the open.
    if (wood && wood !== 'plank' && wood !== 'tool') { m.twigs ??= this.add.image(0, 0, this.pics.flames(0)).setOrigin(0.5, 1); m.twigs.setTexture(this.pics.flames(calm.matches ? 0 : Math.floor(now / 130) % 4)).setPosition(m.sprite.x + (west ? -1 : 1) * (BY_STUMP + 26), m.sprite.y + 2).setDepth(m.sprite.depth + 0.009);
      const { x: fx, y: fy } = m.twigs; m.heat ??= { pool: this.pool(fx, fy, 1.5), source: { of: 'fire', x: fx, y: fy, strength: 0.9, burns: true } }; m.heat.pool.setPosition(fx, fy).setAlpha(this.light.lamps * 0.6); Object.assign(m.heat.source, { x: fx, y: fy }); this.sources.add(m.heat.source); } else this.snuff(m);
    const lx = lying ? x : m.sprite.x, ly = lying ? y : abed ? m.sprite.y - 12 * BODY : m.sprite.y;
    // Whoever eats holds the food, and lifts it to their mouth now and then.
    const eats = v.status === 'awake' && k >= 1 && !on?.walks && !m.from2 && !after ? eaten(v.doing) : null;
    if (eats) {
      m.food ??= this.add.image(0, 0, this.pics.bite('bread')).setScale(BODY);
      const up = !calm.matches && (now + m.seed % 1300) % 1300 < 520;
      m.sprite.setTexture(this.pics.person(v, 'down', { kind: 'eat', up, ...(typeof seat === 'boolean' ? { sit: true as const } : {}) })).setFlipX(false);
      m.food.setTexture(this.pics.bite(eats)).setPosition(m.sprite.x, m.sprite.y - ((up ? 30 : 21) - (typeof seat === 'boolean' ? SEAT * 1.5 : 0)) * BODY).setDepth(m.sprite.depth + (room ? 1e-6 : 0.01)); if (room) m.food.setTint(m.sprite.getData('light') as number); else this.shine(m.food);
    } else if (v.plays && k >= 1 && !on?.walks && !after) {
      // Held to the lips, and swayed a little.
      m.food ??= this.add.image(0, 0, this.pics.bite('flute')).setScale(BODY); const sway = calm.matches ? 0 : Math.round(Math.sin(now / 420) * 1.5);
      m.sprite.setTexture(this.pics.person(v, 'down', { kind: 'eat', up: true })).setFlipX(false); m.food.setTexture(this.pics.bite('flute')).setPosition(m.sprite.x + 5 * BODY, m.sprite.y - 32 * BODY + sway).setDepth(m.sprite.depth + (room ? 1e-6 : 0.01)); if (room) m.food.setTint(m.sprite.getData('light') as number); else this.shine(m.food);
    } else if (m.food) { m.food.destroy(); delete m.food; }
    m.food?.setVisible(m.sprite.visible);
    const digging = act === 'spade' || act === 'hoe' || act === 'trowel', flying = !m.from2 && !after && pose.kind === 'work' && !m.inside && k >= 1 && (digging || (trunk && (pose.tool === 'axe' || pose.tool === 'pick'))) && !calm.matches ? chipsAt(now + m.seed % 4000) : [];
    if (flying.length > 0) {
      m.chips ??= flying.map((_, i) => this.add.image(0, 0, this.pics.dot()).setScale((i % 2 ? 3 : 4) * BODY)); const colour = digging ? 0x7a4a34 : v.felling?.rock ? 0xe4e0e8 : 0xffdf9e, tip = digging ? tipOf(act!) : undefined, way = m.sprite.flipX ? -1 : 1;
      flying.forEach((c, i) => { const chip = m.chips![i]!; chip.setVisible(true).setPosition(Math.round(m.sprite.x + (tip ? way * tip.out + c.x * BODY * 0.7 : ((left ? 20 : -20) + c.x) * BODY)), Math.round(m.sprite.y + (tip ? c.y * BODY * 0.6 - tip.up : (c.y - 18) * BODY))).setDepth(m.sprite.depth + 0.02); this.shine(chip, colour); });
    } else if (m.chips) for (const c of m.chips) c.setVisible(false);
    const mist = this.pics.season === 'winter' && v.status === 'awake' && !m.inside && !eats && !v.plays && !calm.matches && !((view === 'back' || view === 'up') && !ring && !trunk && !wood) ? breathAt(now + m.seed % 3000) : [];
    if (mist.length > 0) {
      const aside = view === 'side' || !!ring || !!trunk || !!wood, way = m.sprite.flipX ? -1 : 1;
      m.breath ??= mist.map(() => this.add.image(0, 0, this.pics.puff()));
      mist.forEach((p, i) => { const puff = m.breath![i]!; puff.setVisible(true).setAlpha(p.alpha).setScale(p.size * BODY).setPosition(Math.round(m.sprite.x + way * (p.x + (aside ? 9 : 0)) * BODY), Math.round(m.sprite.y + (p.y - 32) * BODY)).setDepth(m.sprite.depth + 0.015); this.shine(puff, 0xc2d2ec); });
    } else if (m.breath) for (const p of m.breath) p.setVisible(false);
    // The hole they dig, with the earth beside it.
    if (act === 'spade' && k >= 1 && !m.inside) { m.hole ??= this.add.image(0, 0, this.pics.dug()).setOrigin(0.5, 0.5); m.hole.setPosition(Math.round(m.sprite.x + (m.sprite.flipX ? -1 : 1) * (tipOf('spade').out + 3)), Math.round(m.sprite.y)).setDepth(m.sprite.depth - 0.002).setFlipX(m.sprite.flipX); this.shine(m.hole); } else if (m.hole) { m.hole.destroy(); delete m.hole; }
    const shot = loosed ? (now - loosed.at) / SHOT : job?.aim ? ((now + m.seed % 4000) % (SHOT * 4)) / SHOT - 2 : -1;
    if (job?.aim && shot >= 0 && shot < 0.6 && !calm.matches) {
      const q = shot / 0.6, grip = bowAt(bent), ax = m.sprite.x + (job.left ? -1 : 1) * grip.out, ay = m.sprite.y - grip.up, rise = Math.sin(q * Math.PI) * 5;
      m.arrow ??= this.add.image(0, 0, this.pics.arrow()); m.arrow.setVisible(true).setPosition(ax + (job.aim.x - ax) * q, ay + (job.aim.y - ay) * q - rise).setRotation(Math.atan2(job.aim.y - ay, job.aim.x - ax)).setDepth(m.sprite.depth + 0.02); this.shine(m.arrow);
    } else m.arrow?.setVisible(false);
    // The line from the end of the rod to the float.
    if (job?.float && !m.from2 && !after) {
      const { out, up } = tipOf('rod'), hx = m.sprite.x + (job.left ? -out : out), hy = m.sprite.y - up, bob = calm.matches ? 0 : Math.round(Math.sin(now / 500) * 1.5), fx = job.float.x, fy = job.float.y + bob;
      m.line ??= this.add.image(0, 0, this.pics.dot()).setOrigin(0, 0.5); m.line.setPosition(hx, hy).setRotation(Math.atan2(fy - hy, fx - hx)).setDisplaySize(Math.hypot(fx - hx, fy - hy), 1).setAlpha(0.7).setDepth(m.sprite.depth + 0.011); this.shine(m.line, 0xf4efe4);
      m.float ??= this.add.image(0, 0, this.pics.dot()).setDisplaySize(5, 5); m.float.setPosition(fx, fy).setDepth(m.sprite.depth + 0.012); this.shine(m.float, 0xe2553f);
    } else if (m.line) { m.line.destroy(); m.float?.destroy(); delete m.line; delete m.float; }
    const digs = (v.doing === 'digging up wild flowers' || v.doing.startsWith('planting flowers')) && k >= 1, sows = v.doing.startsWith('sowing') && k >= 1 && !m.inside && !calm.matches, pours = (sows || v.doing.startsWith('watering the flowers')) && k >= 1 && !m.inside && !calm.matches;
    if ((digs || v.posy) && !m.inside) {
      m.posy ??= this.add.image(0, 0, this.pics.dot()).setOrigin(0.5, 1); const away = view === 'up' || view === 'back', way = m.sprite.flipX ? -1 : 1;
      m.posy.setVisible(true).setTexture(this.pics.decor('flowers', posyOf(v.id, 0), 0)).setPosition(Math.round(m.sprite.x + way * (digs ? 22 : 8) * BODY), Math.round(m.sprite.y + (digs ? 4 : -13) * BODY)).setScale(digs ? 1 : 0.75 * BODY).setDepth(m.sprite.depth + (away && !digs ? -0.001 : 0.01)); this.shine(m.posy);
    } else if (m.posy) { m.posy.destroy(); delete m.posy; }
    if (pours) {
      m.drops ??= [0, 1, 2, 3].map(() => this.add.image(0, 0, this.pics.dot()).setScale(3, 4)); const way = m.sprite.flipX ? -1 : 1;
      m.drops.forEach((c, i) => { const p = dropAt(now + m.seed % 900, i); c.setPosition(Math.round(m.sprite.x + way * (12 + p.x) * BODY), Math.round(m.sprite.y + (p.y - 18) * BODY)).setAlpha(p.alpha).setDepth(m.sprite.depth + 0.02); this.shine(c, sows ? 0xf4d27a : 0x8fd0ff); });
    } else if (m.drops) { m.drops.forEach(c => c.destroy()); delete m.drops; }
    const throwing = v.skips && k >= 1 && !m.inside && !calm.matches ? pebbleAt(now + m.seed % 5200) : null;
    if (throwing) {
      const [dx, dy] = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[v.facing]!, x = m.sprite.x, y = m.sprite.y - 4;
      m.pebble ??= this.add.image(0, 0, this.pics.dot()).setScale(7, 5); m.rings ??= [0, 1, 2].map(() => this.add.image(0, 0, this.pics.ring()));
      m.pebble.setVisible(!!throwing.stone); if (throwing.stone) { m.pebble.setPosition(Math.round(x + dx! * throwing.stone.far * TW), Math.round(y + dy! * throwing.stone.far * TH - throwing.stone.up)).setDepth(m.sprite.depth + 0.02); this.shine(m.pebble, 0x4a4450); }
      m.rings.forEach((c, i) => { const r = throwing.rings[i]; c.setVisible(!!r); if (r) { c.setPosition(Math.round(x + dx! * r.far * TW), Math.round(y + dy! * r.far * TH)).setScale(r.size).setAlpha(r.alpha).setDepth(m.sprite.depth - 0.02); this.shine(c); } });
    } else { m.pebble?.setVisible(false); m.rings?.forEach(c => c.setVisible(false)); }
    if (v.bowls && k >= 1 && !room) {
      const t = calm.matches || v.laneHeld ? { ball: 0, down: 0 } : throwAt(now + m.seed % 6000), end = m.sprite.x + LANE * TW;
      m.pins ??= this.add.image(0, 0, this.pics.pins(0)).setOrigin(0.5, 1); m.pins.setTexture(this.pics.pins(t.down)).setPosition(end, m.sprite.y + 4).setDepth(m.sprite.depth - 0.001); this.shine(m.pins);
      m.ball ??= this.add.image(0, 0, this.pics.bowl()).setOrigin(0.5, 1); m.ball.setVisible(t.ball !== null).setPosition(m.sprite.x + 16 + (t.ball ?? 0) * (end - m.sprite.x - 28), m.sprite.y + 2).setAngle(t.ball ? t.ball * 720 : 0).setDepth(m.sprite.depth + 0.001); this.shine(m.ball);
    } else if (m.pins) { m.pins.destroy(); m.ball?.destroy(); delete m.pins; delete m.ball; }
    if (v.driver === 'human') {
      m.feather ??= this.add.image(0, 0, this.pics.feather()).setDepth(DEPTH.label + 1);
      m.feather.setPosition(lx, ly - TALL - (m.lift ?? 0) - 31 / zoom).setScale(1.5 / zoom).setVisible(true);
    } else if (m.feather) { m.feather.destroy(); delete m.feather; }
    if (!m.label) return;
    const text = v.status === 'asleep' && !on?.walks && !enters ? `${v.name} z z` : v.name;
    if (m.label.text !== text) m.label.setText(text);
    // Names stay the same size on screen at any zoom.
    m.label.setPosition(lx, ly - TALL + (low ? LOW * 1.5 * BODY : 0) - (m.lift ?? 0)).setScale(1 / zoom).setVisible(!(inside && v.status === 'awake') && ((this.close && zoom >= 1) || v.id === this.followed));
    this.drawSign(m, v, lx, ly - TALL + (low ? LOW * 1.5 * BODY : 0) - (m.lift ?? 0) - (m.label.displayHeight || 0) - (m.feather ? 22 / zoom : 0), now, zoom);
  }

  /** At a table they work above it. Whoever only stands by swings nothing at the air. */
  private stance(m: Mover, p: Pose, inRoom: boolean): Pose { return !inRoom || p.kind !== 'work' || !m.inside?.making ? p : m.sprite.getData('bench') ? { ...p, bench: true } : { kind: 'still' }; }
  private pose(v: CharacterView, moving: boolean, t: number, making?: CharacterView['making']): Pose {
    if (v.status !== 'awake') return { kind: 'blink' };
    if (moving) return { kind: 'walk', frame: Math.floor(t / 110) % 6 };
    if (making ?? v.making) { const it = (making ?? v.making)!, asked = toolFor(it.item, it.part), /* There is no oven out there to slide a loaf into. */ tool = asked === 'peel' && !making ? 'hands' : asked; return { kind: 'work', tool, frame: Math.floor(t / (tool === 'hammer' ? 190 : 320)) % 4, ...(making ? {} : { bench: true }) }; }
    const [verb, what] = v.doing.split(' ');
    if (verb === 'bringing') return { kind: 'work', tool: 'hands', frame: Math.floor(t / 320) % 4 };
    if (verb === 'carving') return { kind: 'work', tool: 'hands', frame: Math.floor(t / 320) % 4 };
    const ground = busyWith(v.doing); if (ground) return { kind: 'work', tool: ground, frame: Math.floor(t / (ground === 'spade' || ground === 'hoe' ? 260 : 320)) % 4 };
    if (verb === 'hunting') return { kind: 'work', tool: 'bow', frame: Math.floor(t / SHOT) % 4 };
    if (['gathering', 'making', 'repairing', 'building', 'working', 'laying'].includes(verb)) {
      const tool = v.bare ? 'hands' : verb === 'gathering' || verb === 'making' ? TOOLS[what] ?? 'hands' : 'hammer';
      return { kind: 'work', tool, frame: Math.floor(t / (tool === 'rod' ? 900 : STROKE)) % 4 };
    }
    return { kind: t % 3600 < 130 ? 'blink' : 'still' };
  }

  private drawPets(now: number, delta: number): void {
    const wet = ['rain', 'storm', 'snow'].includes(this.weather);
    for (const [i, p] of this.pets.entries()) {
      const s = p.sprite;
      if (p.wait === Infinity) {
        // In the wet it is in the house, seen only when that is open.
        const o = wet ? this.opened.get(`building-${p.house}`) : undefined, mat = o?.room.mat, [x, y] = mat ? [o!.x + mat[0], o!.y + mat[1]] : spot(p.at.x, p.at.y);
        s.setTexture(this.pics.cat(Math.floor(now / 1100) % 2)).setVisible(!wet || !!mat).setPosition(x, y).setDepth(mat ? o!.image.depth + 0.02 + mat[1] / 1e5 : this.depthAt(p.at.x, p.at.y)); continue;
      }
      const asleep = roost(p, this.light.lamps, (i % 3) - 1, wet);
      const dx = p.to.x - p.at.x, dy = p.to.y - p.at.y, d = Math.hypot(dx, dy);
      if (d > 0.06) { p.at = { x: p.at.x + (dx / d) * delta * 0.0007, y: p.at.y + (dy / d) * delta * 0.0007 }; s.setFlipX(dx < 0).setTexture(this.pics.chicken(Math.floor(now / 150) % 2)); }
      else if (asleep) s.setTexture(this.pics.chicken(3));
      else if ((p.wait -= delta) < 0) { p.wait = 1200 + Math.random() * 4000; p.to = { x: p.home.x + (Math.random() - 0.5) * 3.4, y: p.home.y + (Math.random() - 0.5) }; }
      else s.setTexture(this.pics.chicken(Math.floor(now / 260 + p.home.x) % 5 < 2 ? 2 : 0));
      s.setPosition(...spot(p.at.x, p.at.y)).setDepth(this.depthAt(p.at.x, p.at.y));
    }
  }

  /** Rain or snow over whatever is in view, and drops landing. It hangs in the world, not on the glass. */
  private drawFall(now: number, v: Phaser.Geom.Rectangle, zoom: number, still: boolean): void {
    const f = fallOf(this.weather, still), t = now / 1000, big = Math.max(1, 1 / zoom);
    this.fall.forEach((l, i) => {
      const k = i ? 0.72 : 1, sway = f.snow ? Math.sin(t * 0.7 + i * 2) * 14 : 0, wrap = (a: number): number => Math.round(a / big) % 256;
      l.setVisible(f.n > 0).setPosition(v.x, v.y).setSize(v.width, v.height).setTileScale(big).setTilePosition(wrap(v.x - t * f.aside * k + sway) + i * 97, wrap(v.y - t * f.down * k) + i * 61);
    });
    this.keepDry();
    this.drops.forEach((d, i) => { const k = t * 2.6 + hash(i, 1, 171), turn = Math.floor(k); d.setVisible(f.n > 0).setPosition(Math.round(v.x + hash(turn, i, 172) * v.width), Math.round(v.y + hash(turn, i, 173) * v.height)).setAlpha((1 - (k - turn)) * 0.8).setScale(big * (0.6 + (k - turn) * 0.6)); });
  }

  /** Keeps the rain out of open rooms: the roof is only gone for whoever watches. */
  private dry: { roof: Phaser.GameObjects.Container; of: string } | null = null;
  private keepDry(): void {
    const of = this.fall.length > 0 ? [...this.opened.keys()].join() : '';
    if (this.dry?.of === of || (!this.dry && of === '')) return;
    for (const l of this.fall) l.filters?.external.clear();
    this.dry?.roof.destroy(); this.dry = null;
    if (of === '') return;
    const roof = new Phaser.GameObjects.Container(this, 0, 0, [...this.opened.values()].map(o => new Phaser.GameObjects.Image(this, o.image.x, o.image.y, o.image.texture).setOrigin(o.image.originX, o.image.originY)));
    for (const l of this.fall) l.enableFilters().filters!.external.addMask(roof, true, this.cameras.main, 'world');
    this.dry = { roof, of };
  }

  /** Petals drifting by day, fireflies after dark. */
  private drawMotes(now: number, v: Phaser.Geom.Rectangle): void {
    const t = now / 1000, night = this.light.lamps > 0.65, { season } = this.pics;
    // Nothing drifts or glows in the rain, and in winter only the snow does.
    const none = this.fall.length > 0 || season === 'winter';
    for (const m of this.motes) {
      if (none) { m.image.setAlpha(0); continue; }
      const wrap = (a: number, from: number, size: number): number => from + ((((a - from) % size) + size) % size);
      if (night) m.image.setPosition(wrap(m.x * 3000 + Math.sin(t * 0.6 + m.n) * 24, v.x, v.width), wrap(m.y * 3000 + Math.cos(t * 0.8 + m.n * 2) * 15, v.y, v.height)).setTint(0xe6ff8a).setScale(2).setAlpha(Math.max(0, Math.sin(t * 1.7 + m.n * 1.9)));
      else m.image.setPosition(wrap(m.x * 3000 + t * 14 + Math.sin(t * 1.3 + m.n) * 9, v.x, v.width), wrap(m.y * 3000 + t * (9 + (m.n % 5) * 2), v.y, v.height)).setTint(season === 'autumn' ? (m.n % 3 ? 0xe88a34 : 0xf6c04c) : m.n % 3 ? 0xffd3dc : 0xfff6c0).setScale(2, Math.floor(t * 3 + m.n) % 2 ? 1 : 2).setAlpha(m.n < 24 ? 0.85 : 0);
    }
  }
}
