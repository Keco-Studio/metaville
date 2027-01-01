import * as T from 'three';
import { TICKS_PER_DAY, type Disaster, type AreaView } from '@metaville/shared';
import { PASS_MS, type Passing } from '../exchange';
import { burning, marksOf } from '../weather';
import { Art, group, mat, pi, release, seeded, wood } from './art';
import { arrow } from './implements';
import { Route } from './route';
import { good } from './goods';
import { note } from './places';
import type { Cast } from './cast';
import { Hearth, type Stage } from './stage';
import { TILE, clamp, type Point, type Things, type World } from './space';

type Flight = {
  start: T.Vector3;
  end: T.Vector3;
  model: T.Group;
  at: number;
  duration: number;
  arc: number;
  deal?: Passing;
};
const forward = new T.Vector3(0, 0, 1),
  velocity = new T.Vector3();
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
  private hand(out: T.Vector3, id?: string) {
    const a = id ? this.cast.residents.get(id) : undefined;
    if (!a?.rig.root.visible) return false;
    const { pos, scale } = a.travel;
    out.set(pos.x, pos.y + 0.94 * scale, pos.z);
    return true;
  }
  pass(all: Passing[]) {
    // Coins follow the goods. Either participant can appear in a future
    // frame or step behind a wall while the handover is in progress.
    const now = this.stage.now;
    for (const [i, deal] of all.entries()) {
      if (this.flights.length >= 64) break;
      const model = group(this.root),
        a = new Art();
      good(a, deal.what, 0, 0, 0, 1.286);
      a.mesh(model, mat, false);
      model.visible = false;
      this.flights.push({
        model,
        start: new T.Vector3(),
        end: new T.Vector3(),
        deal,
        at: now + i * PASS_MS * 0.5,
        duration: PASS_MS,
        arc: deal.what === 'coin' ? 2.44 : 1.596,
      });
    }
    this.tell();
  }
  private transfer(f: Flight, k: number) {
    const { start, end, deal, model } = f;
    const from = this.hand(start, deal!.from),
      to = this.hand(end, deal!.to);
    model.visible = from || to;
    if (!model.visible) return;
    let part = k;
    if (from && to && start.distanceTo(end) < 15.75) {
      const t = k * k * (3 - 2 * k);
      model.position.lerpVectors(start, end, t);
      model.position.y += 4 * k * (1 - k) * f.arc;
    } else {
      // On a remote sale the seller sees the goods go and the buyer
      // receives them, even if they are at opposite ends of the valley.
      if (from && to) part = (k * 2) % 1;
      if (from && (!to || k < 0.5)) {
        const theta = this.stage.lens.yaw;
        model.position.copy(start);
        model.position.x += Math.cos(theta) * part * 1.82;
        model.position.z -= Math.sin(theta) * part * 1.82;
        model.position.y += Math.sin(pi * part) * 1.16;
      } else {
        model.position.copy(end);
        model.position.y += 1.8 + 0.84 * part;
      }
    }
    model.rotation.y = k * pi * 1.47;
    model.rotation.x = deal!.what === 'coin' ? 1.16 : 0;
    model.scale.setScalar(this.stage.still ? 1 : Math.min(1, part * 7, (1 - part) * 7));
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
      this.marker.scale.setScalar(
        this.stage.still ? 1 : 0.616 + 0.601 * Math.sin((Math.min(1, t * 4) * Math.PI) / 2)
      );
      this.marker.material.opacity = this.stage.still ? 1 : Math.min(1, (1 - t) * 2);
    }
    let n = 0;
    for (const f of this.fires) {
      const active = burning(tick - f.tick, this.stage.weather);
      f.where.show(this.stage, active);
      if (active) n++;
    }
    note('fires', String(n));
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i],
        k = clamp((now - f.at) / f.duration, 0, 1);
      if (k === 1) {
        release(f.model);
        this.flights.splice(i, 1);
        this.tell();
        continue;
      }
      if (now < f.at) continue;
      if (f.deal) this.transfer(f, this.stage.still ? 0.44 : k);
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
