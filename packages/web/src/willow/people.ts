import { coins } from '../three/pantry';
import { Sculpt } from '../three/sculpt';
import { eyeLine } from '../three/anatomy';
import { step, type Arm } from '../three/limbs';
import { blink, eyelids } from '../three/visage';
import { handwork } from './handwork';
import { angling } from './angling';
import { reach, relax, take } from '../three/grip';
import { apple as fruit, trout, basket, sheaf } from '../three/props';
import * as T from 'three';
import { material } from '../three/surface';
import { mat, group, pi, tau } from '../three/art';
import { figure } from '../three/figure';
import {
  at,
  dist,
  smooth,
  walkY,
  sites,
  ground,
  onBridge,
  onJetty,
  bridgeY,
} from '../../../shared/src/willow/landmarks';
import { loaf, sack, VillageSet } from './set';
import { goods, type Good, type Resident, Village } from '../../../shared/src/willow/village';

function carried(parent: T.Group, key: Good) {
  const g = group(
      parent,
      key === 'grain' ? -0.088 : 0,
      1.087,
      key === 'grain' ? 0.341 : key === 'flour' ? 0.391 : 0.469
    ),
    a = new Sculpt();
  g.scale.setScalar(key === 'grain' ? 0.646 : key === 'flour' ? 0.714 : 0.633);
  if (key === 'grain') {
    sheaf(a, 0, -0.26, 0, 1.106, true);
    g.rotation.z = -1.291;
  } else if (key === 'flour') {
    sack(a, 0, -0.218, 0, 1.113);
  } else {
    basket(a, 0, -0.093, 0);
    if (key === 'bread') {
      loaf(a, 0.012, 0.101, -0.129, 1.01, 0.032);
      loaf(a, -0.012, 0.101, 0.135, 1.015, 0.013);
    } else if (key === 'apple') {
      for (let j = 0; j < 4; j++) {
        const t = (tau * (j + 0.414)) / 4;
        fruit(a, 0.211 * Math.sin(t), 0.121, 0.211 * Math.cos(t), 0.919, j);
      }
      fruit(a, 0, 0.273, 0, 0.914, 1);
    } else trout(a, 0.028, 0.071, 0, 1.073, 0.085);
  }
  a.mesh(g);
  g.visible = false;
  return g;
}
export function carry(arms: Arm[], cargo: T.Group, key: Good) {
  for (const arm of arms) {
    const sign = arm.handSide;
    if (key === 'grain') reach(arm, 0.139 * sign, cargo.position.y - 0.053 + sign * 0.042, cargo.position.z - 0.035);
    else if (key === 'flour') reach(arm, 0.203 * sign, cargo.position.y - 0.009, cargo.position.z - 0.043);
    else take(arm, cargo, 0.392 * sign, 0.167, 0);
  }
}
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
  const cargo = new Map(goods.map((k) => [k, carried(body, k)]));
  const fishingKit = angling(g, body),
    pole = fishingKit.pole;
  const atWork = handwork(body, arms);
  const coin = group(g);
  const token = new Sculpt();
  coins(token, 0, -0.011, 0, 0.793, true);
  token.mesh(coin).rotation.x = pi * 0.5;
  coin.visible = false;
  const pay = { coin, balance: c.coins, since: -10, receiving: false };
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
    // How far someone steps aside for a neighbour, eased from frame to frame.
    aside: at(0, 0),
    legs,
    arms,
    cargo,
    pole,
    fishingKit,
    atWork,
    detail,
    pay,
  };
}
const angleDelta = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export class Actors {
  now = 0;
  untilDawn = Infinity;
  guests: Resident[] = [];
  actors: ReturnType<typeof model>[];
  private set: VillageSet;
  private sim: Village;
  constructor(set: VillageSet, sim: Village) {
    this.set = set;
    this.sim = sim;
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
  // Give another pedestrian space for their shoulders when passing on a trail.
  private stepAside(c: Resident, outside: Resident[], dt: number) {
    const { aside } = this.actors[c.id],
      { paths } = this.set;
    let x = 0,
      z = 0;
    if (c.moving) {
      // Be back on the trail by its end, at a workplace or the inn door.
      const end = c.walk.at(-1);
      const room = end ? smooth(0, 0.5, dist(c.at, end)) : c.order ? 0 : 1;
      for (const other of outside) {
        const d = dist(c.at, other.at);
        if (other === c || d >= 0.82) continue;
        const f = (0.82 - d) * (other.moving ? 0.49 : 0.81) * (c.id < other.id ? 1 : -1) * room;
        const nx = x + f * 0.593,
          nz = z + f * 0.805;
        if (paths.clear(c.at.x + nx, c.at.z + nz, 0.232)) {
          x = nx;
          z = nz;
        }
      }
    }
    // Neighbours start, stop and go indoors from one frame to the next.
    // Take a quick sidestep instead of jumping, at any frame rate.
    const dx = x - aside.x,
      dz = z - aside.z,
      left = Math.hypot(dx, dz);
    if (left > 0) {
      const f = Math.min(1 - Math.exp(-dt * 20), (dt * 1.5) / left);
      aside.x += dx * f;
      aside.z += dz * f;
    }
    // The trail may have turned past a wall or the water in the meantime.
    const fits = (f: number) => paths.clear(c.at.x + aside.x * f, c.at.z + aside.z * f, 0.232);
    if ((aside.x || aside.z) && !fits(1)) {
      let most = 0;
      for (let f = 0.5; f > 0.01; f /= 2) if (fits(most + f)) most += f;
      aside.x *= most;
      aside.z *= most;
    }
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
      stack.forEach((o, i) => (o.visible = i < sim.stock[key as Good]));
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
    const outside = sim.people.filter((c) => !within[c.id]);
    for (const c of sim.people) {
      const { g, body, arms, legs, face, cargo, pole, fishingKit, atWork, pay } = this.actors[c.id];
      const site = c.order?.site,
        working = !!c.order && !c.walk.length && !c.moving;
      const fishing = working && site === 'jetty';
      if (working && site) this.set.working.add(site);
      const actor = this.actors[c.id];
      const indoors = within[c.id];
      actor.overnight = c.asleep || waking[c.id] || (site === 'sleep' && working);
      if (indoors) this.guests.push(c);
      if (indoors && !actor.inside) {
        actor.arrival = c.asleep ? -100 : time;
        // Leave room for a wide hat and a pair of elbows at the entrance.
        if (!c.asleep)
          for (const other of this.actors)
            if (other.inside) actor.arrival = Math.max(actor.arrival, other.arrival + 0.268);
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
      g.visible = !indoors;
      if (indoors) actor.aside = at(0, 0);
      else this.stepAside(c, outside, dt);
      const x = c.at.x + actor.aside.x,
        z = c.at.z + actor.aside.z;
      g.position.set(x, walkY(x, z), z);
      // A brief toss only when the payment actually settles.
      if (c.coins !== pay.balance) {
        pay.receiving = c.coins > pay.balance;
        pay.balance = c.coins;
        pay.since = time;
      }
      const f = (time - pay.since) / 0.811;
      pay.coin.visible = !still && f < 1;
      if (pay.coin.visible) {
        const k = Math.sin(f * pi);
        const direction = pay.receiving ? 1 - f : f;
        pay.coin.rotation.set(-0.25 + 0.32 * k, f * tau, 0.113 * k);
        pay.coin.scale.setScalar(Math.min(1, 4 * k));
        pay.coin.position.set(-0.311 - 0.118 * k, 1.025 + 0.748 * k + 0.146 * direction, 0.21 + 0.531 * direction);
      }
      g.rotation.y += angleDelta(g.rotation.y, c.heading) * (still ? 1 : Math.min(1, dt * 13.4));
      const t = time + c.id * 3.774,
        swing = c.moving && !still ? Math.sin(c.stride * 5.86) : 0;
      const work = working && !still ? Math.sin(t * 5.45) : 0;
      const carrying =
        c.order?.site === 'market' && c.order.side === 'sell'
          ? c.order.item
          : c.lastGood && c.bag[c.lastGood] > 0
            ? c.lastGood
            : goods.find((k) => c.bag[k] > 0);
      const carriedKey = !indoors && (!working || site === 'market') ? carrying : undefined;
      cargo.forEach((o, k) => (o.visible = k === carriedKey));
      pole.visible = fishingKit.tackle.visible = fishing;
      body.position.y = swing ? -0.054 * swing * swing : 0;
      body.rotation.z = -swing * 0.032;
      body.rotation.x = 0;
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
        arm.rotation.x = site === 'market' && working ? -0.915 + 0.091 * work : 0.048 + sign * swing * 0.393;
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
      step(
        legs,
        c.moving && !still ? c.stride * 5.86 : null,
        body,
        5.86,
        brace ? -0.197 : 0,
        indoors ? undefined : floor
      );
      if (fishing) fishingKit.pose(arms, t, c.left, still);
      if (carriedKey) carry(arms, cargo.get(carriedKey)!, carriedKey);
    }
  }
}
