import { eyeLine, hip, hipWidth } from '../three/anatomy';
import { step, type Arm } from '../three/limbs';
import { blink, eyelids } from '../three/visage';
import { handwork } from './handwork';
import { angling } from './angling';
import { Passing } from './passing';
import { relax } from '../three/grip';
import * as T from 'three';
import { material } from '../three/surface';
import { mat, pi } from '../three/art';
import { figure } from '../three/figure';
import { at, dist, walkY, sites, ground, onBridge, onJetty, bridgeY } from '../../../shared/src/willow/landmarks';
import { VillageSet } from './set';
import { trading } from './trading';
import { goods, type Good, type Resident, Village } from '../../../shared/src/willow/village';
import { FRAME } from '../../../shared/src/willow/orders';

function model(parent: T.Group, c: Resident) {
  const rig = figure(parent, c);
  const { root: g, body, shadow: sh, legs, arms, head, eyes, hat, tunic } = rig;
  const close = rig.parts.map((o) => o.geometry);
  let far: T.BufferGeometry[] | undefined;
  // At map scale one eyelid covers only a fraction of a pixel. Keep the
  // same rig, so there is no change to the pose, gaze or carried objects.
  function detail(pixels: number) {
    const fine = pixels > (rig.fine ? 76 : 92);
    if (fine === rig.fine) return;
    if (!far) far = figure(new T.Group(), c, false).parts.map((o) => o.geometry);
    const shapes = fine ? close : far;
    rig.parts.forEach((o, i) => (o.geometry = shapes[i]));
    rig.fine = fine;
  }
  const face = { model: head, eyes };
  const trade = trading(body, arms);
  const fishingKit = angling(g, body),
    pole = fishingKit.pole;
  const atWork = handwork(body, arms);
  return {
    g,
    body,
    sh,
    face,
    hat,
    tunic,
    inside: false,
    overnight: false,
    arrival: 0,
    // Drawn on the street in the last frame.
    outside: false,
    // Where the resident and the figure were, and how much further the figure
    // has walked than the resident while passing a neighbour.
    at: at(c.at.x, c.at.z),
    spot: at(c.at.x, c.at.z),
    extra: 0,
    walking: false,
    legs,
    arms,
    trade,
    pole,
    fishingKit,
    atWork,
    detail,
  };
}
const hips = new T.Group(),
  unbent = new T.Quaternion(),
  planted = new T.Quaternion(),
  shin = new T.Vector3(),
  down = new T.Vector3(0, -1, 0);
const angleDelta = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export class Actors {
  now = 0;
  untilDawn = Infinity;
  guests: Resident[] = [];
  actors: ReturnType<typeof model>[];
  private set: VillageSet;
  private sim: Village;
  private passing: Passing;
  // When the latest guest walked in.
  private entered = -Infinity;
  /** Time that the simulation has not caught up with yet. */
  private lag = 0;
  constructor(set: VillageSet, sim: Village) {
    this.set = set;
    this.sim = sim;
    this.passing = new Passing(set.paths, sim, set.stock);
    this.actors = sim.people.map((c) => model(set.root, c));
    // The scenery shader cuts a peephole through trees and roofs. People,
    // clothing and carried goods should always remain solid when paths cross.
    const enamel = material('building', { vertexColors: true, side: T.DoubleSide, map: mat.map });
    for (const c of sim.people) {
      const actor = this.actors[c.id].g;
      actor.rotation.y = c.heading;
      actor.traverse((o) => {
        if (o instanceof T.Mesh && o.material === mat) o.material = enamel;
      });
    }
  }
  /** Plays `dt` seconds of the village. However much of it passes between two
   * pictures, at 4x or on a slow computer, the figures follow every step of the
   * simulation, so that they see each other coming as they do at 1x. */
  play(dt: number, still: boolean) {
    this.lag += dt;
    while (this.lag >= FRAME) {
      this.sim.tick(FRAME);
      this.lag -= FRAME;
      if (this.lag < FRAME) break;
      this.update(FRAME, this.sim.seconds, still);
      dt -= FRAME;
    }
    this.update(Math.max(0, dt), this.sim.seconds, still);
  }
  update(dt: number, time: number, still: boolean) {
    const sim = this.sim;
    this.now = time;
    this.guests.length = 0;
    // The sleeping clock advances six in-game minutes a second.
    this.untilDawn = sim.night && sim.minute < 360 ? (360 - sim.minute) / 6 : Infinity;
    this.set.working.clear();
    this.set.filling.value = 0;
    this.set.cutters.value = 0;
    for (const branch of this.set.boughs) for (const item of branch.apples) item.visible = true;
    if (this.set.quern) {
      const { kernels, stone } = this.set.quern;
      kernels.visible = sim.people.some((c) => c.order?.site === 'mill' && !c.moving && !c.walk.length);
      if (kernels.visible) stone.rotation.y = still ? 0 : 0.264 * Math.sin(time * 5.39);
    }
    for (const [key, stack] of this.set.stock) {
      stack.forEach((o, i) => {
        o.visible = i < sim.stock[key as Good];
        o.position.copy(o.userData.home);
        o.quaternion.identity();
        o.scale.setScalar(1);
      });
    }
    // Everyone inside the inn shares its doorstep in the simulation. Find them
    // first, so nobody outside steps aside for a guest behind the wall.
    const waking = sim.people.map(
      (c) => this.actors[c.id].overnight && !c.order && !c.asleep && c.rest > 0 && dist(c.at, sites.inn.goal) < 0.03
    );
    const within = sim.people.map(
      (c) =>
        c.asleep ||
        waking[c.id] ||
        (!c.walk.length && !c.moving && (c.order?.site === 'inn' || c.order?.site === 'sleep'))
    );
    const { aside, counter } = this.passing;
    this.passing.update(
      dt,
      time,
      sim.people.filter((c) => !within[c.id] || this.actors[c.id].outside),
      this.entered,
      within.some((inn, id) => inn && id !== sim.control?.id)
    );
    // A guest who let another go first still has a step or two to the door.
    const behind = (c: Resident) => within[c.id] && this.actors[c.id].outside && this.passing.waiting(c, time);
    for (const c of sim.people) {
      const { g, body, arms, legs, face, trade, pole, fishingKit, atWork } = this.actors[c.id];
      const queueing = behind(c);
      const site = c.order?.site,
        working = !!c.order && !c.walk.length && !c.moving && !queueing;
      const fishing = working && site === 'jetty';
      if (working && site) this.set.working.add(site);
      const actor = this.actors[c.id];
      const indoors = within[c.id] && !queueing;
      actor.overnight = (c.asleep && !queueing) || waking[c.id] || (site === 'sleep' && working);
      if (indoors) this.guests.push(c);
      if (indoors && !actor.inside) {
        const walkedIn = actor.outside ? this.passing.arrived(c, time) : null;
        actor.arrival = walkedIn ?? (c.asleep ? -100 : time);
        // Leave room for a wide hat and a pair of elbows at the entrance.
        if (walkedIn === null && !c.asleep)
          for (const other of this.actors)
            if (other.inside) actor.arrival = Math.max(actor.arrival, other.arrival + 0.268);
        this.entered = Math.max(this.entered, actor.arrival);
      }
      if (actor.inside) {
        g.scale.setScalar(1);
        body.position.set(0, 0, 0);
        face.model.rotation.z = 0;
        actor.hat.visible = actor.tunic.visible = actor.sh.visible = true;
        actor.tunic.scale.z = 1;
        for (const limb of [...arms, ...legs]) limb.visible = true;
      }
      actor.inside = indoors;
      actor.outside = !indoors;
      g.visible = !indoors;
      if (indoors) this.passing.inside(c);
      const x = c.at.x + aside[c.id].x,
        z = c.at.z + aside[c.id].z;
      // Step by the ground the figure covers, also when it slows down for
      // another guest or takes its last steps to a workplace.
      const covered = Math.hypot(x - actor.spot.x, z - actor.spot.z);
      const near = covered < 1 && !indoors && !still;
      if (near) actor.extra += covered - dist(c.at, actor.at);
      actor.at = at(c.at.x, c.at.z);
      actor.spot = at(x, z);
      // Time stands still in a pause, and so do the feet of whoever steps aside.
      const walking = c.moving || (near && (dt ? covered > 0.15 * dt && covered > 1e-4 : actor.walking));
      actor.walking = walking;
      const pace = (c.stride + actor.extra) * 5.86;
      g.position.set(x, walkY(x, z), z);
      const turn =
        angleDelta(g.rotation.y, c.heading) * (still ? 1 : Math.min(1, dt * (13.4 - 6 * counter.near(actor.spot))));
      // With a full basket nobody whips round beside the stall.
      const most = still || dist(at(x, z), sites.market) > 3.4 ? pi : dt * 7.5;
      g.rotation.y += T.MathUtils.clamp(turn, -most, most);
      const t = time + c.id * 3.774,
        swing = walking && !still ? Math.sin(pace) : 0;
      const work = working && !still ? Math.sin(t * 5.45) : 0;
      const carrying =
        c.order?.site === 'market' && c.order.side === 'sell'
          ? c.order.item
          : c.lastGood && c.bag[c.lastGood] > 0
            ? c.lastGood
            : goods.find((k) => c.bag[k] > 0);
      const carriedKey = !indoors && (!working || site === 'market') ? carrying : undefined;
      pole.visible = fishingKit.tackle.visible = fishing;
      body.position.y = swing ? -0.054 * swing * swing : 0;
      body.rotation.z = -swing * 0.032;
      body.rotation.x = body.rotation.y = 0;
      if (!indoors) body.position.z = 0;
      face.model.rest(0);
      face.model.position.y = eyeLine + (still ? 0 : 0.0048 * Math.sin(t * 3.59));
      face.model.rotation.y = still ? 0 : Math.sin(t * 1.16) * 0.122;
      face.model.rotation.x = (working ? (site === 'field' ? -0.026 : 0.113) : -0.088) + work * 0.061;
      blink(face.eyes, dt > 0 && !still ? eyelids(t) : 1);
      for (let i = 0; i < 2; i++) {
        const sign = i * 2 - 1;
        const arm = arms[i];
        relax(arm);
        arm.scale.y = 1;
        arm.rotation.y = 0;
        arm.rotation.z = sign * 0.113;
        arm.rotation.x = 0.048 + sign * swing * 0.393;
      }
      atWork(this.set, c, working, still);
      const brace = working && !c.moving && (site === 'field' || site === 'mill' || site === 'well');
      const cs = Math.cos(g.rotation.y),
        sn = Math.sin(g.rotation.y);
      const floor = (across: number, along: number) => {
        const u = x + across * cs + along * sn,
          v = z + along * cs - across * sn;
        const surface = onBridge(u, v) ? bridgeY(u) : onJetty(u, v) ? 0.53 : ground(u, v);
        return T.MathUtils.clamp(surface - g.position.y, -0.149, 0.149);
      };
      const shadow = actor.sh;
      if (!indoors) {
        const dx = (floor(0.17, 0) - floor(-0.17, 0)) / 0.34,
          dz = (floor(0, 0.17) - floor(0, -0.17)) / 0.34;
        shadow.rotation.set(-pi * 0.5 - Math.atan(dz), -Math.atan(dx / Math.hypot(1, dz)), 0);
        shadow.position.y = floor(0, 0) + 0.018;
      } else {
        shadow.rotation.set(-pi * 0.5, 0, 0);
        shadow.position.y = 0.026;
      }
      if (indoors) trade.rest();
      else if (!working || site === 'market')
        trade.update(this.set, c, carriedKey, {
          place: queueing || this.passing.strays(c) || !counter.enough(c) ? null : counter.place(c),
          goes: counter.goes(c),
          beside: counter.beside(c),
          near: counter.near({ x, z }),
          stock: sim.stock[c.order?.site === 'market' ? c.order.item : 'grain'],
          still,
          dt,
          // Two at the same crate each have their own pieces in hand.
          taken: (piece) => this.actors.some((a, id) => a !== actor && a.trade.holds(piece, sim.people[id].order)),
        });
      else trade.rest();
      const { lean } = trade;
      if (lean.x || lean.y || lean.z) {
        // The hips turn with the body over the counter, and the feet stay where they are.
        hips.position.set(0, swing ? -0.054 * swing * swing : 0, -0.1 * Math.sin(lean.x));
        step(legs, walking && !still ? pace : null, hips, 5.86, 0, floor);
        unbent.copy(body.quaternion).invert();
        for (const [i, leg] of legs.entries()) {
          const side = (i * 2 - 1) * hipWidth;
          shin.set(side * (1 - Math.cos(lean.y)), -hip, side * Math.sin(lean.y));
          leg.ankle.rotation.x += Math.atan2(shin.z, hip);
          leg.quaternion.premultiply(planted.setFromUnitVectors(down, shin.normalize())).premultiply(unbent);
          // Neither foot is lifted or pressed into the ground by the tilt.
          const rise = shin.set(side, hip, 0).applyQuaternion(body.quaternion).add(body.position).y;
          leg.position.set(0, hip + hips.position.y - rise, 0).applyQuaternion(unbent);
          leg.position.x += side;
          leg.position.y += hip;
        }
        face.model.rotation.y -= lean.y * 0.7;
        face.model.rotation.z = -lean.z * 0.5;
      } else {
        legs.forEach((leg, i) => leg.position.set((i * 2 - 1) * hipWidth, hip, 0));
        step(legs, walking && !still ? pace : null, body, 5.86, brace ? -0.197 : 0, indoors ? undefined : floor);
      }
      if (fishing) fishingKit.pose(arms, t, c.left, still);
    }
    for (const { board, piece } of this.set.boards)
      board.visible = piece.visible && piece.position.equals(piece.userData.home);
  }
}
