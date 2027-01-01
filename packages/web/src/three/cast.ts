import * as T from 'three';
import type { CharacterView, Creature } from '@metaville/shared';
import { spread, besideTrees, type ByTree } from '../crowd';
import { leap } from '../pets';
import { group, pi, release } from './art';
import { Beast } from './beasts';
import { figure, detail, appearance, type Figure } from './figure';
import { Pose } from './pose';
import { workAreas, fieldTask, implement, type Task } from './tasks';
import { note, Places, type House } from './places';
import { Streets } from './paths';
import { dist, tile, xyz, within, TILE, type World } from './space';
import { Travel, type Destination } from './travel';
import type { Resources } from './nature';
import type { Stage } from './stage';

type Sign = { what: 'trade' | 'talk'; other?: string; until: number };
type Actor = {
  id: string;
  style: string;
  rig: Figure;
  travel: Travel;
  pose: Pose;
  sign?: Sign;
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
  dirty = true;
  constructor(
    readonly stage: Stage,
    readonly w: World,
    readonly places: Places,
    readonly resources: Resources
  ) {
    this.root = group(stage.scene);
    this.streets = new Streets(w);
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
          pose: new Pose(this.root, rig, c.id, this.resources.furrows),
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
  private assign(ms: number) {
    const here = [...this.views.values()].filter((c) => !c.indoors && !c.serves);
    const crowd = spread(here.map((c) => ({ id: c.id, ...c.pos })));
    const workers = spread(here.filter((c) => c.making).map((c) => ({ id: c.id, ...c.pos })));
    this.cutters = besideTrees(
      this.cutters,
      here.flatMap((c) => (c.felling && !c.making ? [{ id: c.id, ...c.felling }] : []))
    );
    const marks: string[] = [],
      outside: Task[] = [];
    const goals = new Map<Actor, Destination>();
    this.places.assign(this.views);
    for (const [id, a] of this.residents) {
      const v = this.views.get(id)!,
        h = v.indoors ? this.places.all.get(v.indoors) : null;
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
      const offset = workers.get(id) ?? crowd.get(id) ?? 0;
      const task = fieldTask(v, this.streets, this.places, this.resources, offset * 0.0287, angle);
      outside.push(task);
      goals.set(a, { task });
    }
    this.streets.workAreas = workAreas(outside, this.streets);
    for (const [a, destination] of goals) a.travel.send(destination, this.streets, ms, this.stage.still);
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
  advance(ms: number, dt: number, followed: string | null) {
    if (this.dirty) this.assign(ms);
    this.indoors.clear();
    this.detail(followed);
    for (const a of this.residents.values()) {
      const tr = a.travel;
      tr.step(dt, this.stage.still);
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
      const aim = t.animal ? this.creatures.get(t.animal)?.aim() : near && !t.tool && !v.serves ? other : undefined;
      pose.draw(v, m, this.stage, ms, dt, aim);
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
            : sign?.what === 'trade' && ms < sign.until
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
    const until = this.stage.now + 4132;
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
        this.residents.get(person.id)!.sign = { what: 'trade', until };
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
