import * as T from 'three';
import { hip } from '../three/anatomy';
import { group, pi, tau } from '../three/art';
import { reach, relax, take } from '../three/grip';
import type { Arm } from '../three/limbs';
import { coins } from '../three/pantry';
import { apple as fruit, basket, loaf, sack, sheaf, trout } from '../three/props';
import { Sculpt } from '../three/sculpt';
import { smooth } from '../../../shared/src/willow/landmarks';
import { goods, type Good, type Resident } from '../../../shared/src/willow/village';
import { crates, cup, type VillageSet } from './set';

type Load = {
  root: T.Group;
  /** What is carried, one by one, in a basket or as it is. */
  pieces: T.Mesh[];
  /** Where each of them lies, and how it is turned. */
  beds: { at: T.Vector3; turn: number }[];
  /** Before the chest: how far out and how high. */
  out: number;
  high: number;
  tilt: T.Quaternion;
};
const inBasket = (key: Good) => key !== 'grain' && key !== 'flour';
/** Where a hand holds a piece from the stall, above its own base. */
const grip: Record<Good, [number, number]> = {
  grain: [0.18, 0.07],
  flour: [0.15, 0.11],
  bread: [0.055, 0.03],
  apple: [0.085, 0.04],
  fish: [0.07, 0.03],
};
/** How large a piece is in the arms, compared with the stall. */
const size: Record<Good, number> = { grain: 1.276, flour: 1.428, bread: 0.97, apple: 0.745, fish: 1.088 };
/** How far apart several pieces are held in one hand. */
const apart: Record<Good, number> = { grain: 0.11, flour: 0.15, bread: 0.13, apple: 0.13, fish: 0.09 };
/** How much room a load needs beside it to clear the crates. */
const girth = (key: Good) => (inBasket(key) ? 0.3 : key === 'flour' ? 0.19 : 0.16);
const underArm = new T.Quaternion().setFromEuler(new T.Euler(-1.42, 0, 0));

function load(parent: T.Group, key: Good): Load {
  const out = key === 'grain' ? 0.341 : key === 'flour' ? 0.36 : 0.469;
  const root = group(parent, 0, 1.087, out),
    pieces: T.Mesh[] = [],
    beds: Load['beds'] = [];
  root.scale.setScalar(key === 'grain' ? 0.646 : key === 'flour' ? 0.714 : 0.633);
  const add = (x: number, y: number, z: number, make: (a: Sculpt) => void, turn = 0) => {
    const piece = new Sculpt();
    make(piece);
    pieces.push(piece.mesh(root));
    beds.push({ at: new T.Vector3(x, y, z), turn });
  };
  if (key === 'grain') {
    root.rotation.z = -1.291;
    // The second sheaf lies on the first, held by the same arm.
    for (const z of [0, 0.21]) add(0, -0.26, z, (a) => sheaf(a, 0, -0.26, z, 1.106, true));
  } else if (key === 'flour') add(0, -0.218, 0, (a) => sack(a, 0, -0.218, 0, 0.88));
  else {
    const a = new Sculpt();
    basket(a, 0, -0.093, 0);
    a.mesh(root);
  }
  if (key === 'bread') {
    add(0.012, 0.101, -0.129, (a) => loaf(a, 0.012, 0.101, -0.129, 1.01, 0.032), 0.032);
    add(-0.012, 0.101, 0.135, (a) => loaf(a, -0.012, 0.101, 0.135, 1.015, 0.013), 0.013);
  } else if (key === 'apple') {
    for (let j = 0; j < 4; j++) {
      const t = (tau * (j + 0.414)) / 4,
        x = 0.211 * Math.sin(t),
        z = 0.211 * Math.cos(t);
      add(x, 0.121, z, (a) => fruit(a, x, 0.121, z, 0.919, j));
    }
    add(0, 0.273, 0, (a) => fruit(a, 0, 0.273, 0, 0.914, 1));
  } else if (key === 'fish') add(0.028, 0.071, 0, (a) => trout(a, 0.028, 0.071, 0, 1.073, 0.085), 0.085);
  root.visible = false;
  return { root, pieces, beds, out, high: 1.087, tilt: root.quaternion.clone() };
}

const start = new T.Vector3(),
  end = new T.Vector3(),
  hand = new T.Vector3(),
  reached = new T.Vector3(),
  above = new T.Vector3(),
  way = new T.Vector3(),
  goal = new T.Vector3(),
  spin = new T.Quaternion(),
  base = new T.Quaternion(),
  turned = new T.Quaternion(),
  twist = new T.Quaternion(),
  upright = new T.Vector3(0, 1, 0);
const ease = (a: number, b: number, t: number) => smooth(a, b, t);
const even = (a: number, b: number, t: number) => T.MathUtils.clamp((t - a) / (b - a), 0, 1);
/** The height at which goods pass over the rim of a crate, and how far the hips go back. */
const RIM = 1.3,
  BACK = 0.1;
/** What an arm does apart from carrying: where the hand is, and how much of the way there. */
type Act = { at: T.Vector3; w: number; over?: boolean };

/** What people carry, and how they buy and sell. The pieces that change hands
 * are the ones on the stall, so each of them lands exactly where it stays. */
export function trading(body: T.Group, arms: Arm[]) {
  const loads = new Map(goods.map((k) => [k, load(body, k)]));
  const coin = group(body),
    token = new Sculpt();
  coins(token, 0, -0.006, 0, 0.44, true);
  token.mesh(coin).rotation.x = pi * 0.5;
  coin.visible = false;
  /** The hip that takes the load at the counter. */
  let side = -1;
  /** The trade that the figure is at, and how much time it had left when they stood ready. */
  let deal: Resident['order'] = null,
    ready = 0,
    /** The cup they pay into, or are paid from. */
    purse = 0,
    /** The way they faced when it was settled how they reach. */
    faced = 0,
    /** How many pieces lay on the stall then. Others may come and go meanwhile. */
    lying = 0,
    /** The pieces that change hands. */
    picked: T.Object3D[] = [];
  /** An empty basket stays with them until they go to work. */
  let empty: Good | undefined;
  /** What they carry in sight, and how far it has been brought out from behind them. */
  let held: Good | undefined,
    out = 1,
    fresh = true;
  const acts = new Map<Arm, Act>(arms.map((a) => [a, { at: new T.Vector3(), w: 0 }]));
  /** Where the hand is as the arm hangs or swings by itself. */
  const hang = (arm: Arm, v: T.Vector3) =>
    v
      .copy(arm.palm.position)
      .applyQuaternion(arm.elbow.quaternion)
      .add(arm.elbow.position)
      .applyQuaternion(arm.quaternion)
      .add(arm.position);
  /** How long the arm has to be in the last posture that was found, and for these goods. */
  let strain = 0,
    stretch = 0;
  /** How far the load has come round from the chest to the hip. */
  let round = 0,
    lift = 0;
  /** How they lean over the counter now: bow, turn and tilt. */
  const lean = new T.Vector3(),
    /** What it takes to get to the goods and to the cup in this trade. */
    toGoods = new T.Vector3(),
    toCup = new T.Vector3(),
    /** The load before the body, apart from the turn. */
    plain = new T.Vector3();

  /** Carries the load before the chest, or at the hip when `h` is 1. While it
   * is put away or brought out it goes round the hip, out of sight. */
  function hold(
    set: VillageSet,
    { root, out: ahead, high, tilt }: Load,
    key: Good,
    h: number,
    away: number,
    step: number
  ) {
    const turn = pi * (h * 0.5 + away * (0.92 - h * 0.5)),
      far = ahead + h * ((inBasket(key) ? 0.445 : key === 'flour' ? 0.355 : 0.325) - ahead);
    root.position.set(side * far * Math.sin(turn), high - h * 0.045, far * Math.cos(turn) + h * 0.015);
    if (key === 'grain') {
      root.position.x -= 0.088 * (1 - h);
      root.quaternion.copy(tilt).slerp(underArm, h);
    } else
      root.quaternion
        .copy(body.quaternion)
        .invert()
        .multiply(spin.setFromAxisAngle(upright, lean.y * (1 - h)));
    // It stays level, at the hip and off the counter however far they bend.
    root.position.z -= h * 0.2 * Math.sin(lean.x);
    plain.copy(root.position);
    root.position.applyAxisAngle(upright, -lean.y * h);
    root.scale.setScalar(
      (key === 'grain' ? 0.646 : key === 'flour' ? 0.714 : 0.633) * (1 - 0.97 * ease(0.45, 1, away))
    );
    // Whoever turns away from the counter lifts the load over it.
    const stall = set.spots.get('market');
    let over = 0;
    if (stall) {
      const { x, z } = stall.worldToLocal(body.localToWorld(goal.copy(root.position)));
      // Round the end of it they still carry it before them.
      if (Math.abs(x) < 2.45 && (h || Math.abs(x) > 1.9)) over = (0.12 + 0.25 * h) * ease(1.49, 1.3, z - girth(key));
    }
    lift += Math.max(-step, Math.min(step, over - lift));
    root.position.y += lift;
    plain.y = root.position.y;
  }
  /** To and from the goods a hand goes over the rim of the crate, not through the counter. */
  function clearCounter(stall: T.Object3D) {
    const p = stall.worldToLocal(body.localToWorld(hand));
    if (Math.abs(p.x) < 2.2) {
      const rim = 1.12 + 0.24 * ease(1.08, 1.16, p.z);
      p.y += Math.max(0, rim - p.y) * ease(1.6, 1.36, p.z);
    }
    body.worldToLocal(stall.localToWorld(p));
  }
  /** Both arms: at the load, at what changes hands, or on the way between. */
  function pose(stall: T.Object3D | undefined, key: Good | undefined, h: number) {
    const root = key && loads.get(key)!.root,
      shown = ease(0.5, 1, out);
    for (const arm of arms) {
      const sign = arm.handSide,
        near = sign === side,
        { at, w, over } = acts.get(arm)!,
        // The other hand lets go at the counter.
        on = root ? shown * (near ? 1 : 1 - ease(0.05, 0.85, h)) : 0;
      hang(arm, hand);
      if (!on && !w) {
        // An arm that swings beside the counter stays in front of it.
        if (!stall) continue;
        const p = stall.worldToLocal(body.localToWorld(goal.copy(hand)));
        if (Math.abs(p.x) > 2.35 || p.y > 1.15 || p.z > 1.37 || p.z < 0.9) continue;
        // Round the end of it there is nothing in the way.
        if (stall.worldToLocal(body.localToWorld(way.set(0, hip, 0))).z < 1.4) continue;
        p.z = 1.37;
        body.worldToLocal(stall.localToWorld(p));
        reach(arm, p.x, p.y, p.z);
        continue;
      }
      if (root && key && on) {
        const { x, y, z } = plain;
        if (inBasket(key)) {
          // The hand slides along the rim from the side to the front.
          const t = near ? h * 1.25 : 0;
          if (on === 1 && !w) {
            take(arm, root, 0.392 * sign * Math.cos(t), 0.167, 0.392 * Math.sin(t));
            continue;
          }
          goal
            .set(0.392 * sign * Math.cos(t), 0.167, 0.392 * Math.sin(t))
            .multiplyScalar(0.633)
            .applyQuaternion(root.quaternion)
            .add(root.position);
        } else if (key === 'grain')
          goal.set(
            0.139 * sign + (near ? h * (side * 0.325 - 0.139 * sign) : 0),
            y - 0.053 + sign * 0.042 * (1 - h),
            z - 0.035 + (near ? h * 0.12 : 0)
          );
        else goal.set(x + (1 - h) * 0.163 * sign, y - 0.009, z - 0.043 + (near ? h * 0.235 : 0));
        if (!inBasket(key)) goal.applyAxisAngle(upright, -lean.y * h);
        hand.lerp(goal, on);
      }
      hand.lerp(at, w);
      if (over && w && stall) clearCounter(stall);
      // At the counter the elbow stays out, clear of the crates.
      reach(arm, hand.x, hand.y, hand.z, w > 0);
    }
  }
  /** Bends the body at the hips, which go back a little so that nobody lies
   * on the edge of the counter. The feet stay where they are. */
  function stoop({ x, y, z }: T.Vector3) {
    body.rotation.set(x, y, z);
    body.position
      .set(0, hip, 0)
      .applyQuaternion(body.quaternion)
      .multiplyScalar(-1)
      .add(goal.set(0, hip, -BACK * Math.sin(x)));
  }
  /** The least effort with which a hand gets to all these points on the stall:
   * a bow, a turn that brings the shoulder forward, and a tilt to the side. The
   * arm goes past the head and the brim of a hat, not through them. */
  function effort(stall: T.Object3D, arm: Arm, points: T.Vector3[], heading: number) {
    const best = new T.Vector3(),
      tried = new T.Vector3(),
      // They may still be turning towards the counter.
      from = points.map((p) =>
        stall.localToWorld(p.clone()).sub(body.parent!.position).applyAxisAngle(upright, -heading)
      );
    const { x, y, z } = body.position,
      spot = new T.Vector3(),
      elbow = new T.Vector3();
    const hung = arm.quaternion.clone(),
      stood = body.rotation.clone();
    let least = Infinity;
    strain = 0;
    for (let bow = 0; bow < 0.66; bow += 0.05)
      for (let turn = 0; turn < 0.65; turn += 0.1)
        for (let tilt = -0.3; tilt < 0.35; tilt += 0.1) {
          stoop(tried.set(bow, -arm.handSide * turn, tilt));
          let cost = bow * bow + 0.4 * turn * turn + 0.9 * tilt * tilt;
          if (cost >= least) continue;
          turned.copy(body.quaternion).invert();
          let far = 0;
          for (const p of from) {
            spot.copy(p).sub(body.position).applyQuaternion(turned);
            reach(arm, spot.x, spot.y, spot.z, true);
            far = Math.max(far, arm.upper.scale.y);
            cost += 60 * Math.max(0, arm.upper.scale.y - 1.02) ** 2;
            elbow.copy(arm.elbow.position).applyQuaternion(arm.quaternion).add(arm.position);
            let close = 0;
            for (let j = 1; j <= 10; j++) {
              if (j < 6) way.copy(arm.position).lerp(elbow, j / 5);
              else way.copy(elbow).lerp(spot, (j - 5) / 5);
              if (way.y < 1.5 || way.y > 2) continue;
              close = Math.max(close, (way.y > 1.7 ? 0.35 : 0.2) - Math.hypot(way.x, way.z));
            }
            cost += 60 * close * close;
          }
          if (cost < least) {
            least = cost;
            best.copy(tried);
            strain = far;
          }
        }
    body.rotation.copy(stood);
    body.position.set(x, y, z);
    relax(arm);
    arm.quaternion.copy(hung);
    return best;
  }
  const grasped = (key: Good, p: T.Vector3, scale: number, turn?: T.Quaternion) => {
    const [up, back] = grip[key];
    hand.set(0, up * scale, back);
    if (turn) hand.applyQuaternion(turn);
    return hand.add(p);
  };

  /** The course of a trade: how far the hand has gone to the goods, along
   * the pieces in the crate, and with them between the load and the stall. */
  function course(v: number, n: number, selling: boolean) {
    const some = n > 1;
    if (selling) {
      const k = even(0.13, some ? 0.58 : 0.7, v);
      return {
        w: v < 0.5 ? ease(0, 0.13, v) : ease(1, 0.76, v),
        k,
        along: some ? ease(0.58, 0.74, v) * (n - 1) : v < 0.7 ? 0 : 1,
        bend: v < 0.74 ? ease(0.31, 0.81, k) : ease(0.98, 0.74, v),
      };
    }
    const k = even(0.86, some ? 0.42 : 0.28, v);
    return {
      w: v < 0.5 ? ease(0, 0.26, v) : ease(1, 0.86, v),
      k,
      along: some ? ease(0.26, 0.42, v) * (n - 1) : 0,
      bend: v < 0.42 ? ease(0, 0.26, v) * (some ? 1 : ease(0.31, 0.81, k)) : ease(0.31, 0.81, k),
    };
  }

  function update(
    set: VillageSet,
    c: Resident,
    key: Good | undefined,
    {
      place,
      goes,
      beside,
      near,
      stock,
      still,
      dt,
      taken,
    }: {
      place: number | null;
      goes: number;
      beside: number;
      near: number;
      stock: number;
      still: boolean;
      dt: number;
      taken: (piece: T.Object3D) => boolean;
    }
  ) {
    const q = c.order?.site === 'market' ? c.order : null;
    if (c.order && !q && !c.walk.length && !c.moving) empty = undefined;
    if (q?.side === 'buy' && inBasket(q.item) && !key) empty = q.item;
    if (q?.side === 'sell' && inBasket(q.item)) empty = q.item;
    // They reach with the hand on the side of the goods, and carry on the other. To change hands takes a moment.
    const off = q ? goes - (crates.indexOf(q.item) - 2) * 0.821 : 0;
    let hip = side;
    if (q && !deal) hip = off < 0 && (q.side === 'sell' || inBasket(q.item)) ? 1 : -1;
    else if (!q && near < 0.03) hip = beside || -1;
    if (!held || round < 0.05 || still) side = hip;
    coin.visible = false;

    if (q !== deal || place === null) deal = null;
    // Nobody pays over the shoulder while they turn to the counter.
    const askew = Math.abs(Math.sin((body.parent!.rotation.y - c.heading) / 2));
    // They turn round and change hands first, if there is time for it.
    const begins = q && place !== null && !deal && ((hip === side && askew < 0.4) || c.left < 0.9 || still);
    if (begins) {
      deal = q;
      ready = c.left;
      lying = stock;
      stretch = 0;
      hip = side;
      const x = place + 0.28 * side;
      for (let i = 0; i < crates.length; i++) if (Math.abs(cup.x(i) - x) < Math.abs(cup.x(purse) - x)) purse = i;
    }
    // Without a stall in the scene there is nothing to reach for.
    const stall = set.spots.get('market'),
      stack = q && set.stock.get(q.item),
      acting = !!deal && ready > 0.35 && !!stall && !!stack?.length,
      // Whoever comes late only pays.
      hurried = ready <= 0.7,
      // Nor does anybody reach for what lies too far away.
      right = acting && !hurried && Math.abs(off) < 0.46 && stretch < 1.2,
      selling = q?.side === 'sell',
      u = still ? 0.56 : Math.min(1, 1 - c.left / ready);
    const t = selling ? u / 0.76 : (u - 0.25) / 0.75,
      moves = right && t > 0,
      v = Math.min(1, t);
    const { w, k, along, bend } = course(moves ? v : 0, q?.qty ?? 1, selling);

    // Before they buy they put away what would be in the way of it.
    let want = key ?? empty;
    if (q?.side === 'buy' && near > 0.25) want = inBasket(q.item) || want === q.item ? q.item : undefined;
    let count = key && key === want ? c.bag[key] : want === q?.item && want ? c.bag[want] : 0;
    const before = count,
      landed = moves && !selling && k === 0 && v > 0.5;
    if (moves && selling && (k > 0 || w === 1)) count -= q!.qty;
    if (landed) {
      count = c.bag[q!.item] + q!.qty;
      if (want !== q!.item) {
        want = q!.item;
        held = want;
        out = 1;
      }
    }
    if (moves && selling && !inBasket(q!.item) && count <= 0) want = held = undefined;
    // An empty basket is as good as another.
    const swap = held && want && inBasket(held) && inBasket(want) && !count && !filled(held);
    const first = fresh;
    if (fresh || still || swap || !held) {
      if (held !== want) out = fresh || still || swap || !want ? 1 : landed ? 1 : 0;
      held = want;
    }
    if (held === want && hip === side) out = Math.min(1, out + dt * 4);
    else {
      out = Math.max(0, out - dt * 4);
      if (!out) [held, side] = [want, hip];
    }
    fresh = false;
    round = still || first ? near : round + T.MathUtils.clamp(near - round, -dt * 4.5, dt * 4.5);

    // How far they bend depends on what they reach for, seen from where they stand upright.
    const spare = arms.find((a) => a.handSide !== side)!,
      busy = q && !inBasket(q.item) ? arms.find((a) => a.handSide === side)! : spare;
    const paying = hurried ? u : selling ? (u - 0.76) / 0.24 : u / 0.25,
      pays =
        acting && paying >= 0 && paying <= 1 && !still
          ? ease(0, 0.42, paying) * ease(1, 0.58, paying) * ease(0.3, 0.08, askew)
          : 0;
    if (begins && stack) {
      const open = stack.filter((o) => !taken(o)),
        free = open.filter((o) => stack.indexOf(o) < lying !== selling);
      picked = (selling ? free : free.reverse()).slice(0, q.qty);
      // Two who sell at a full crate do not put down the same piece either.
      if (selling && !picked.length) picked = open.slice(-1);
      // More may be traded than there is room to show.
      const last = selling ? stack.at(-1) : stack[0];
      while (last && picked.length < q.qty) picked.push(picked.at(-1) ?? last);
    }
    const picks = moves ? picked : [];
    if (acting) {
      if (begins || Math.abs(c.heading - faced) > 0.02) {
        faced = c.heading;
        const all = picked.map((o) => grasped(q!.item, o.userData.home, 1).clone());
        if (right) {
          toGoods.copy(effort(stall, busy, all, faced));
          stretch = strain;
        }
        toCup.copy(effort(stall, spare, [reached.set(cup.x(purse), cup.y + 0.12, cup.z + 0.06)], faced));
      }
      lean.set(0, 0, 0).addScaledVector(toGoods, bend).addScaledVector(toCup, pays);
    } else lean.multiplyScalar(still ? 0 : Math.max(0, 1 - dt * 12));
    if (lean.lengthSq() < 1e-5) lean.set(0, 0, 0);
    else {
      const { y } = body.position;
      stoop(lean);
      body.position.y += y;
    }

    for (const act of acts.values()) act.w = acting || still ? 0 : Math.max(0, act.w - dt * 5);
    for (const { root } of loads.values()) root.visible = false;
    if (held) {
      const l = loads.get(held)!;
      hold(set, l, held, round, 1 - ease(0, 1, out), dt * 4);
      l.root.visible = out > 0;
      const n = held === want ? count : held === key ? c.bag[held] : 0;
      l.pieces.forEach((o, i) => (o.visible = i < n));
    }
    if (pays) {
      const act = acts.get(spare)!;
      stall!.localToWorld(act.at.set(cup.x(purse), cup.y + 0.12, cup.z + 0.06));
      body.worldToLocal(act.at);
      act.w = pays;
      act.over = false;
      coin.visible = selling ? paying > 0.48 : paying < 0.52;
      hang(spare, coin.position).lerp(act.at, pays);
      coin.position.y -= 0.045;
      coin.position.z += 0.05;
      coin.rotation.set(-0.25, 0.4, 0);
    }
    if (moves) {
      const item = q!.item,
        l = loads.get(item)!,
        n = picks.length,
        first = selling ? before - q!.qty : c.bag[item],
        i = Math.min(n - 1, Math.floor(along)),
        part = along - i;
      if (held !== item) hold(set, l, item, round, 0, 0);
      l.root.updateWorldMatrix(true, false);
      // Along the crate the hand goes from one piece to the next.
      above.copy(picks[i].userData.home).lerp(picks[Math.min(n - 1, i + 1)].userData.home, part);
      above.y += 0.06 * Math.sin(pi * part);
      stall!.getWorldQuaternion(base).invert().multiply(l.root.getWorldQuaternion(spin));
      // Forward past the face, up over the rim of the crate, and down. Only then do they bend.
      const carried = (slot: Load['beds'][number], to: T.Vector3, turn: number) => {
        stall!.worldToLocal(l.root.localToWorld(start.copy(slot.at)));
        const over = Math.max(RIM, to.y + 0.05, start.y),
          flat = ease(0.25, 0.78, k),
          deep = ease(0.1, 0.7, k);
        way.set(
          start.x + (to.x - start.x) * flat,
          k > 0.5 ? over + (to.y - over) * ease(0.7, 1, k) : start.y + (over - start.y) * ease(0.15, 0.5, k),
          start.z + (to.z - start.z) * deep
        );
        turned.copy(base).multiply(twist.setFromAxisAngle(upright, slot.turn - turn));
        turned.slerp(spin.identity(), ease(0.05, 0.6, k));
      };
      const bed = (j: number) => l.beds[Math.max(0, Math.min(l.beds.length - 1, first + j))],
        scale = size[item] + (1 - size[item]) * ease(0.1, 0.65, k);
      picks.forEach((piece, j) => {
        const lies = selling ? along >= j && k === 1 : along < j || (v < 0.42 && k === 1 && along === j),
          gone = selling ? k === 0 && w < 1 : landed;
        // More may lie on the stall than there is room to show.
        piece.visible =
          !gone ||
          (selling ? stack!.indexOf(piece) < lying : lying > stack!.length && lying - q!.qty > stack!.indexOf(piece));
        if (lies || gone) return;
        // Several at once are held side by side.
        end.copy(above);
        end.x += Math.max(-0.3, Math.min(0.3, (j - along) * apart[item]));
        const turn = piece.userData.turn ?? 0;
        carried(bed(j), end, turn);
        piece.position.copy(way);
        piece.quaternion.copy(turned);
        piece.scale.setScalar(scale);
      });
      if (w) {
        const lead = selling ? 0 : n - 1,
          act = acts.get(busy)!;
        carried(bed(lead), above, picks[lead].userData.turn ?? 0);
        body.worldToLocal(stall!.localToWorld(act.at.copy(grasped(item, way, scale, turned))));
        // The empty hand clears the crate as well.
        act.at.y += 0.36 * k * (1 - w);
        act.w = w;
        act.over = true;
      }
    }
    pose(stall, held, round);
  }
  /** Whether a piece changes hands in this trade, as long as it lasts. */
  const holds = (piece: T.Object3D, order: Resident['order']) => !!deal && deal === order && picked.includes(piece);
  /** Is there something in this basket? */
  const filled = (key: Good) => loads.get(key)!.pieces.some((o) => o.visible);
  /** Somebody indoors has put everything down. */
  function rest() {
    for (const { root } of loads.values()) root.visible = false;
    coin.visible = false;
    deal = null;
    empty = held = undefined;
    fresh = true;
    for (const act of acts.values()) act.w = 0;
    lift = 0;
    lean.set(0, 0, 0);
  }
  return { update, rest, lean, holds };
}
