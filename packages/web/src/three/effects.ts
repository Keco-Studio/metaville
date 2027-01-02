import * as T from 'three';
import { TICKS_PER_DAY, type Disaster, type AreaView } from '@metaville/shared';
import { PASS_MS, type Passing } from '../exchange';
import { burning, marksOf } from '../weather';
import { Art, group, mat, pi, release, seeded, wood } from './art';
import { arrow } from './implements';
import { gesture, handy, passed, pocket, shown } from './handover';
import { Route } from './route';
import { good } from './goods';
import { note } from './places';
import type { Cast } from './cast';
import { Hearth, type Stage } from './stage';
import { TILE, at, clamp, dist, mix, type Point, type Things, type World } from './space';

type Flight = {
  start: T.Vector3;
  end: T.Vector3;
  model: T.Group;
  at: number;
  duration: number;
  arc: number;
  deal?: Passing;
  lag?: number;
  /** All that changes hands in one deal. */
  batch?: Passing[];
  /** The first of them has been handed over, or is just now. */
  begun?: boolean;
  /** From hand to hand, by people who stand together. */
  close?: boolean;
  /** Since when it waits for somebody to get up. */
  waits?: number;
  /** Who puts it away by themselves, if the other is far off. */
  who?: string;
};
const forward = new T.Vector3(0, 0, 1),
  velocity = new T.Vector3();
/** How long something waits for somebody to get up, in milliseconds. */
const PATIENCE = 4000;
export class Effects {
  root: T.Group;
  private flights: Flight[] = [];
  private marker?: T.Mesh<T.RingGeometry, T.MeshBasicMaterial>;
  private placed = 0;
  private route?: Route;
  private scars: World['scars'];
  private marked?: T.Group;
  private previous = '';
  private fires: { where: Hearth; tick: number }[] = [];
  private boundaries?: T.Group;
  areas: AreaView[] = [];
  constructor(
    private stage: Stage,
    private cast: Cast,
    private world: World
  ) {
    this.root = group(stage.scene);
    this.scars = world.scars.slice();
  }
  indicate(target: Point, ok: boolean) {
    if (!this.marker) {
      this.marker = new T.Mesh(
        new T.RingGeometry(0.501, 0.633, 42),
        new T.MeshBasicMaterial({ transparent: true, depthWrite: false })
      );
      this.marker.rotation.x = -Math.PI / 2;
      this.root.add(this.marker);
    }
    this.marker.position.set(target.x, 0.138, target.z);
    this.marker.material.color.set(ok ? '#fff2a3' : '#ff613c');
    this.marker.visible = true;
    this.placed = performance.now();
  }
  pass(all: Passing[]) {
    // Coins follow the goods. Either participant can appear in a future
    // frame or step behind a wall while the handover is in progress.
    const now = this.stage.now;
    for (const { from, to } of all) this.cast.served(from, to);
    for (const [i, deal] of all.entries()) {
      if (this.flights.length >= 64) break;
      const model = group(this.root),
        a = new Art();
      good(a, deal.what, 0, 0, 0, 1);
      a.mesh(model, mat, false);
      model.visible = false;
      this.flights.push({
        model,
        start: new T.Vector3(),
        end: new T.Vector3(),
        deal,
        batch: all,
        lag: i * PASS_MS * 0.5,
        at: now + i * PASS_MS * 0.5,
        duration: PASS_MS,
        arc: 0,
      });
      this.cast.plant(deal.from, deal.to);
    }
    this.tell();
  }
  /** The two sides of a deal. Whoever is not at the counter has it handed
   * over there for them. */
  private sides({ from, to, what }: Passing) {
    const coin = what === 'coin',
      left = this.cast.over(to, from, coin),
      right = this.cast.over(from, to, coin);
    return {
      giver: left ? undefined : this.cast.ready(from),
      taker: right ? undefined : this.cast.ready(to),
      left,
      right,
    };
  }
  private near(deal: Passing) {
    const { giver, taker, left, right } = this.sides(deal);
    if (giver && taker) {
      const { pos, scale } = giver.travel;
      return handy(dist(pos, taker.travel.pos), scale, taker.travel.scale);
    }
    return !!((giver && right) || (taker && left));
  }
  /** With whom somebody hands something over, from when they stand together for it until it is done. */
  partner(id: string): string | undefined {
    const mine = this.flights.filter(
      ({ deal, close }) => deal && close !== false && (deal.from === id || deal.to === id) && this.near(deal)
    );
    const { deal } = mine.find((f) => f.begun) ?? mine[0] ?? {};
    const other = deal && (deal.from === id ? deal.to : deal.from);
    return other && this.cast.beside(id, other) ? other : undefined;
  }
  private pair(deal: Passing) {
    const { giver, taker } = this.sides(deal);
    return [giver, taker].filter((a) => a !== undefined);
  }
  /** Who of them still has to get up for it. If the other has gone, that is only who gets up already, to put it away. */
  private low(deal: Passing) {
    if (this.near(deal)) return this.pair(deal).filter((a) => a.pose.down);
    const a = this.cast.idle(deal.to);
    return a?.pose.down ? [a] : [];
  }
  /** One deal after the other for everybody, and only then the next customer. */
  private turns(now: number) {
    for (const a of this.cast.residents.values()) {
      a.gesture = undefined;
      a.pose.up = false;
    }
    this.cast.release(this.flights.flatMap(({ deal }) => (deal ? [deal.from, deal.to] : [])));
    const busy = new Map<string, Passing[]>();
    const claim = (f: Flight) => {
      for (const id of [f.deal!.from, f.deal!.to]) if (id) busy.set(id, f.batch!);
    };
    // Those who have begun come first, whoever asked before. Nobody at a
    // counter has to do with two people at once, even if something is thrown.
    for (const f of this.flights)
      if (f.begun && (f.close !== false || this.cast.deals(f.deal!.from, f.deal!.to))) claim(f);
    for (const f of this.flights) {
      if (!f.deal) continue;
      const { from, to } = f.deal;
      // Nothing changes hands before the customer is at the counter.
      if (this.cast.awaited(from, to)) f.at = now + 1 + (f.lag ?? 0);
      const ids = [from, to].filter((id) => id !== undefined);
      if (f.close === undefined && ids.some((id) => busy.has(id) && busy.get(id) !== f.batch)) {
        f.at = now + 1 + (f.lag ?? 0);
        for (const id of ids) this.cast.wait(id, now, !busy.has(id));
      }
      // Nor before both are on their feet.
      if (f.close === undefined && (!f.begun || f.waits !== undefined)) {
        const low = this.low(f.deal);
        if ((low.length || this.cast.settling(from, to)) && now - (f.waits ?? now) < PATIENCE) {
          f.waits ??= now;
          if (!f.begun) {
            f.at = now + 1 + (f.lag ?? 0);
            for (const id of ids) this.cast.wait(id, now, !busy.has(id));
          }
        }
        // They stay up until the last thing of the deal has changed hands.
        if (f.waits !== undefined) for (const a of this.pair(f.deal)) a.pose.up = true;
      }
      if (f.close === undefined && now >= f.at) {
        f.close = this.near(f.deal);
        if (f.close) {
          // First the goods, then the money, in the same time as before.
          f.at += (f.lag ?? 0) * 0.5;
          f.duration = PASS_MS * 0.75;
        } else {
          f.duration = PASS_MS * 0.5;
          f.who = this.receiver(f, now);
        }
        if (!f.begun) {
          const n = f.batch!.length;
          this.cast.begin(ids, now + PASS_MS * (f.close ? 0.75 * n : 0.5 * n));
          for (const o of this.flights) if (o.batch === f.batch) o.begun = true;
        }
      }
      if (f.close || (f.begun && this.cast.deals(from, to))) claim(f);
    }
  }
  /** From hand to hand. Returns false when one of them has left. */
  private handOver(f: Flight, k: number) {
    const { deal, model, start, end } = f;
    const { giver, taker, left, right } = this.sides(deal!);
    if ((!giver && !left) || (!taker && !right) || (!giver && !taker)) return false;
    const coin = deal!.what === 'coin';
    const a = giver?.travel.pos ?? left!,
      b = taker?.travel.pos ?? right!;
    // Something on a table is as far away as an arm is long.
    const mine = giver?.travel.scale ?? 0,
      other = taker?.travel.scale ?? 0;
    const gap = dist(a, b);
    if (giver && taker && !handy(gap, mine, other)) return false;
    if (giver)
      giver.gesture = { ...gesture(k, true, gap, mine, other, b, !coin), high: right && right.y / mine + 0.04 };
    if (taker)
      taker.gesture = { ...gesture(k, false, gap, other, mine, a, !coin), high: left && left.y / other + 0.04 };
    // The hands were drawn just now, so the thing is exactly where they are.
    const from = giver?.pose.held,
      to = taker?.pose.held;
    model.visible = !!(from || to);
    if (from) start.copy(from);
    if (to) end.copy(to);
    // On the counter it lies on the cloth, or in the box for the money.
    if (!from) start.copy(left ?? end);
    if (!to) end.copy(right ?? start);
    const t = passed(k);
    model.position.lerpVectors(start, end, t);
    // From the counter it is lifted first, over whatever stands beside it.
    const lift = from && to ? 0.16 * Math.max(0, start.distanceTo(end) - 0.1) : 0.12;
    model.position.y += 4 * t * (1 - t) * lift;
    model.rotation.set(0, Math.atan2(b.x - a.x, b.z - a.z), 0);
    // What nobody holds out lies on the counter until it is taken, and stays there when it is left.
    const size = (coin ? 0.34 : 0.6) * mix(mine || other, other || mine, t);
    const seen = !giver
      ? Math.min(shown(k), passed(k + 0.1))
      : !taker
        ? Math.min(shown(k), 1 - passed(k - 0.1))
        : shown(k);
    model.scale.setScalar(Math.max(0.001, size * seen));
    return true;
  }
  /** Nothing flies through the town. Whoever gets something from far away puts
   * it away by themselves, unless they are on their way or have their hands full. */
  private receive(f: Flight, k: number) {
    const { model, deal, who } = f,
      a = who ? this.cast.idle(who) : undefined;
    model.visible = false;
    if (
      !a ||
      this.flights.some((o) => o.close && o.at <= this.stage.now && (o.deal!.from === who || o.deal!.to === who))
    )
      return;
    const { pos, scale } = a.travel,
      yaw = a.rig.root.rotation.y,
      coin = deal!.what === 'coin';
    a.gesture = pocket(k, at(pos.x + Math.sin(yaw), pos.z + Math.cos(yaw)), !coin);
    if (!a.pose.held) return;
    model.visible = true;
    model.position.copy(a.pose.held);
    model.rotation.set(0, yaw, 0);
    model.scale.setScalar(Math.max(0.001, (coin ? 0.34 : 0.6) * scale * shown(k)));
  }
  /** They put away one thing at a time. What comes meanwhile is not shown. */
  private receiver(f: Flight, now: number) {
    const id = f.deal!.to;
    return this.flights.some((o) => o !== f && o.who && o.who === id && now < o.at + o.duration) ? undefined : id;
  }
  private tell() {
    note('passing', this.flights.flatMap((f) => (f.deal ? [f.deal.what] : [])).join(' '));
  }
  loose(who: string, beast: string, hit: boolean) {
    const actor = this.cast.residents.get(who),
      b = this.cast.creatures.get(beast);
    if (!actor || !b || this.stage.still) return;
    const at = this.stage.now;
    const start = actor.pose.release(at),
      end = new T.Vector3().copy(b.aim());
    const delta = end.clone().sub(start).normalize();
    if (!hit) {
      end.addScaledVector(delta, 3.05);
      end.y = 0.12;
    } else end.addScaledVector(delta, -0.967);
    const model = arrow(this.root);
    this.flights.push({ start, end, at, model, arc: hit ? 0.173 : 1.292, duration: hit ? 412 : 628 });
    if (hit) b.fades = Math.max(at + 412, b.fades ?? 0);
  }
  strike(kind: Disaster['kind'], tick: number) {
    if (!this.scars.some((d) => d.kind === kind && d.tick === tick)) this.scars.push({ kind, tick });
  }
  marks(tick: number, things: Things) {
    this.scars = this.scars.filter((d) => tick - d.tick < TICKS_PER_DAY);
    const key =
      this.scars.map((d) => d.kind + d.tick).join(',') +
      (this.scars.length
        ? things.nodes
            .filter((n) => n.kind === 'tree' && n.amount <= 0)
            .map((n) => n.id)
            .join(':')
        : '');
    if (key === this.previous) return;
    this.previous = key;
    this.fires = [];
    if (this.marked) release(this.marked);
    const g = (this.marked = group(this.root)),
      a = new Art();
    for (const event of this.scars) {
      const kind = event.kind;
      for (const m of marksOf(kind, { ...this.world, ...things })) {
        const x = m.x * TILE,
          z = m.y * TILE,
          r = seeded(m.v + 7833);
        if (kind === 'wildfire') {
          this.fires.push({ where: new Hearth(g, x, 0.434, z, 'fire', 1.614), tick: event.tick });
          a.cyl('#45312b', x, 0.047, z, 0.951, 0.793, 0.069, 9);
        } else if (kind === 'quake') {
          let px = x - 0.8,
            pz = z;
          for (let j = 0; j < 6; j++) {
            const qx = px + 0.356,
              qz = pz + (r() - 0.5) * 0.643;
            a.beam('#573d31', [px, 0.051, pz], [qx, 0.051, qz], 0.062, 0.044);
            px = qx;
            pz = qz;
          }
        } else if (kind === 'flood') {
          a.lump('#7fa8a8', x, 0.028, z, 1.532, 0.118, 1.181, r() * pi, 1);
        } else
          for (let i = 0; i < 9; i++) {
            const u = x + r() - 0.5;
            a.beam('#80653d', [u, 0.07, z], [u + r() * 0.421, r() * 0.836, z + 0.129], 0.057, 0.034);
          }
      }
    }
    a.mesh(g, mat, false);
  }
  plan(areas: AreaView[]) {
    if (JSON.stringify(areas) === JSON.stringify(this.areas)) return;
    this.areas = areas;
    if (this.boundaries) release(this.boundaries);
    if (!areas.length) return;
    const g = (this.boundaries = group(this.root)),
      a = new Art();
    for (const area of areas) {
      const x = area.x * TILE,
        z = area.y * TILE,
        w = area.w * TILE,
        d = area.h * TILE;
      const color =
        area.use === 'farms'
          ? '#eeae42'
          : area.use === 'homes'
            ? '#bc422d'
            : area.use === 'works'
              ? '#49748b'
              : '#47825c';
      for (const u of [0, 1]) {
        for (const v of [0, 1]) {
          a.box(wood, x + u * w, 0.437, z + v * d, 0.139, 0.924, 0.137);
          a.box(color, x + u * w, 0.876, z + v * d, 0.173, 0.252, 0.179);
        }
        for (let j = 0; j < w - 0.44; j += 0.875) a.box(color, x + j + 0.31, 0.052, z + u * d, 0.581, 0.062, 0.148);
        for (let j = 0; j < d - 0.44; j += 0.875) a.box(color, x + u * w, 0.052, z + j + 0.32, 0.148, 0.062, 0.581);
      }
    }
    a.mesh(g);
  }
  update(now: number, tick: number, visitor: string | null = null) {
    if (visitor || this.route) {
      const route = (this.route ??= new Route(this.root));
      const actor = visitor ? this.cast.residents.get(visitor) : undefined;
      if (actor?.rig.root.visible && (actor.travel.moving || this.cast.views.get(actor.id)?.status === 'awake')) {
        const { pos, queue, scale } = actor.travel;
        route.show(actor.rig.root.position, scale);
        if (!this.stage.lens.dragged) route.path(pos, queue);
      } else route.show(null);
    }
    if (this.marker?.visible) {
      const t = clamp((performance.now() - this.placed) / 1160, 0, 1);
      this.marker.visible = t < 1 && this.stage.lens.controlled;
      this.marker.scale.setScalar(this.stage.still ? 1 : 0.616 + 0.601 * Math.sin((Math.min(1, t * 4) * Math.PI) / 2));
      this.marker.material.opacity = this.stage.still ? 1 : Math.min(1, (1 - t) * 2);
    }
    let n = 0;
    for (const f of this.fires) {
      const active = burning(tick - f.tick, this.stage.weather);
      f.where.show(this.stage, active);
      if (active) n++;
    }
    note('fires', String(n));
    this.turns(now);
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i];
      const k = clamp((now - f.at) / f.duration, 0, 1);
      const over = k === 1 || (f.close && now >= f.at && !this.handOver(f, this.stage.still ? 0.5 : k));
      if (over) {
        release(f.model);
        this.flights.splice(i, 1);
        this.tell();
        continue;
      }
      if (now < f.at) continue;
      if (f.close) continue;
      if (f.deal) this.receive(f, this.stage.still ? 0.5 : k);
      else {
        const t = k;
        f.model.position.lerpVectors(f.start, f.end, t);
        f.model.position.y += 4 * t * (1 - t) * f.arc;
        velocity.subVectors(f.end, f.start);
        // Ease the tilt into the arc so the arrow does not pop upward
        // when the drawn shaft is exchanged for the flying one.
        velocity.y += 4 * (1 - 2 * t) * f.arc * Math.min(1, t * 6);
        f.model.quaternion.setFromUnitVectors(forward, velocity.normalize());
      }
    }
  }
  dispose() {
    this.route?.dispose();
    this.marker?.material.dispose();
    release(this.root);
  }
}
