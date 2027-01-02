import * as T from 'three';
import type { CharacterView, Creature } from '@metaville/shared';
import { spread, besideTrees, type ByTree } from '../crowd';
import { leap } from '../pets';
import { group, pi, release } from './art';
import { Beast } from './beasts';
import { figure, detail, appearance, type Figure } from './figure';
import { Pose } from './pose';
import { besideBushes, makeRoom, workAreas, fieldTask, fishes, implement, type Task } from './tasks';
import { Shore } from './shore';
import { Pickers, picks } from './picking';
import { crateOf, fetches, Fetchers } from './fetching';
import { note, Places, type House } from './places';
import { Streets, type Crate } from './paths';
import { LAIN, outline, seat, stepAside, STOOD, type Body, type Seat } from './sitting';
import { PASS_MS } from '../exchange';
import { handy, type Gesture } from './handover';
import { Ground } from './ground';
import { clutter, customerSpot, waitingSpot, type Pitch } from './shopfront';
import { along, at, dist, facing, tile, xyz, within, TILE, type Point, type Position, type World } from './space';
import { pass, type Passer } from './passing';
import { share, type Place } from './sharing';
import { Travel, type Destination } from './travel';
import type { Resources } from './nature';
import type { Stage } from './stage';

type Sign = { what: 'trade' | 'talk'; other?: string; from?: number; until: number };
/** Somebody goes to a counter to buy or fetch something, and stays until they
 * have it. The sale itself can be over before they have walked round the shop. */
type Errand = {
  shop: string;
  spot: Position;
  yaw: number;
  /** Where the seller stands, or would. */
  counter: Point;
  until: number;
  seller?: string;
  /** When it changed hands in the town, and when it is seen to. */
  sold?: number;
  met?: number;
  /** Since when it is their turn. Until then they wait beside the counter. */
  turn?: number;
  signs: string[];
};
const NONE: readonly Crate[] = [];
type Actor = {
  errand?: Errand;
  /** They see to a customer at this shop, whatever they mean to do next. */
  stays?: { shop: string; until: number };
  /** What they hand over or take just now. */
  gesture?: Gesture;
  /** Where they stay while something changes hands, for as long as they are on this tile. */
  planted?: { x: number; y: number; spot?: Position };
  /** The place they keep on their tile. */
  place?: Place;
  /** Where they stand on their tile. */
  aside?: { x: number; y: number; spot: Point };
  /** Where they sit on this tile. */
  seat?: Seat & { x: number; y: number };
  id: string;
  style: string;
  rig: Figure;
  travel: Travel;
  pose: Pose;
  sign?: Sign;
  /** Where they sell, or have just sold. */
  stall?: string;
  held?: House;
  shown?: string;
  knock?: { at: number; dx: number; dz: number };
  craft?: string;
};
export class Cast {
  root: T.Group;
  views = new Map<string, CharacterView>();
  residents = new Map<string, Actor>();
  creatures = new Map<string, Beast>();
  indoors = new Map<string, Set<string>>();
  streets: Streets;
  /** What they walk on outdoors. */
  ground: Ground;
  dirty = true;
  constructor(
    readonly stage: Stage,
    readonly w: World,
    readonly places: Places,
    readonly resources: Resources
  ) {
    this.root = group(stage.scene);
    this.streets = new Streets(w);
    this.ground = new Ground(w);
    this.shore = new Shore(this.ground);
  }
  sync(characters: CharacterView[], beasts: Creature[]) {
    const now = this.stage.now;
    // Deltas contain only the people who changed. Count new arrivals
    // against those already in town to avoid rebuilding on every tick.
    const compact = this.residents.size + characters.filter((c) => !this.residents.has(c.id)).length > 24;
    let jobs = false;
    for (const c of characters) {
      const before = this.views.get(c.id);
      this.views.set(c.id, c);
      if (before && before.job !== c.job) jobs = true;
      const a = this.residents.get(c.id),
        key = appearance(c);
      if (a?.style === key) continue;
      const rig = figure(this.root, c, a?.rig.fine ?? !compact);
      if (a) {
        a.pose.change(rig);
        release(a.rig.root);
        a.rig = rig;
        a.style = key;
      } else {
        const travel = new Travel(xyz(tile(c.pos)));
        this.residents.set(c.id, {
          id: c.id,
          style: key,
          rig,
          travel,
          pose: new Pose(this.root, rig, c.id, this.resources.furrows, this.ground),
        });
      }
    }
    for (const c of beasts) {
      const b = this.creatures.get(c.id);
      if (b && b.c.ownerId === c.ownerId && b.c.species === c.species && b.fades === undefined) b.sync(c, now);
      else {
        b?.dispose();
        this.creatures.set(c.id, new Beast(this.root, c, this.w));
      }
    }
    if (characters.length) this.dirty = true;
    return jobs;
  }
  remove(id: string) {
    const a = this.residents.get(id);
    if (a) {
      a.held?.room?.clear(id);
      a.pose.clear();
      release(a.rig.root);
      this.views.delete(id);
      this.residents.delete(id);
      this.dirty = true;
    }
    this.creatures.get(id)?.remove(this.stage.now, this.stage.still);
  }
  private cutters = new Map<string, ByTree>();
  private shore: Shore;
  private pickers = new Pickers();
  private fetchers = new Fetchers();
  /** Which of these people are still on their way to a counter for something
   * that has been sold to them already. */
  awaited(...ids: (string | undefined)[]) {
    return ids.some((id) => {
      const e = id ? this.residents.get(id)?.errand : undefined;
      return !!e && e.sold !== undefined && e.met === undefined;
    });
  }
  /** Something has changed hands: whoever is at a counter for it waits for it. */
  served(...ids: (string | undefined)[]) {
    for (const id of ids) {
      const e = id ? this.residents.get(id)?.errand : undefined;
      if (!e || e.met !== undefined) continue;
      e.sold ??= this.stage.now;
      this.residents.get(id!)!.travel.hurry();
    }
  }
  /** Where on the counter this customer deals with somebody who is not there
   * with them: busy inside, or called away. */
  over(customer: string | undefined, other: string | undefined, coin: boolean) {
    const a = customer ? this.residents.get(customer) : undefined,
      e = a?.errand;
    if (!e || e.met === undefined) return undefined;
    const b = other ? this.residents.get(other) : undefined;
    if (b && !b.travel.visit && dist(b.travel.pos, e.counter) < 1.5) return undefined;
    return this.places.all.get(e.shop)?.till(a!.travel.pos, coin);
  }
  /** Somebody else is served first, so they wait for their turn. */
  wait(id: string | undefined, ms: number, idle = false) {
    const a = id ? this.residents.get(id) : undefined,
      e = a?.errand;
    if (e?.met !== undefined) e.until = Math.max(e.until, ms + PASS_MS * 1.5 + 50);
    if (idle && a?.sign?.what === 'trade') a.sign = { what: 'trade', from: ms + 100, until: ms + SIGN };
  }
  /** Is one of them at a counter to buy or fetch something? */
  deals(...ids: (string | undefined)[]) {
    return ids.some((id) => !!id && !!this.residents.get(id)?.errand);
  }
  /** Now it changes hands. The sign over their heads stays until that is done. */
  begin(ids: string[], until: number) {
    for (const id of ids) {
      const a = this.residents.get(id),
        sign = a?.sign,
        e = a?.errand;
      if (sign?.what === 'trade') a!.sign = { what: 'trade', until };
      if (!e?.signs.length) continue;
      // No sign for a trade with somebody who has been called away.
      const by = e.seller ? this.residents.get(e.seller) : undefined;
      if (!by || dist(by.travel.pos, a!.travel.pos) < 5)
        for (const who of e.signs) {
          const actor = this.residents.get(who);
          if (actor) actor.sign = { what: 'trade', until };
        }
      e.signs = [];
    }
  }
  /** Two who are together and about to hand something over stay where they are, whoever comes by. At a counter they do so anyway. */
  plant(...ids: (string | undefined)[]) {
    const two = ids.flatMap((id) => {
      const a = id ? this.residents.get(id) : undefined,
        v = a && this.views.get(a.id)!;
      if (!a || !v || a.errand || a.stays || v.status !== 'awake' || v.indoors || v.serves || v.buys || a.travel.visit)
        return [];
      return [{ a, v }];
    });
    if (two.length < 2 || !handy(dist(tile(two[0].v.pos), tile(two[1].v.pos)), 1, 1)) return;
    // Who is down has not moved yet, even if they were about to.
    const spots = two.map(
        ({ a }) => a.planted?.spot ?? (a.travel.settled || a.pose.down ? { ...a.travel.pos } : undefined)
      ),
      [p, q] = spots,
      // Somebody may have pushed them too far apart just now. Then they step back to the middle of their tiles.
      keep = !p || !q || handy(dist(p, q), 1, 1);
    for (const [i, { a, v }] of two.entries())
      a.planted ??= { x: v.pos.x, y: v.pos.y, spot: keep ? spots[i] : undefined };
    this.dirty = true;
  }
  /** Nothing more changes hands between any but these. */
  release(ids: (string | undefined)[]) {
    for (const a of this.residents.values()) {
      if (!a.planted || ids.includes(a.id)) continue;
      a.planted = undefined;
      this.dirty = true;
    }
  }
  /** Is one of the two still on the last step to where they hand it over? */
  settling(...ids: (string | undefined)[]) {
    const two = ids.map((id) => (id ? this.residents.get(id) : undefined));
    return two.every((a) => a?.planted) && two.some((a) => !a!.travel.settled);
  }
  /** They stand where they can hand something over. */
  ready(id?: string) {
    const a = id ? this.residents.get(id) : undefined;
    return a && a.travel.settled && !a.travel.visit && this.views.get(a.id)?.status === 'awake' ? a : undefined;
  }
  /** Whoever has nothing else in hand can put something away. */
  idle(id?: string) {
    const a = this.ready(id),
      v = a && this.views.get(a.id)!;
    if (!a || !v || !a.rig.root.visible || a.pose.seated || v.making || v.works || v.felling || v.plays || v.bowls)
      return undefined;
    const { tool, aim } = a.travel.destination!.task;
    return tool || aim ? undefined : a;
  }
  private errands(ms: number) {
    for (const [id, a] of this.residents) {
      const e = a.errand;
      if (!e) continue;
      const v = this.views.get(id)!,
        buys = v.buys === e.shop;
      // Whoever is called away too far would have to fly after themselves.
      const place = tile(v.pos),
        gone = !buys && (dist(e.spot, place) > 22 || dist(a.travel.pos, place) > 28);
      if (e.sold === undefined) {
        if (buys) e.until = ms + 500;
      } else if (e.met === undefined) {
        e.until = Infinity;
        const since = e.turn === undefined ? undefined : Math.max(e.sold, e.turn);
        // Settled somewhere else does not count: the one who really sells may stand further along.
        const goal = a.travel.destination?.task.spot,
          there = a.travel.settled && !!goal && dist(goal, e.spot) < 0.05;
        if (gone || (since !== undefined && (there || ms - since > 12000))) {
          e.met = ms;
          this.dirty = true;
          e.until = ms + PASS_MS * 1.5 + 50;
        }
      }
      // The customer goes first, or both would walk round the shop together.
      const by = e.sold !== undefined && e.seller ? this.residents.get(e.seller) : undefined;
      if (by?.travel.destination?.task.counter === e.shop)
        by.stays = { shop: e.shop, until: Math.min(e.until, ms + 6000) + 2000 };
      if (ms > e.until || gone || v.status !== 'awake' || v.driver === 'human' || !this.places.all.has(e.shop)) {
        if (e.turn !== undefined) this.leaving.set(id, { spot: e.spot, until: ms + 1500 });
        a.errand = undefined;
        this.dirty = true;
      }
    }
    this.next(ms);
    for (const [id, a] of this.residents) {
      if (!a.stays) continue;
      const v = this.views.get(id)!;
      if (ms < a.stays.until && v.status === 'awake' && v.driver !== 'human' && dist(a.travel.pos, tile(v.pos)) < 24)
        continue;
      a.stays = undefined;
      this.dirty = true;
    }
  }
  /** Who has just been served, and still stands in the way of the next. */
  private leaving = new Map<string, { spot: Point; until: number }>();
  /** All who deal with the same seller, or help themselves at the same table. */
  private line(e: Pick<Errand, 'shop' | 'counter'>) {
    return [...this.residents.values()].filter(
      (o) => o.errand?.shop === e.shop && dist(o.errand.counter, e.counter) < 0.5
    );
  }
  private blocked(counter: Point) {
    return [...this.leaving.values()].some((l) => dist(l.spot, counter) < 2.5);
  }
  /** Whoever has waited longest steps up when the one before has gone. */
  private next(ms: number) {
    for (const [id, { spot, until }] of this.leaving) {
      const a = this.residents.get(id);
      if (!a || ms > until || dist(a.travel.pos, spot) > 0.75) this.leaving.delete(id);
    }
    for (const a of this.residents.values()) {
      const e = a.errand;
      if (!e || e.turn !== undefined || this.blocked(e.counter)) continue;
      const h = this.places.all.get(e.shop);
      if (h?.plan.counter && h.changing) {
        // The keepers take their places first.
        this.dirty = true;
        continue;
      }
      const line = this.line(e);
      if (line.some((o) => o.errand!.turn !== undefined)) continue;
      // Those who have paid come before those who still make up their minds.
      const first = line.reduce((x, y) => ((y.errand!.sold ?? Infinity) < (x.errand!.sold ?? Infinity) ? y : x));
      const mine = first.errand!;
      mine.turn = ms;
      const pitch = this.pitch(mine),
        spot = pitch && this.place(first, pitch, mine);
      if (spot) {
        mine.spot = xyz(spot);
        mine.yaw = facing(spot, pitch.spot);
      }
      this.dirty = true;
    }
  }
  private pitch({ shop, seller }: Pick<Errand, 'shop' | 'seller'>) {
    const h = this.places.all.get(shop),
      keeper = seller ? this.views.get(seller) : undefined;
    return h?.pitch(this.streets, keeper && seller, keeper && tile(keeper.pos));
  }
  /** Right before the seller when it is their turn, and else where they wait. */
  private place(a: Actor, pitch: Pitch, e: Pick<Errand, 'shop' | 'turn'>): Point | undefined {
    const { pos, visit } = a.travel,
      nodes = this.places.all.get(e.shop)?.nodes ?? [],
      taken: Point[] = [],
      standing: Point[] = [];
    for (const o of this.residents.values()) {
      if (o === a) continue;
      if (o.errand) taken.push(o.errand.spot);
      else if (o.travel.settled && !o.travel.visit && dist(o.travel.pos, pitch.spot) < 6) standing.push(o.travel.pos);
    }
    const reached = (p: Point) =>
      this.streets.open(p, 0.25) && (!!visit || (dist(pos, p) < 31 && !!this.streets.path(pos, p)));
    const free = (p: Point) => taken.every((o) => dist(o, p) > 0.6) && reached(p);
    const front =
      customerSpot(pitch, (p) => !clutter(p, nodes) && standing.every((o) => dist(o, p) > 0.5) && free(p)) ??
      customerSpot(pitch, free);
    if (e.turn !== undefined) return front;
    const first = this.line({ shop: e.shop, counter: pitch.spot }).find((o) => o.errand!.turn !== undefined),
      there = first?.errand!.spot ?? front ?? pitch.spot,
      away = first ? tile(this.views.get(first.id)!.pos) : undefined;
    return (
      waitingSpot(pitch, pos, there, away, [...taken, ...standing], reached, nodes) ??
      // No room beside it, so they wait where they are, if they have come that far. Else they first go on towards it.
      (!visit && dist(pos, pitch.spot) < 8 && free(pos) ? pos : front)
    );
  }
  /** Where they stand at the counter, kept for as long as they are there. */
  private customer(a: Actor, v: CharacterView, ms: number): Errand | undefined {
    const shop = v.buys;
    if (!shop || a.errand?.shop === shop || v.status !== 'awake' || v.driver === 'human') return a.errand;
    const h = this.places.all.get(shop),
      // The seller who has the fewest to see to.
      busy = (id: string) => [...this.residents.values()].filter((o) => o.errand?.seller === id).length,
      seller = h && [...h.keepers.keys()].sort((x, y) => busy(x) - busy(y))[0];
    const pitch = this.pitch({ shop, seller });
    if (!pitch) return a.errand;
    const alone = this.line({ shop, counter: pitch.spot }).every((o) => o === a) && !this.blocked(pitch.spot),
      turn = alone && !(h?.plan.counter && h.changing) ? ms : undefined,
      spot = this.place(a, pitch, { shop, turn });
    if (!spot) return a.errand;
    a.errand = {
      shop,
      spot: xyz(spot),
      yaw: facing(spot, pitch.spot),
      counter: pitch.spot,
      until: ms + 500,
      seller,
      turn,
      signs: [],
    };
    return a.errand;
  }
  /** The keepers of a stall move up when another comes or goes, or somebody
   * else than expected sells. Customers who have not been served follow. */
  private follow() {
    for (const a of this.residents.values()) {
      const e = a.errand;
      if (!e || e.met !== undefined) continue;
      if (this.places.all.get(e.shop)?.plan.counter) this.move(a, e);
    }
  }
  /** Over to where their seller stands now, or into the line there. */
  private move(a: Actor, e: Errand) {
    const pitch = this.pitch(e);
    if (!pitch || dist(pitch.spot, e.counter) < 0.05) return;
    e.counter = pitch.spot;
    if (this.line(e).some((o) => o !== a && o.errand!.turn !== undefined)) e.turn = undefined;
    else if (e.turn !== undefined) e.turn = this.stage.now;
    const spot = this.place(a, pitch, e) ?? e.spot;
    e.spot = xyz(spot);
    e.yaw = facing(spot, pitch.spot);
    this.dirty = true;
  }
  /** What those who fish were doing, and until when they stay at it. */
  private fished = new Map<string, { at: CharacterView; until: number }>();
  /** Between two catches the town lets them pause for a moment. They stay by the water then. */
  private between(views: Map<string, CharacterView>, ms: number) {
    const out = new Map<string, CharacterView>();
    for (const [id, v] of views) {
      if (fishes(v) && !v.indoors && !v.serves) {
        this.fished.set(id, { at: v, until: Infinity });
        continue;
      }
      const had = this.fished.get(id);
      if (!had) continue;
      const { works, doing, bare, pos } = had.at;
      if (had.until === Infinity) had.until = ms + (v.driver === 'human' ? 900 : 6000);
      const waits =
        v.doing === 'pausing' &&
        v.status === 'awake' &&
        v.pos.x === pos.x &&
        v.pos.y === pos.y &&
        !(
          v.indoors ||
          v.serves ||
          v.buys ||
          v.making ||
          v.felling ||
          v.works ||
          v.talks ||
          v.plays ||
          v.bowls ||
          v.skips
        );
      if (waits && ms < had.until) out.set(id, { ...v, works, doing, bare });
      else this.fished.delete(id);
    }
    for (const id of this.fished.keys()) if (!views.has(id)) this.fished.delete(id);
    return out;
  }
  /** Where the one is whom somebody keeps company or listens to. */
  private company(views: ReadonlyMap<string, CharacterView>, { id, travel }: Actor): Point | undefined {
    const name = /^(?:keeping (.+) company|listening to (.+) play)$/.exec(views.get(id)!.doing)?.slice(1).find(Boolean);
    if (!name) return undefined;
    return [...this.residents.values()]
      .filter((o) => o.id !== id && views.get(o.id)!.name === name && dist(o.travel.pos, travel.pos) < 6)
      .map((o) => o.travel.pos)
      .sort((a, b) => dist(a, travel.pos) - dist(b, travel.pos))[0];
  }
  /** Where the other one is, if both are out of doors and as close as people who speak with each other. */
  beside(id: string, other: string): Position | undefined {
    const [a, b] = [id, other].map((id) => this.residents.get(id));
    if (!a || !b || a.travel.visit || b.travel.visit || !b.rig.root.visible) return undefined;
    return dist(a.travel.pos, b.travel.pos) < TALK ? b.travel.pos : undefined;
  }
  /** With whom somebody speaks just now, or who gives something to whom or keeps them company. Rather the same one as
   * before. */
  companion(id: string, before?: string): string | undefined {
    const me = this.residents.get(id);
    if (!me) return undefined;
    const turned = ({ id, sign }: Actor, other: string) => {
      const { talks, doing } = this.views.get(id)!,
        { name } = this.views.get(other)!;
      if ((talks ?? (sign?.what === 'talk' && this.stage.now < sign.until ? sign.other : undefined)) === other)
        return 1;
      return [`giving ${name} `, `talking to ${name}`, `keeping ${name} company`, `listening to ${name}`].some((s) =>
        doing.startsWith(s)
      )
        ? 2
        : 9;
    };
    const near = [...this.residents.values()].flatMap((o) => {
      const p = o === me ? undefined : this.beside(id, o.id);
      if (!p || [id, o.id].some((id) => this.views.get(id)!.status !== 'awake')) return [];
      const rank = Math.min(turned(me, o.id), turned(o, id));
      return rank > 2 ? [] : [{ id: o.id, rank, far: o.id === before ? 0 : 1 + dist(me.travel.pos, p) }];
    });
    return near.sort((a, b) => a.rank - b.rank || a.far - b.far)[0]?.id;
  }
  /** Where along the bank each of those who fish stands. */
  private fishers(here: CharacterView[]) {
    const all = here.flatMap((v) => {
      const pool = fishes(v);
      return pool ? [{ id: v.id, pool, from: tile(v.pos), bare: !!v.bare }] : [];
    });
    if (!all.length) return this.shore.assign(all, this.streets);
    const standing = [...this.residents.values()]
      .filter((o) => o.travel.settled && !o.travel.visit && !all.some((v) => v.id === o.id))
      .flatMap((o) => outline(o.travel.pos, o.pose.down && o.seat ? o.travel.yaw : undefined));
    return this.shore.assign(
      all,
      this.streets,
      standing,
      [...this.resources.models.values()].map((m) => m.node)
    );
  }
  /** Where around a bush or a patch of herbs each of those who pick there stands. */
  private gatherers(here: CharacterView[]) {
    const all = here.flatMap((v) => {
      const node = picks(v);
      return node ? [{ id: v.id, node, at: tile(v.pos), from: this.residents.get(v.id)!.travel.pos }] : [];
    });
    if (!all.length) return this.pickers.assign(all, this.streets, this.resources.models);
    const standing = [...this.residents.values()]
      .filter((o) => o.travel.settled && !o.travel.visit && !all.some((v) => v.id === o.id))
      .flatMap((o) => outline(o.travel.pos, o.pose.down && o.seat ? o.travel.yaw : undefined));
    return this.pickers.assign(all, this.streets, this.resources.models, standing);
  }
  /** At which side of which crate each of those who pick something up stands. */
  private takers(here: CharacterView[], pickers: ReadonlyMap<string, { spot: Point }>) {
    const all = here.flatMap((v) => {
      const crate = fetches(v) ? crateOf(v, this.resources.crates ?? NONE) : undefined;
      return crate ? [{ id: v.id, crate, at: tile(v.pos), from: this.residents.get(v.id)!.travel.pos }] : [];
    });
    if (!all.length) return this.fetchers.assign(all, this.streets);
    const standing = [...this.residents.values()]
      .filter((o) => o.travel.settled && !o.travel.visit && !pickers.has(o.id) && !all.some((v) => v.id === o.id))
      .flatMap((o) => outline(o.travel.pos, o.pose.down && o.seat ? o.travel.yaw : undefined));
    return this.fetchers.assign(all, this.streets, [...standing, ...[...pickers.values()].map((p) => p.spot)]);
  }
  /** Crates do not stand in each other, and what somebody drops when they collapse is put down beside them. */
  private unload(here: CharacterView[]) {
    const settled = here.flatMap((v) => {
      const { travel } = this.residents.get(v.id)!;
      return travel.destination && travel.settled ? [{ travel, lies: v.status !== 'awake' }] : [];
    });
    this.resources.arrange?.(
      this.streets,
      settled.filter((o) => o.lies).map((o) => o.travel),
      settled.filter((o) => !o.lies).map((o) => o.travel.pos)
    );
  }
  private assign(ms: number) {
    // A shift can end while a customer is still on the way with the money.
    // Then whoever has sold to them stays until they have met.
    const views = new Map(this.views);
    for (const [id, { stays }] of this.residents) {
      const v = this.views.get(id)!;
      if (!stays || v.serves) continue;
      const { indoors: _, ...rest } = v;
      views.set(id, { ...rest, serves: stays.shop });
    }
    for (const [id, v] of this.between(views, ms)) views.set(id, v);
    const here = [...views.values()].filter((c) => !c.indoors && !c.serves);
    const crowd = share(
      here.map(({ id, pos, doing, status }) => {
        const { place: had, travel } = this.residents.get(id)!;
        return {
          id,
          ...pos,
          had,
          // Without the walking in between everybody is seen to stand on each tile.
          passes: !this.stage.still && status === 'awake' && WALKS.test(doing),
          from: at(travel.pos.x - tile(pos).x, travel.pos.z - tile(pos).z),
        };
      }),
      (p, off) => this.streets.open(at(tile(p).x + off.x, tile(p).z + off.z), 0.22)
    );
    for (const [id, a] of this.residents) {
      const off = crowd.get(id);
      a.place = !off ? undefined : { ...this.views.get(id)!.pos, off };
    }
    const workers = spread(here.filter((c) => c.making).map((c) => ({ id: c.id, ...c.pos })));
    this.cutters = besideTrees(
      this.cutters,
      here.flatMap((c) => (c.felling && !c.making ? [{ id: c.id, ...c.felling }] : []))
    );
    this.unload(here);
    this.streets.litter(this.resources.crates ?? NONE);
    const planted = new Map<Actor, Task>();
    const fishers = this.fishers(here),
      pickers = this.gatherers(here),
      takers = this.takers(here, pickers);
    const marks: string[] = [],
      outside: Task[] = [];
    const goals = new Map<Actor, Destination>();
    for (const h of this.places.all.values()) h.busy = false;
    for (const { errand: e } of this.residents.values()) {
      const h = e?.turn !== undefined ? this.places.all.get(e.shop) : undefined;
      if (h) h.busy = true;
    }
    this.places.assign(views, this.streets, (id) => this.residents.get(id)?.travel.pos);
    this.follow();
    for (const [id, a] of this.residents) {
      const v = views.get(id)!;
      const errand = this.customer(a, v, ms);
      if (errand) {
        const { spot, yaw, shop } = errand;
        goals.set(a, { task: { spot, yaw, scale: 1, buys: shop }, calm: true });
        continue;
      }
      const h = v.indoors ? this.places.all.get(v.indoors) : null;
      if (h?.available) {
        const goal = this.places.stop(h, v);
        const task: Task = { spot: h.plan.toWorld(goal), yaw: goal.face, scale: h.plan.scale };
        if (v.making && goal.aim) {
          task.tool = implement(v);
          const aim = { ...goal.aim };
          if (v.making.item === 'tool') aim.y += 0.52;
          task.aim = h.plan.toWorld(aim);
        }
        goals.set(a, { task, visit: { home: h, goal } });
        continue;
      }
      const by = this.cutters.get(id);
      const angle = by ? (by.side === 'left' ? -1 : 1) * [pi / 2 - 0.25, 0.53, 2.166, 2.91][by.n % 4] : 0;
      if (by) marks.push(id + ':' + by.side + ':' + by.n);
      // Whoever really leaves, or is called to something else, goes.
      if (a.planted && (a.planted.x !== v.pos.x || a.planted.y !== v.pos.y || v.status !== 'awake'))
        a.planted = undefined;
      const offset = a.planted ? 0 : v.making ? at((workers.get(id) ?? 0) * 0.0287, 0) : (crowd.get(id) ?? 0);
      const task = fieldTask(
        v,
        this.streets,
        this.places,
        this.resources,
        offset,
        angle,
        fishers.get(id),
        pickers.get(id),
        takers.get(id)
      );
      if (task.counter) {
        // Turn to whoever stands at the counter.
        const guest = [...this.residents.values()].find(
          (o) => o.errand?.seller === id && o.errand.turn !== undefined && o.travel.settled
        )?.errand;
        if (guest) task.yaw = facing(task.spot, guest.spot);
      }
      if (a.planted && !task.aim && !task.tool && !task.object && !task.counter && !task.animal) {
        planted.set(a, task);
        if (a.planted.spot) task.spot = { ...a.planted.spot };
      } else a.planted = undefined;
      outside.push(task);
      goals.set(a, { task });
    }
    this.streets.workAreas = workAreas(outside, this.streets);
    const guests = [...goals].flatMap(([a, { task, visit }]) => {
      const v = views.get(a.id)!,
        { x, y } = v.pos;
      if (
        visit ||
        a.errand ||
        task.aim ||
        task.tool ||
        task.object ||
        task.counter ||
        task.animal ||
        v.bowls ||
        v.skips
      )
        return [];
      const had = a.aside?.x === x && a.aside.y === y ? a.aside.spot : undefined;
      return [
        {
          a,
          x,
          y,
          task,
          from: a.travel.pos,
          sits:
            v.driver !== 'human' &&
            (/^(resting|keeping|listening)\b/.test(v.doing) || (v.doing === 'pausing' && a.pose.down)),
          lies: v.status !== 'awake',
          had,
        },
      ];
    });
    besideBushes(guests, outside, this.streets);
    for (const [a, task] of planted) task.spot = { ...(a.planted!.spot ??= { ...task.spot }) };
    const pairs = [...planted.values()].map((t) => t.spot);
    makeRoom(
      guests.filter(({ a }) => !planted.has(a)),
      [...pairs, ...[...pickers.values(), ...takers.values()].map((p) => p.spot)],
      this.streets
    );
    const sitters = guests
      .filter(({ sits, lies }) => sits && !lies)
      .map((g) => ({
        ...g,
        seat: g.a.seat?.x === g.x && g.a.seat.y === g.y ? g.a.seat : undefined,
        down: g.a.pose.down,
        stays: planted.has(g.a),
        company: this.company(views, g.a),
      }));
    // Those who pass by, or go after an animal, are not there for long.
    const sits = new Set(sitters.map((s) => s.task)),
      free = new Set(guests.map((g) => g.task)),
      passes = (a: Actor) => WALKS.test(views.get(a.id)!.doing);
    const fixed: Body[] = [...goals].flatMap(([a, { task: t, visit }]) => {
        const lies = views.get(a.id)!.status !== 'awake';
        if (visit || t.animal || (free.has(t) && !lies) || passes(a)) return [];
        return [{ spot: t.spot, yaw: t.yaw, reach: lies ? LAIN : STOOD }];
      }),
      bystanders = guests.filter(({ a, task, lies }) => !sits.has(task) && !lies && !planted.has(a) && !passes(a));
    const { seats, placed } = seat(
      sitters,
      fixed,
      bystanders.map(({ task: t }) => ({ spot: t.spot, yaw: t.yaw, reach: STOOD })),
      pairs,
      this.streets
    );
    stepAside(
      bystanders,
      placed,
      outside.map((t) => t.spot),
      this.streets
    );
    for (const a of goals.keys()) a.seat = undefined;
    for (const [{ a, x, y }, s] of seats) a.seat = { ...s, x, y };
    for (const { a, x, y, task } of guests) a.aside = { x, y, spot: task.spot };
    // Everybody keeps clear of the people in line, of those who sell, fish or pick, and of those who stand near a counter.
    const counters = [...goals.keys()].flatMap((a) => (a.errand ? [a.errand.counter] : []));
    this.streets.waiting = [...goals].flatMap(([a, { task, visit }]) =>
      !visit &&
      (a.errand ||
        planted.has(a) ||
        task.counter ||
        fishers.has(a.id) ||
        pickers.has(a.id) ||
        takers.has(a.id) ||
        counters.some((c) => dist(c, task.spot) < 6))
        ? [{ ...task.spot, w: 0.5, d: 0.5 }]
        : []
    );
    for (const [a, destination] of goals) {
      destination.passes = !destination.visit && !a.errand && !planted.has(a) && passes(a);
      a.travel.send(destination, this.streets, ms, this.stage.still);
      if (pairs.length && !planted.has(a)) a.travel.reroute(this.streets, pairs);
    }
    this.dirty = false;
    note('sides', marks.sort().join(' '));
  }
  // A busy square can contain a hundred people. Keep the nearest
  // portraits sharp without rebuilding a whole crowd on a camera cut.
  private detail(followed: string | null) {
    const { lens } = this.stage;
    const whole = this.residents.size <= 24;
    let promote: Actor | undefined, retire: Actor | undefined;
    let nearest = Infinity,
      furthest = 0;
    for (const a of this.residents.values()) {
      const gap = a.id === followed ? -1 : dist(a.travel.pos, lens.center);
      if (a.rig.fine) {
        if (!whole && gap > furthest && (lens.span > 14 || gap > 12)) {
          furthest = gap;
          retire = a;
        }
      } else if (gap < nearest && (whole || gap < 0 || (lens.span < 10 && gap < 8))) {
        nearest = gap;
        promote = a;
      }
    }
    const actor = promote ?? retire;
    if (actor) detail(actor.rig, this.views.get(actor.id)!, !!promote);
  }
  /** Two who go to the same counter do not walk through each other: the one behind slows down. */
  private pace(a: Actor) {
    // Also while they go away from it.
    a.stall = this.views.get(a.id)?.serves ?? (a.travel.moving ? a.stall : undefined);
    const shop = a.stall;
    if (!shop || !a.travel.moving) return 1;
    // How far ahead of them the other is.
    const ahead = ({ travel: m }: Actor, { travel: o }: Actor) =>
      (o.pos.x - m.pos.x) * Math.sin(m.yaw) + (o.pos.z - m.pos.z) * Math.cos(m.yaw);
    let pace = 1;
    for (const o of this.residents.values()) {
      if (o === a || !o.travel.moving || o.stall !== shop) continue;
      const gap = dist(a.travel.pos, o.travel.pos);
      if (gap > 1.1 || ahead(a, o) < -0.05 || (ahead(o, a) > -0.05 && a.id < o.id)) continue;
      pace = Math.min(pace, Math.max(0.1, (gap - 0.5) / 0.6));
    }
    return pace;
  }
  /** Whoever walks in the street goes round those who stand, sit or lie there, and makes room for those who come. */
  private pass() {
    const all: Passer[] = [],
      walkers: [Travel, Passer][] = [];
    for (const a of this.residents.values()) {
      const { travel: t, pose, id } = a;
      if (t.visit || !t.destination) continue;
      const walks = t.abroad && !pose.down,
        lies = this.views.get(id)!.status !== 'awake',
        p: Passer = {
          id,
          route: walks
            ? t.ahead
            : lies
              ? LAIN.map((d) => along(t.pos, t.yaw, d))
              : outline(t.pos, pose.down && a.seat ? t.yaw : undefined),
          lean: walks ? t.lean : at(0, 0),
          side: t.side,
          chosen: t.chosen,
          walks,
          yaw: t.way,
          speed: t.speed,
        };
      all.push(p);
      // At a counter and for a gift everybody has a place of their own already.
      if (walks && !a.errand && !a.planted && !t.destination.task.counter) walkers.push([t, p]);
      else t.ease();
    }
    for (const [t, p] of walkers) Object.assign(t, pass(p, all, this.streets));
  }
  advance(ms: number, dt: number, followed: string | null) {
    this.errands(ms);
    for (const { until } of this.fished.values()) if (ms >= until) this.dirty = true;
    if (this.dirty) this.assign(ms);
    this.indoors.clear();
    this.detail(followed);
    if (dt && !this.stage.still) this.pass();
    for (const a of this.residents.values()) {
      const tr = a.travel;
      tr.step(dt * this.pace(a), this.stage.still, a.pose.down);
      const home = tr.visit ?? tr.destination?.visit?.home;
      if (home) {
        const id = home.b.id;
        if (!this.indoors.has(id)) this.indoors.set(id, new Set());
        this.indoors.get(id)!.add(a.id);
      }
      if (a.held && (!tr.settled || a.held !== home)) {
        a.held.room?.clear(a.id);
        a.held = undefined;
        a.craft = undefined;
      }
    }
    this.places.show(ms, followed, this.indoors);
    for (const [id, b] of this.creatures)
      if (!b.update(this.stage, ms, dt)) {
        b.dispose();
        this.creatures.delete(id);
      }
  }
  draw(ms: number, dt: number) {
    const chips: string[] = [],
      busy: string[] = [],
      fires: string[] = [],
      heads: string[] = [],
      by: string[] = [];
    for (const [id, a] of this.residents) {
      const { travel: m, pose, rig, sign } = a;
      const v = this.views.get(id)!,
        goal = m.destination!,
        t = goal.task,
        b = m.visit;
      if (m.settled && b?.room && goal.visit) {
        const stop = goal.visit.goal;
        const key = [v.making?.item, v.making?.part, stop.pose, stop.x, stop.z].join('/');
        if (key !== a.craft) {
          a.held?.room?.clear(id);
          a.held = b;
          if (stop.pose === 'bed' || stop.pose === 'roll') b.room.lay(id, stop, stop.pose === 'roll');
          else if (v.making) b.room.work(id, stop, v.making.item, v.making.part);
          a.craft = key;
        }
      }
      const talk = v.talks ?? (sign?.what === 'talk' && ms < sign.until ? sign.other : undefined);
      const other = talk ? this.residents.get(talk)?.travel.pos : undefined;
      const near =
        other && v.status === 'awake' && this.views.get(talk!)?.status === 'awake' && dist(m.pos, other) < TALK;
      if (sign && (ms >= sign.until || (sign.what === 'talk' && !near))) a.sign = undefined;
      // Whoever sits looks at those they keep company, too.
      const turns =
        near && !t.tool && !v.serves ? other : pose.down && a.seat?.company ? xyz(a.seat.company) : undefined;
      const aim = t.animal ? this.creatures.get(t.animal)?.aim() : turns;
      pose.draw(v, m, this.stage, ms, dt, aim, a.gesture);
      if (a.knock) {
        const blow = leap(ms - a.knock.at, this.stage.still);
        if (blow) {
          const d = blow.flinch * 0.031;
          rig.root.position.x += a.knock.dx * d;
          rig.root.position.z += a.knock.dz * d;
          rig.body.rotation.z = blow.flinch * 0.038;
        } else a.knock = undefined;
      }
      a.shown =
        !rig.root.visible || v.status !== 'awake'
          ? undefined
          : v.plays
            ? 'tune'
            : sign?.what === 'trade' && ms < sign.until && ms >= (sign.from ?? 0)
              ? 'trade'
              : near
                ? 'talk'
                : undefined;
      if (a.shown) heads.push(a.shown + ':' + id);
      if (t.fire && m.settled) fires.push(id);
      if (pose.working) busy.push(id);
      if (t.felling) by.push(id);
      if (t.felling && pose.chips) chips.push(id);
    }
    note('cooking', fires.join(' '));
    note('pieces', busy.join(' '));
    note('beside', by.join(' '));
    note('chips', chips.join(' '));
    note('over', heads.join(' '));
  }
  talk(a: string, b: string) {
    const until = this.stage.now + 4645;
    for (const [id, other] of [
      [a, b],
      [b, a],
    ]) {
      const resident = this.residents.get(id);
      if (resident) resident.sign = { what: 'talk', other, until };
    }
  }
  deal(a?: string, b?: string, shop?: string, keeper?: string) {
    const until = this.stage.now + SIGN;
    const errand = b ? this.residents.get(b)?.errand : undefined,
      seller = keeper ?? a;
    if (errand && seller && this.residents.get(seller)?.travel.destination?.task.counter === errand.shop) {
      errand.seller = seller;
      // They may have come to another keeper of the same shop.
      if (errand.met === undefined) this.move(this.residents.get(b!)!, errand);
    }
    const counters = [...this.places.all.values()].filter(
      (h) => !h.b.site && (shop ? h.b.id === shop : h.b.kind === 'market')
    );
    // Remote owners get paid too. Only show a trade over the people who
    // were at the counter or within dealing distance of one another.
    for (const [id, other] of [
      [keeper ?? a, b],
      [b, keeper ?? a],
    ]) {
      const person = id ? this.views.get(id) : undefined;
      if (!person || person.status !== 'awake') continue;
      const there = other ? this.views.get(other) : undefined;
      const { pos } = person;
      const nearby = there?.status === 'awake' && Math.abs(there.pos.x - pos.x) + Math.abs(there.pos.y - pos.y) <= 3;
      if (nearby || counters.some((h) => within(tile(pos), h.plan.lot, TILE * 2))) {
        if (errand && this.awaited(b)) errand.signs.push(person.id);
        else this.residents.get(person.id)!.sign = { what: 'trade', until };
      }
    }
  }
  pounce(victim: string, species: string, id?: string) {
    const a = this.residents.get(victim);
    if (!a) return;
    const p = a.travel.pos;
    const beast =
      (id ? this.creatures.get(id) : null) ??
      [...this.creatures.values()]
        .filter((b) => b.c.species === species)
        .sort((a, b) => dist(a.aim(), p) - dist(b.aim(), p))[0];
    if (!beast) return;
    const spot = beast.aim(),
      d = dist(p, spot);
    if (d > TALK * 2.4) return;
    const at = this.stage.now;
    beast.struck = { at, to: { ...p } };
    a.knock = { at, dx: (p.x - spot.x) / (d || 1), dz: (p.z - spot.z) / (d || 1) };
  }
  dispose() {
    for (const a of this.residents.values()) a.pose.clear();
    for (const b of this.creatures.values()) b.dispose();
    release(this.root);
  }
}
const TALK = 3.21;
/** What the town says of somebody who is on the move. */
const WALKS = /^(walking|on the way|out for)\b/;
/** How long a sign stays over somebody's head. */
const SIGN = 4132;
