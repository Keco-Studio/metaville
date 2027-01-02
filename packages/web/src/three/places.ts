import * as T from 'three';
import { own, piecesOf, type CharacterView, type Place } from '@metaville/shared';
import { keepPlaces } from '../crowd';
import { clumpsAt } from './flowerbeds';
import { hoursOf, unlit } from '../light';
import { Art, group, mat, pi, release, seeded, timber, wood } from './art';
import { exterior, snowRoof, type Outside } from './exterior';
import { good } from './goods';
import { Plan, waypoint, type Stop } from './plan';
import { blooms } from './props';
import { Room } from './room';
import { addKeepers, behind, gaps, keeperPitches, pitches, type Gap, type Pitch } from './shopfront';
import { camp, construction, display, ruin, scaffold, shopTable, stall, supplies, tray, well } from './sites';
import type { Streets } from './paths';
import { TILE, at, dist, tile, within, xyz, type Point, type Position, type World, type Lot } from './space';
import type { Stage, Hearth } from './stage';
import type { Viewpoint } from './photo';

function decor(g: T.Group, p: Plan, b: Place) {
  const a = new Art(),
    r = seeded(p.seed * 73474);
  if (b.flowers && !b.site && b.condition > 0) {
    const positions = clumpsAt(p.w / TILE, p.w / (2 * TILE), b.flowers.n);
    for (const v of positions) blooms(a, p.left + v * TILE, 0.199, p.front + 0.381, 0.59, r);
  }
  if (b.garden) {
    const { step, at: q } = b.garden;
    const start = p.interior(xyz(tile(q)));
    const x = start.x + TILE / p.scale,
      z = start.z + (TILE * 0.5) / p.scale;
    const w = 4.894 / p.scale,
      d = 3.125 / p.scale;
    a.box('#794226', x, 0.025, z, w, 0.055, d);
    for (let i = 0; i < 5; i++) {
      const dz = z + ((i + 0.5) / 5 - 0.5) * d;
      a.box(i % 2 ? '#975829' : '#ab6537', x, 0.065, dz, w - 0.112, 0.109, d / 5 - 0.037);
      for (let j = 0; j < 9 && step >= 2; j++) {
        const dx = x + ((j + 0.5) / 9 - 0.5) * w;
        const s = 0.16 * (step - 1);
        a.lump(j % 2 ? '#6a992a' : '#508539', dx, 0.128 + s * 0.31, dz, s, s * 0.91, s, 0, 1);
        if (step === 4) a.lump(j % 3 ? '#df5725' : '#f4b330', dx + 0.081, 0.417, dz + 0.073, 0.235, 0.182, 0.22, 0, 1);
      }
    }
  }
  if (b.snowman) {
    const { x, z } = p.interior(xyz(tile(b.snowman.at))),
      n = b.snowman.step;
    for (let j = 0; j < Math.min(n, 3); j++)
      a.lump('#f7fcff', x, 0.464 + 0.709 * j, z, 1.169 - 0.22 * j, 1.13 - 0.159 * j, 1.162 - 0.21 * j, 0, 2);
    if (n >= 3) {
      for (const u of [-1, 1]) {
        a.lump('#302f37', x + u * 0.124, 1.942, z + 0.306, 0.076, 0.081, 0.073, 0, 1);
        a.beam(timber, [x, 1.137, z], [x + u * 0.941, 1.53, z], 0.052);
      }
      a.cyl('#ee6a23', x, 1.819, z + 0.421, 0.014, 0.092, 0.346, 7, [pi / 2, 0, 0]);
      a.ring('#d93625', x, 1.539, z, 0.37, 0.119);
    }
  }
  if (b.sale) {
    // Nobody has room beside a board before a small stall, so there it stands on the ridge of the awning.
    const whole = !b.site && b.condition > 0,
      s = p.small ? 0.8 : 1,
      x = p.small ? 0 : p.right - 0.15,
      y = p.small ? (whole ? 3.84 : 1.25) : 1.22,
      z = p.small ? p.counter!.z - (whole ? 0.68 : 0.1) : p.front + 0.425;
    if (p.small) for (const u of [-1, 1]) a.plank(timber, u * 0.26, y - 0.42, z, 0.07, 0.56, 0.07);
    else a.box(timber, x, 0.66, z, 0.105, 1.422, 0.126);
    a.box(wood, x, y, z, 0.87 * s, 0.849 * s, 0.173 * s);
    a.box(b.sale.open ? '#247b54' : '#7c5142', x, y, z + 0.097 * s, 0.73 * s, 0.712 * s, 0.052 * s);
    good(a, b.sale.wares, x, y - 0.213 * s, z + 0.225 * s, 0.971 * s);
    if (!b.sale.open) a.box('#f67545', x, y + 0.052 * s, z + 0.476 * s, 0.884 * s, 0.101 * s, 0.069 * s, [0, 0, 0.78]);
  }
  if (b.flowers || b.garden || b.snowman || b.sale) a.mesh(g);
}
const ghost = new T.MeshLambertMaterial({
  side: T.DoubleSide,
  vertexColors: true,
  transparent: true,
  opacity: 0.095,
  depthWrite: false,
});
type Where = (id: string) => Point | undefined;
/** Who takes which of as many spots, so that nobody has to walk past another. Side by
 * side they all move up. In rows those who have a place keep it when others come. */
function share(ids: string[], spots: Point[], where: Where, settled: (id: string) => boolean) {
  const keep = ids.some((id) => !settled(id)) && spots.some((p) => Math.abs(p.z - spots[0].z) > 0.1);
  const far = (id: string, n: number) => {
    const from = where(id);
    if (!from) return 0;
    const leaves = keep && settled(id) && dist(from, spots[n]) > 0.1 && spots.some((p) => dist(from, p) < 0.1);
    return dist(from, spots[n]) ** 2 + (leaves ? 1000 : 0);
  };
  const out = ids.map((_, n) => n);
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        const now = far(ids[i], out[i]) + far(ids[j], out[j]);
        if (far(ids[i], out[j]) + far(ids[j], out[i]) > now - 0.01) continue;
        [out[i], out[j]] = [out[j], out[i]];
        again = true;
      }
  }
  return new Map(ids.map((id, i) => [id, out[i]]));
}
export class House {
  root: T.Group;
  outside: T.Group;
  shell?: Outside;
  room?: Room;
  plan: Plan;
  private fire?: Hearth;
  private plot?: T.Group;
  private stand?: T.Group;
  /** Where people sell outside a shop that has no counter, the best place first. */
  private pitches?: Pitch[];
  private table?: ReturnType<typeof shopTable> & {
    root: T.Group;
    lot: Lot;
    gaps: Gap[];
    shown?: T.Group;
    key: string;
  };
  private packing?: number;
  /** Who sells where, for as long as they do. */
  private sellers = new Map<string, Pitch>();
  /** Where the keepers of a stall stand, with room between the goods before each. */
  posts: Pitch[] = [];
  private streets?: Streets;
  /** The streets for which these places were chosen. */
  private surveyed = -1;
  /** Which of these places each of them has. */
  private placed = new Map<string, number>();
  /** The same for those who have come while another sells, and stand beside them until then. */
  private late = new Map<string, number>();
  private where: Where = () => undefined;
  /** Somebody is being served, so nobody behind the counter moves up now. */
  busy = false;
  /** What grows or lies around it. */
  nodes: World['nodes'] = [];
  private stockKey = '';
  private decorKey = '';
  private translucent = false;
  private snowy = false;
  open = false;
  dark = false;
  seats = new Map<string, number>();
  mats: Lot[] = [];
  standing: Stop[] = [];
  /** Who stands at which of them. */
  stands?: Map<string, number>;
  sleepers = new Map<string, number>();
  workers = new Map<string, number>();
  keepers = new Map<string, number>();
  linger = 0;
  constructor(
    parent: T.Group,
    readonly world: World,
    public b: Place,
    readonly key: string,
    trade?: string
  ) {
    const p = (this.plan = new Plan(world.sizes, b, trade));
    const g = (this.root = group(parent, p.shell.x, 0, p.shell.z));
    g.scale.setScalar(p.scale);
    g.userData.place = b.id;
    const shell = (this.outside = group(g));
    if (b.site) construction(shell, p, b.site);
    else if (b.condition <= 0) ruin(shell, p);
    else if (b.kind === 'well') {
      const ring = group(shell);
      ring.scale.setScalar((Math.min(p.lot.w, p.lot.d) * 0.494) / p.scale);
      well(ring);
    } else if (p.stall) this.shell = stall(shell, p);
    else this.shell = exterior(shell, p);
    if (!b.site && p.hut) this.fire = camp(g, p);
    if (!b.site && b.works) scaffold(g, p, b.works);
    this.sync(b);
  }
  get available() {
    return !this.b.site && this.b.condition > 0 && !this.plan.stall && this.b.kind !== 'well';
  }
  get lit() {
    return !this.plan.home || !own(this.world.sizes, 'hut') || this.b.fire !== undefined;
  }
  get hearth() {
    return !!this.fire && this.lit;
  }
  sync(b: Place) {
    this.b = b;
    const key = JSON.stringify([b.sale, b.flowers?.n, b.garden?.at, b.garden?.step, b.snowman]);
    if (key !== this.decorKey) {
      if (this.plot) release(this.plot);
      this.decorKey = key;
      decor((this.plot = group(this.root)), this.plan, b);
    }
    this.arrange();
    this.room?.stock(b.stock ?? []);
    if (b.sale?.open) this.packing = undefined;
    this.lay();
  }
  /** Has a keeper come or gone since they took their places? */
  get changing() {
    const { keepers, placed } = this;
    return (
      keepers.size > 0 &&
      (this.outdated || keepers.size !== placed.size || [...keepers.keys()].some((id) => !placed.has(id)))
    );
  }
  /** Something has been built or has gone since then. */
  private get outdated() {
    return !!this.streets && this.surveyed !== this.streets.version;
  }
  /** Put the goods of a stall on its counter, beside those who sell there. */
  arrange(streets = this.streets, where = this.where) {
    const { b, plan: p } = this;
    this.streets = streets;
    this.where = where;
    if (!p.stall || b.site || b.condition <= 0) return;
    // With nobody there for a moment everything stays where it is.
    if (!this.busy && (this.changing || this.outdated || !this.posts.length)) {
      const ids = [...this.keepers].sort((x, y) => x[1] - y[1]).map(([id]) => id),
        count = ids.length || Math.max(1, this.placed.size);
      this.posts = streets
        ? keeperPitches(p, count, streets)
        : Array.from({ length: count }, (_, n) => behind(p, n, count));
      this.surveyed = streets?.version ?? -1;
      if (ids.length) {
        const { placed } = this,
          spots = this.posts.map((k) => k.spot);
        this.placed = share(ids, spots, where, (id) => placed.has(id));
        this.late.clear();
      }
    }
    const wares = b.goods ?? b.stock ?? [],
      room = gaps(p, this.posts),
      key = JSON.stringify([wares, room]);
    if (key === this.stockKey) return;
    this.stockKey = key;
    if (this.stand) release(this.stand);
    display((this.stand = group(this.root)), p.counter!, wares, room, p.w < 6.28);
  }
  /** Only what can really be bought lies on the table, while somebody is
   * there to sell it. Between two shifts it stays out for a moment. */
  private lay(now = 0) {
    const { table, b } = this;
    if (!table) return;
    const open = !!b.sale?.open || (!!table.shown && !(this.packing && now > this.packing));
    const wares = open ? (b.goods ?? []) : [],
      key = JSON.stringify(wares);
    if (key === table.key) return;
    table.key = key;
    if (table.shown) release(table.shown);
    table.shown = wares.length ? group(table.goods) : undefined;
    if (table.shown) display(table.shown, table.counter, wares, table.gaps, false, 0.587);
  }
  /** Find out where people can sell, now that it is known what stands around. */
  settle(streets: Streets, nodes: World['nodes']) {
    const { plan: p, b } = this;
    this.nodes = nodes;
    if (p.stall && b.site) {
      // What has been brought for it lies behind the counter.
      const { lot } = supplies(p, b.site.has);
      if (lot) streets.insert({ ...p.toWorld(xyz(lot)), w: lot.w, d: lot.d });
    }
    if (p.stall || p.home || b.kind === 'inn' || !this.available) return;
    this.sellers.clear();
    this.pitches = pitches(p, streets, nodes, !!b.goods);
    const lot = this.pitches[0]?.table;
    if (this.table && (!lot || dist(lot, this.table.lot) > 0.01)) {
      release(this.table.root);
      this.table = undefined;
    }
    if (!lot) return;
    streets.insert(lot);
    if (this.table) return;
    const { out } = this.pitches[0],
      across = Math.abs(Math.sin(out)) > 0.5;
    const q = p.interior(xyz(lot)),
      g = group(this.root, q.x, 0, q.z, out);
    g.scale.setScalar(1 / p.scale);
    const cloth = p.look?.colour ?? '#9c4a33';
    const made = shopTable(g, across ? lot.d : lot.w, across ? lot.w : lot.d, cloth),
      // On a small table there is no room for more than the goods.
      free = Math.max(lot.w, lot.d) > 1 ? [{ x: 0, w: 0.34 / made.goods.scale.x }] : [];
    this.table = { ...made, root: g, lot, gaps: free, key: '[]' };
    this.lay();
  }
  /** Where somebody who stands here takes goods from the counter or puts money on it. */
  till(from: Point, coin: boolean): T.Vector3 | undefined {
    const { plan: p, table } = this,
      on = p.counter ? this.stand : table?.goods,
      c = p.counter ?? table?.counter;
    if (!on || !c) return undefined;
    on.updateWorldMatrix(true, false);
    const free = p.counter ? gaps(p, this.posts) : table!.gaps;
    const all = free.map((gap) => new T.Vector3(tray(gap)[coin ? 'coin' : 'goods'], 1.06, c.z));
    // A small table is full of goods, so there it lies on top of them.
    if (!all.length) all.push(new T.Vector3(0, 1.2, c.z));
    for (const spot of all) on.localToWorld(spot);
    const near = all.sort((a, b) => dist(a, from) - dist(b, from))[0];
    return near && dist(near, from) < 1.15 ? near : undefined;
  }
  /** Where the next ones stand who come while others sell. */
  private beside(late: number, pitch: Pitch, streets: Streets): Pitch {
    const { plan: p, posts } = this,
      c = p.counter!,
      last = posts.at(-1) ?? pitch,
      all = posts.length + late + 1;
    if (p.small) return addKeepers(p, posts, all, streets)[all - 1];
    // Along the counter, away from the end at which the others stand, and then on their other side.
    const way = last.out ? -Math.sign(last.out) : 1,
      most = (c.w / 2 - 0.3) * p.scale,
      far = Math.min(1.25, c.w * 0.3) * p.scale,
      from = [last.spot.x - p.shell.x, (posts[0] ?? pitch).spot.x - p.shell.x],
      free = [way, -way].flatMap((side, k) =>
        [1, 2, 3, 4]
          .map((n) => Math.max(-most, Math.min(most, from[k] + side * n * far)))
          .filter((x, n, all) => Math.abs(x - (all[n - 1] ?? from[k])) > 0.6)
      ),
      x = free[late] ?? way * most;
    return { ...pitch, spot: { ...pitch.spot, x: p.shell.x + x } };
  }
  /** Where this person sells. Without anybody, where a customer would go. */
  pitch(streets: Streets, id?: string, from?: Point): Pitch | undefined {
    const { plan: p } = this;
    if (p.counter) {
      const n = this.placed.get(id ?? '');
      const pitch = { ...(this.posts[n ?? 0] ?? behind(p, 0, 1)) };
      // Whoever comes while another sells stands next to them until then.
      if (n === undefined && id && this.keepers.has(id)) {
        const ids = [...this.keepers.keys()].filter((k) => !this.placed.has(k));
        if (ids.some((k) => !this.late.has(k))) {
          // Those who stand there already stay. The others share what is left.
          for (const k of this.late.keys()) if (!ids.includes(k)) this.late.delete(k);
          const taken = [...this.late.values()],
            fresh = ids.filter((k) => !this.late.has(k)),
            free = ids.map((_, i) => i).filter((i) => !taken.includes(i));
          const shared = share(
            fresh,
            free.map((i) => this.beside(i, pitch, streets).spot),
            this.where,
            () => false
          );
          for (const [k, i] of shared) this.late.set(k, free[i]);
        }
        return this.beside(this.late.get(id)!, pitch, streets);
      }
      return pitch;
    }
    if (p.home || this.b.kind === 'inn' || !this.available) return undefined;
    const all = (this.pitches ??= pitches(p, streets));
    if (!id || !from) {
      // With nobody outside, customers help themselves from the table.
      const first = all[0],
        t = first?.table;
      return t ? { ...first, spot: at(t.x, t.z), reach: 0.67 } : first;
    }
    for (const other of this.sellers.keys()) if (!this.keepers.has(other)) this.sellers.delete(other);
    let mine = this.sellers.get(id);
    if (!mine) {
      const taken = [...this.sellers.values()];
      mine = all.find((o) => taken.every((t) => dist(t.spot, o.spot) > 0.8) && streets.path(from, o.spot)) ?? {
        // No way leads to any of them, so they sell where they are.
        spot: from,
        out: Math.atan2(from.x - p.shell.x, from.z - p.shell.z),
        reach: 1.1,
        scale: 1,
      };
      this.sellers.set(id, mine);
    }
    return mine;
  }
  reveal(open: boolean) {
    if (this.open === open || !this.available) return;
    if (open && !this.room) {
      this.room = new Room(this.root, this.plan);
      this.room.stock(this.b.stock ?? []);
    }
    this.open = open;
    this.outside.visible = !open;
    if (this.room) this.room.root.visible = open;
  }
  private fade(fade: boolean, snow: boolean) {
    if (fade === this.translucent && snow === this.snowy) return;
    this.translucent = fade;
    this.snowy = snow;
    this.outside.traverse((o) => {
      if (o instanceof T.Mesh && (o.material === mat || o.material === ghost || o.material === snowRoof)) {
        o.material = fade ? ghost : snow && o.name === 'shingles' ? snowRoof : mat;
        o.castShadow = !fade;
      }
    });
  }
  update(stage: Stage, focus?: Position) {
    const p = this.plan;
    if (this.table?.shown && !this.b.sale?.open) {
      this.packing ??= stage.now + 6000;
      if (stage.now > this.packing) this.lay(stage.now);
    }
    this.root.visible = stage.lens.sees(p.shell, Math.max(p.shell.w, p.shell.d) * 0.7 + 8);
    if (!this.root.visible) return;
    const high = p.stall ? 3.31 : this.b.kind === 'well' ? 2.28 : p.wall + p.peak;
    // The stall width already includes the awning. Only pitched roofs
    // need extra clearance for the overhanging eaves.
    const width = p.stall ? (p.counter!.w + 0.66) * p.scale : p.shell.w;
    let obscures = !this.open && stage.covers(p.shell, width, p.shell.d, high * p.scale, p.stall ? 0 : 0.25);
    if (focus && !this.open && !stage.lens.whole && !p.stall && this.b.kind !== 'well' && dist(focus, p.shell) < 16) {
      const { yaw, pitch } = stage.lens;
      // A level photo is parallel to the ground. Only foreground
      // structures within the neighbourhood can block the subject.
      const reach = Math.min(26, ((p.wall + p.peak) * p.scale - focus.y - 1) / Math.tan(Math.max(0.016, pitch)));
      for (let t = 0.22; t < reach; t += 0.48) {
        if (within(at(focus.x + Math.sin(yaw) * t, focus.z + Math.cos(yaw) * t), p.shell, 0.12)) {
          obscures = true;
          break;
        }
      }
    }
    this.fade(obscures, stage.season === 'winter');
    if (this.stand) this.stand.visible = !obscures;
    // The board on its awning goes with a small stall.
    if (this.plot && p.small) this.plot.visible = !obscures;
    if (this.shell && !this.open) {
      const { turn, lights, window, smoke } = this.shell;
      if (turn) turn.rotation.z = 0.458 - stage.time * 0.297;
      for (const o of window) o.visible = !this.dark && !obscures;
      for (const light of lights) light.show(stage, !this.dark && !obscures);
      smoke?.show(stage, !obscures && this.lit && (!this.dark || (this.plan.home && this.b.fire !== undefined)));
    }
    this.fire?.show(stage, this.lit);
    if (this.open)
      this.room!.update(stage, !this.dark, this.lit && (!this.dark || !!this.b.fire), this.workers.size > 0);
  }
}

export function note(key: string, value: string) {
  const data = document.body.dataset;
  if (data[key] !== value) data[key] = value;
}

export class Places {
  root: T.Group;
  all = new Map<string, House>();
  inspect?: string;
  // Use the town's current building footprints, including custom laws,
  // new construction and the smaller shells in older saves.
  views(vertical: boolean) {
    const buildings = [...this.all.values()].filter((h) => !h.b.site && h.b.condition > 0);
    const shots: Viewpoint[] = [];
    for (const kind of ['market', 'well', 'inn', 'mill', 'bakery'] as const) {
      const house = buildings.find((h) => h.b.kind === kind);
      if (!house) continue;
      const p = house.plan;
      const { x, z, w, d } = p.shell;
      const angle = vertical ? -0.084 : -0.29;
      if (kind === 'well') shots.push(['The well', x, 1.165, z, vertical ? 5.8 : 3.563, 0.583, 0.352]);
      else if (p.stall)
        shots.push([
          'Market stalls',
          x,
          1.52 * p.scale,
          z + d * 0.26,
          vertical ? 4.83 : 4.216,
          angle,
          vertical ? 0.532 : 0.358,
        ]);
      else {
        const sails = kind === 'mill' && !p.look && !house.open;
        const height = (p.wall + (sails ? 5.75 : p.peak)) * p.scale;
        const span = Math.max(w * (vertical ? 1.488 : 1.038), height * (vertical ? 1.629 : 1.476));
        const name = kind === 'inn' ? 'The inn' : kind === 'mill' ? 'The mill' : 'The bakery';
        shots.push([name, x, height * 0.542, z + d * 0.326, span, angle, house.open ? 0.836 : 0.253]);
      }
    }
    return shots;
  }
  constructor(
    private stage: Stage,
    private w: World
  ) {
    this.root = group(stage.scene);
  }
  sync(buildings: Place[], people: Map<string, CharacterView>) {
    let changed = false;
    const found = new Set(buildings.map((b) => b.id));
    for (const [id, h] of this.all)
      if (!found.has(id)) {
        release(h.root);
        this.all.delete(id);
        changed = true;
      }
    for (const b of buildings) {
      const trade = b.kind === 'house' && b.ownerId ? people.get(b.ownerId)?.job : undefined;
      const key = JSON.stringify([
        trade,
        b.kind,
        b.pos,
        b.size,
        b.first,
        b.condition <= 0,
        b.grade,
        b.works,
        b.site,
        !!b.goods,
        piecesOf(b),
      ]);
      const old = this.all.get(b.id);
      if (old && old.key === key) {
        old.sync(b);
        continue;
      }
      if (old) release(old.root);
      const house = new House(this.root, this.w, b, key, trade);
      if (old) {
        house.workers = old.workers;
        house.seats = old.seats;
        house.sleepers = old.sleepers;
        house.stands = old.stands;
        house.keepers = old.keepers;
        house.reveal(old.open);
      }
      this.all.set(b.id, house);
      changed = true;
    }
    note('hearths', String([...this.all.values()].filter((h) => h.hearth).length));
    if (changed) this.stage.lens.buildings([...this.all.values()].map((h) => h.plan.lot));
    return changed;
  }
  light(tick: number, people: Map<string, CharacterView>) {
    const dark = unlit(hoursOf(tick), [...this.all.keys()], [...people.values()]);
    for (const [id, h] of this.all) h.dark = dark.has(id);
    note('dark', [...dark].join(' '));
  }
  assign(people: Map<string, CharacterView>, streets: Streets, where?: Where) {
    const guests = new Map<string, CharacterView[]>(),
      sales = new Map<string, string[]>();
    for (const c of people.values()) {
      if (c.indoors) {
        const group = guests.get(c.indoors) ?? [];
        group.push(c);
        guests.set(c.indoors, group);
      }
      if (c.serves) {
        const group = sales.get(c.serves) ?? [];
        group.push(c.id);
        sales.set(c.serves, group);
      }
    }
    for (const [id, h] of this.all) {
      const who = guests.get(id) ?? [];
      h.keepers = keepPlaces(h.keepers, sales.get(id) ?? []);
      h.arrange(streets, where);
      const p = h.plan,
        capacity = p.beds.length + p.rolls.length;
      const sleeping = who.filter((v) => v.status !== 'awake').sort((a, b) => Number(!!b.ill) - Number(!!a.ill));
      h.sleepers = keepPlaces(
        h.sleepers,
        sleeping.map((v) => v.id),
        capacity
      );
      h.mats = [];
      for (const n of h.sleepers.values()) {
        const mat = p.rolls[n - p.beds.length]?.mat;
        if (mat) h.mats.push(mat);
      }
      h.standing = h.mats.length ? p.visitors.filter((s) => h.mats.every((m) => !within(s, m, 0.392))) : p.visitors;
      h.workers = keepPlaces(
        h.workers,
        who.filter((v) => v.making && v.status === 'awake').map((v) => v.id),
        1
      );
      const sitting = who.filter((v) => (v.status === 'awake' ? !v.making : h.sleepers.get(v.id)! >= capacity));
      h.seats = keepPlaces(
        h.seats,
        sitting.map((v) => v.id),
        p.seats.length
      );
      // Whoever has neither a seat nor the stove keeps their own place on the floor.
      const waiting = who.filter((v) => (h.workers.get(v.id) ?? 0) > 0 || h.seats.get(v.id)! >= p.seats.length);
      h.stands = keepPlaces(
        h.stands ?? new Map(),
        waiting.map((v) => v.id),
        h.standing.length
      );
    }
  }
  stop(h: House, v: CharacterView): Stop {
    const p = h.plan;
    const guest = () => h.standing[(h.stands?.get(v.id) ?? 0) % h.standing.length] ?? waypoint(p.threshold);
    if (v.status !== 'awake') {
      const n = h.sleepers.get(v.id) ?? 0;
      const rest = p.beds[n] ?? p.rolls[n - p.beds.length];
      if (rest) return rest;
      // A full inn can have more offline players than beds and floor
      // spaces combined. Doze upright without inventing a bed on a table.
    }
    if (v.making && v.status === 'awake') {
      const n = h.workers.get(v.id) ?? 0;
      if (n) return guest();
      if ((v.making.item === 'bread' || v.making.item === 'pie') && v.making.part === 2 && p.oven) return p.oven;
      return p.work ?? guest();
    }
    const n = h.seats.get(v.id) ?? 0;
    return p.seats[n] ?? guest();
  }
  show(now: number, followed: string | null, inside: Map<string, Set<string>>) {
    this.stage.rooms.length = 0;
    const rooms: string[] = [],
      looks: string[] = [],
      held: string[] = [];
    for (const [id, h] of this.all) {
      const here = inside.get(id);
      const watch = followed && !this.stage.lens.dragged && here?.has(followed);
      const open =
        id === this.inspect ||
        watch ||
        (!this.stage.lens.whole && h.workers.size > 0 && (!this.stage.lens.dragged || this.stage.lens.zoom >= 1.45));
      if (open) h.linger = now + 550;
      h.reveal(
        !!open ||
          (h.open &&
            ((!this.stage.paused && h.linger > now) ||
              (!!here?.size && [...here].some((w) => !h.workers.has(w) && !h.seats.has(w) && !h.sleepers.has(w)))))
      );
      if (h.open) {
        this.stage.rooms.push({ ...h.plan.shell, high: h.plan.wall * h.plan.scale });
        rooms.push(id);
        looks.push(
          ['room', h.plan.kind, h.plan.trade ?? '', h.plan.two ? 2 : 1, 'p' + h.plan.pieces.join('')].join('-')
        );
        if (h.room?.shown) held.push(h.room.shown);
      }
    }
    note('rooms', rooms.join(' '));
    note('looks', looks.join(' '));
    note('shelves', held.join(' '));
  }
  update(focus?: Position) {
    for (const h of this.all.values()) h.update(this.stage, focus);
  }
  dispose() {
    release(this.root);
  }
}
