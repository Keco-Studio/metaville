import * as T from 'three';
import type {
  AreaView,
  CharacterView,
  Creature,
  Direction,
  Disaster,
  Id,
  Pos,
  Season,
  Weather,
} from '@metaville/shared';
import type { Passing } from './exchange';
import type { Worksite } from './three/actionCards';
import { Cast } from './three/cast';
import { Effects } from './three/effects';
import { Together } from './three/together';
import { Gardens } from './three/gardens';
import { Labels } from './three/labels';
import { Landscape } from './three/land';
import { Resources } from './three/nature';
import { Places } from './three/places';
import type { Model } from './three/figure';
import { PhotoMode } from './three/photo';
import { Portraits } from './three/portraits';
import { Yard } from './three/yard';
import { Stage } from './three/stage';
import { TILE, tile, clamp, type Things, type World } from './three/space';

type Town = {
  w: World;
  things: Things;
  ground: Landscape;
  yard: Yard;
  gardens: Gardens;
  nature: Resources;
  places: Places;
  people: Cast;
  effects: Effects;
};
const still = matchMedia('(prefers-reduced-motion: reduce)');

/** The renderer consumes the same public stream as a spectator. Only the
 * server decides what a character owns, can see or is allowed to do. */
export class TownScene {
  private stage!: Stage;
  private together!: Together;
  private labels!: Labels;
  private hover: string | null = null;
  private pictures?: Portraits;
  opened: () => void = () => {};
  turned: (yaw: number) => void = () => {};
  photo(c: Model) {
    return this.started ? (this.pictures ??= new Portraits(this.stage.renderer)).photo(c) : '';
  }
  product(key: string) {
    const image = new Image(30, 30);
    image.alt = '';
    image.draggable = false;
    if (this.started) image.src = (this.pictures ??= new Portraits(this.stage.renderer)).product(key);
    return image;
  }
  get selected() {
    const p = this.town?.places;
    return p?.all.get(p.inspect ?? '')?.b;
  }
  leave() {
    if (this.town?.places.inspect) {
      this.town.places.inspect = undefined;
      this.opened();
    }
  }
  market() {
    const b =
      this.town?.things.buildings.find((b) => b.kind === 'market' && !b.site) ??
      this.town?.things.buildings.find((b) => b.kind === 'market');
    if (b) this.inspect(b.id);
    return !!b;
  }
  private town?: Town;
  private tick = 0;
  private followed: Id | null = null;
  private previous = performance.now();
  private ray = new T.Raycaster();
  private pointer?: {
    id: number;
    x: number;
    y: number;
    startX: number;
    startY: number;
    turned: boolean;
    moved: boolean;
  };
  started = false;
  walkTo?: (p: Pos) => void;
  visit?: (site: Worksite) => boolean;
  pinching = false;
  visiting = false;
  turning = 0;
  recenter() {
    if (this.visiting && this.controlled) this.stage.lens.lock();
  }
  magnify(ratio: number, at?: Pos) {
    this.stage?.lens.magnify(ratio, at);
  }
  zoomed: (size: number, nearer: boolean, farther: boolean) => void = () => {};
  constructor(
    private start: () => void,
    private pick: (id: Id) => void
  ) {}
  mount(parent: HTMLElement, onPhoto?: () => void) {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-label', 'Metaville town in 3D');
    Object.assign(canvas.style, { width: '100%', height: '100%', cursor: 'grab', touchAction: 'none' });
    parent.append(canvas);
    try {
      this.stage = new Stage(canvas);
      this.together = new Together(this.stage);
    } catch (e) {
      const note = document.createElement('p');
      note.className = 'no-webgl';
      note.textContent = 'Metaville needs WebGL 2. Enable hardware acceleration in your browser and reload.';
      document.getElementById('loading')?.remove();
      parent.replaceChildren(note);
      console.error(e);
      return;
    }
    const lens = this.stage.lens;
    lens.zoomed = (...args) => this.zoomed(...args);
    this.labels = new Labels(lens);
    lens.photo = new PhotoMode({
      guide: document.querySelector<HTMLDialogElement>('#guidebook')!,
      renderer: this.stage.renderer,
      name: 'Metaville',
      view: () => this.town && lens.photoFrame(),
      views: (vertical) => this.town?.places.views(vertical) ?? [],
      head: () => (this.followed ? this.town?.people.residents.get(this.followed)?.rig.head : undefined),
      repaint: () => this.stage.draw(),
      changed: (on) => {
        if (on) {
          this.hover = null;
          this.pointer = undefined;
          this.turning = 0;
          onPhoto?.();
        }
      },
    });
    this.input(canvas);
    this.started = true;
    const box = parent.getBoundingClientRect();
    this.fit(box.width, box.height);
    queueMicrotask(() => {
      this.start();
      requestAnimationFrame(this.frame);
    });
  }
  set profileHeight(value: number) {
    if (this.stage) this.stage.lens.profileHeight = value;
  }
  get controlled() {
    return !!this.stage?.lens.controlled;
  }
  set controlled(value: boolean) {
    if (this.stage) this.stage.lens.controlled = value;
  }
  get adrift() {
    return !!this.followed && this.stage.lens.adrift;
  }
  setWorld(w: World) {
    const old = this.town;
    if (old) {
      old.ground.dispose();
      old.yard.dispose();
      old.gardens.dispose();
      old.nature.dispose();
      old.effects.dispose();
      old.people.dispose();
      old.places.dispose();
    }
    this.tick = w.tick;
    const stage = this.stage;
    stage.season = w.season;
    stage.still = still.matches;
    stage.lens.reset(w.width, w.height);
    const ground = new Landscape(stage, w),
      gardens = new Gardens(stage, w),
      nature = new Resources(stage, w),
      places = new Places(stage, w);
    const people = new Cast(stage, w, places, nature),
      effects = new Effects(stage, people, w);
    const yard = new Yard(stage, w, people.streets, places);
    this.town = { w, things: w, ground, yard, gardens, nature, places, people, effects };
    people.sync(w.characters, w.creatures);
    this.setThings(w);
  }
  remove(id: Id) {
    this.town?.people.remove(id);
  }
  move(people: CharacterView[], creatures: Creature[]) {
    const town = this.town;
    if (!town) return;
    if (town.people.sync(people, creatures)) this.syncHouses(town);
  }
  private syncHouses(town: Town) {
    const { places, people, things } = town;
    const change = town.gardens.sync(things);
    if (change) town.ground.clearLots(town.gardens.occupied);
    if (places.sync(things.buildings, people.views) || change) {
      people.streets.update(
        [...places.all.values()].map((h) => h.plan),
        town.gardens.solids
      );
      for (const h of places.all.values()) h.settle(people.streets, things.nodes);
      town.yard.sync(things.buildings);
      people.dirty = true;
    }
    places.light(this.tick, people.views);
  }
  setThings(things: Things) {
    const town = this.town;
    if (!town) return;
    town.things = things;
    this.syncHouses(town);
    town.ground.roads(things.road);
    town.people.ground.roads(things.road);
    town.nature.sync(things.nodes, things.piles);
    town.effects.marks(this.tick, things);
    town.people.dirty = true;
  }
  pause(held: boolean) {
    if (this.stage) this.stage.paused = held;
  }
  setTime(t: number) {
    this.tick = t;
    if (this.town) this.town.places.light(t, this.town.people.views);
  }
  setWeather(w: Weather['kind']) {
    this.stage.weather = w;
  }
  setSeason(s: Season) {
    this.stage.season = s;
  }
  setAreas(areas: AreaView[]) {
    this.town?.effects.plan(areas);
  }
  strike(k: Disaster['kind'], tick: number) {
    this.town?.effects.strike(k, tick);
    if (this.town) this.town.effects.marks(this.tick, this.town.things);
  }
  pass(all: Passing[]) {
    this.town?.effects.pass(all);
  }
  deal(a?: Id, b?: Id, shop?: Id, keeper?: Id) {
    this.town?.people.deal(a, b, shop, keeper);
  }
  talk(a: Id, b: Id) {
    this.town?.people.talk(a, b);
  }
  loose(who: Id, id: Id, hit: boolean) {
    this.town?.effects.loose(who, id, hit);
  }
  pounce(who: Id, species: string, id?: Id) {
    this.town?.people.pounce(who, species, id);
  }
  fit(width: number, height: number) {
    this.stage.lens.fit(width, height);
  }
  follow(id: Id | null, asked = false) {
    this.followed = id;
    if (this.controlled || asked) {
      this.stage.lens.lock();
      this.leave();
    }
  }
  setClose(close: boolean) {
    this.leave();
    this.stage.lens.setClose(close);
  }
  zoom(up: boolean, p?: Pos) {
    if (this.visiting) this.magnify(up ? 1 / 0.78 : 0.78, p);
    else this.stage?.lens.step(up, p);
  }
  direction(d: Direction) {
    return this.stage?.lens.direction(d) ?? d;
  }
  north() {
    this.recenter();
    this.stage.lens.north();
  }
  rotate(by: number) {
    this.stage.lens.rotate(by);
  }
  /** Frame the heart of this save, even if the planner chose its site. */
  square() {
    const market = [...(this.town?.places.all.values() ?? [])].find((h) => h.b.kind === 'market' && !h.b.site);
    if (!market || this.controlled) return false;
    this.leave();
    const { lens } = this.stage,
      { shell } = market.plan;
    lens.north();
    const phone = lens.width / lens.height < 0.95;
    const width = phone ? 13.2 : 22.6,
      depth = phone ? 22.4 : 14.05;
    const zoom = clamp(Math.min(lens.width / width, lens.height / depth) / 42, 0.47, 2.3);
    lens.visit({ x: shell.x - TILE * (phone ? 2.01 : 2.467), z: shell.z + TILE * (phone ? 1.62 : 1.655) }, 1, zoom);
    return true;
  }
  inspect(place: Id) {
    const h = this.town?.places.all.get(place);
    if (!h || this.controlled) return;
    const p = h.plan,
      lens = this.stage.lens;
    this.town!.places.inspect = place;
    this.opened();
    const fit = Math.min((lens.width - 18) / (p.shell.w + 2.29), (lens.height * 0.61) / (p.shell.d * 0.69 + 4.41));
    lens.visit(p.shell, p.two ? 1.404 : 0.816, clamp((fit * 1.8) / 42, 0.71, 3.58));
  }
  private input(canvas: HTMLCanvasElement) {
    const lens = this.stage.lens;
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || this.pinching) return;
      canvas.setPointerCapture(e.pointerId);
      this.hover = null;
      this.pointer = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: e.clientY,
        turned: e.button === 2 || e.shiftKey,
        moved: false,
      };
      canvas.style.cursor = 'grabbing';
    });
    canvas.addEventListener('pointermove', (e) => {
      const p = this.pointer;
      if (!p && !this.pinching && e.pointerType === 'mouse' && (!this.controlled || this.visiting)) {
        this.hover = this.nearest(e.clientX, e.clientY);
        canvas.style.cursor = this.hover ? 'pointer' : 'grab';
      }
      if (!p || p.id !== e.pointerId || this.pinching) return;
      if (!p.moved && Math.hypot(e.clientX - p.startX, e.clientY - p.startY) < 5) return;
      p.moved = true;
      if (p.turned) lens.rotate((p.x - e.clientX) * (this.visiting ? 0.0085 : 0.0063), (e.clientY - p.y) * 0.0032);
      else {
        this.leave();
        lens.pan(e.clientX - p.x, e.clientY - p.y, this.visiting);
      }
      p.x = e.clientX;
      p.y = e.clientY;
    });
    canvas.addEventListener('pointerleave', () => {
      this.hover = null;
    });
    const up = (e: PointerEvent) => {
      const p = this.pointer;
      if (!p || p.id !== e.pointerId) return;
      this.pointer = undefined;
      canvas.style.cursor = 'grab';
      if (e.type === 'pointerup' && !p.moved && !this.pinching && !p.turned) this.press(e.clientX, e.clientY);
      if (e.isPrimary) this.pinching = false;
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
  }
  private press(x: number, y: number) {
    const town = this.town;
    if (!town) return;
    const { lens } = this.stage;
    if (this.walkTo) {
      if (this.visiting) {
        const id = this.nearest(x, y);
        if (id && this.visit?.({ kind: 'person', id, name: town.people.views.get(id)?.name })) return;
      }
      const press = lens.ground(x, y),
        picked = this.buildingAt(x, y);
      const from = town.people.residents.get(this.followed ?? '')?.travel.pos ?? press;
      const point = town.people.streets.destination(press, from, picked?.plan);
      if (picked && this.visit?.({ id: picked.b.id, kind: picked.b.kind, door: point ?? undefined })) return;
      town.effects.indicate(point ? tile(point) : press, !!point);
      if (point) this.walkTo(point);
      return;
    }
    const chosen = this.nearest(x, y);
    if (chosen) {
      this.pick(chosen);
      return;
    }
    const house = this.buildingAt(x, y);
    if (house) {
      this.inspect(house.b.id);
      return;
    }
    if (town.places.inspect) {
      this.leave();
      return;
    }
    if (lens.whole) lens.step(true, { x, y });
  }
  private nearest(x: number, y: number) {
    if (!this.town) return null;
    const { lens } = this.stage,
      { people } = this.town,
      box = lens.canvas.getBoundingClientRect();
    let nearest = Infinity,
      chosen = '';
    for (const a of people.residents.values()) {
      if (!a.rig.root.visible) continue;
      const p = a.rig.root.position,
        s = lens.screen(p, p.y + 0.962 * a.travel.scale);
      const d = Math.hypot(s.x + box.left - x, (s.y + box.top - y) * 0.669);
      if (d < nearest && d < Math.max(13, lens.scale * 0.651 * a.travel.scale)) {
        nearest = d;
        chosen = a.id;
      }
    }
    return chosen || null;
  }
  private buildingAt(x: number, y: number) {
    const { lens } = this.stage,
      { places } = this.town!,
      box = lens.canvas.getBoundingClientRect();
    this.ray.setFromCamera(
      new T.Vector2(((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2),
      lens.camera
    );
    const hits = this.ray.intersectObjects(
      [...places.all.values()].filter((h) => h.root.visible).map((h) => h.root),
      true
    );
    for (const hit of hits) {
      let o: T.Object3D | null = hit.object;
      if (o instanceof T.Sprite || (o instanceof T.Mesh && o.material.transparent)) continue;
      while (o && o.visible) {
        if (o.userData.place) return places.all.get(o.userData.place);
        o = o.parent;
      }
    }
  }
  private frame = (now: number) => {
    requestAnimationFrame(this.frame);
    if (!this.town || document.hidden) return;
    const dt = Math.max(0.001, Math.min(0.14, (now - this.previous) * 0.001));
    this.previous = now;
    const { people, nature, ground, places, effects } = this.town,
      { stage } = this,
      { lens } = stage;
    const elapsed = stage.paused ? 0 : dt,
      clock = stage.now;
    stage.begin(elapsed, this.tick, still.matches);
    people.advance(clock, elapsed, this.followed);
    const walk = people.residents.get(this.followed ?? '')?.travel;
    const target = walk?.pos,
      aim = walk?.settled ? walk.destination?.task.aim : undefined;
    if (this.turning) lens.rotate(this.turning * dt * 1.42);
    lens.track(target);
    lens.update(dt, stage.still);
    const focus = lens.dragged || lens.whole || lens.photo?.scenic ? undefined : target;
    this.together.update(dt, people, effects, this.followed, focus);
    ground.update(focus);
    this.town.gardens.update(focus, dt);
    this.town.yard.update(elapsed);
    nature.update(people, focus, aim, dt);
    places.update(focus);
    people.draw(clock, elapsed);
    const visitor = this.visiting && this.controlled && !lens.photo?.active ? this.followed : null;
    effects.update(clock, this.tick, visitor);
    stage.draw();
    if (!lens.photo?.active) this.labels.draw(people, effects.areas, this.followed, this.hover, visitor);
    this.turned(Math.atan2(Math.sin(lens.yaw), Math.cos(lens.yaw) * Math.sin(lens.pitch)));
  };
}
