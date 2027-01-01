import * as T from 'three';
import { Art, contact, glow, gold, group, pi, split, tau, timber, tint, wood, type Vec } from './art.ts';
import { dist, walkY, sites } from './landmarks.ts';
import { loaf, sack, VillageSet } from './set.ts';
import { goods, type Good, type Resident, Village } from './village.ts';

type Outfit = Resident['look'];
function head(root: T.Group, look: Outfit) {
  const { skin, hair, cloth, job } = look;
  const model = group(root, 0, 1.376, 0),
    a = new Art();
  a.orb(skin, 0, 0, 0.02, 0.745, 0.756, 0.692);
  a.orb(skin, 0, -0.054, 0.108, 0.691, 0.547, 0.569);
  a.orb(hair, 0, 0.105, -0.064, 0.8, 0.754, 0.746);
  const eyes = group(model, 0, -0.057, 0.365),
    eye = new Art();
  for (const i of [-1, 1]) {
    a.orb(skin, 0.335 * i, -0.055, 0.041, 0.128, 0.18, 0.11);
    a.orb(tint(skin, 0.776), 0.337 * i, -0.052, 0.078, 0.066, 0.079, 0.051);
    a.orb(job === 'orchard' ? '#cc5d41' : '#e57951', i * 0.211, -0.134, 0.31, 0.124, 0.071, 0.048, i * 0.44);
    eye.orb('#261d25', i * 0.144, 0, 0.001, 0.078, 0.123, 0.057, i * 0.28);
    eye.orb('#fff5d8', i * 0.144 - 0.011, 0.027, 0.028, 0.022, 0.027, 0.01);
    a.orb(hair, i * 0.158, 0.048, 0.343, 0.13, 0.036, 0.035, [0, i * 0.17, i * -0.084]);
    a.orb(hair, i * 0.309, 0.138, 0.13, 0.149, 0.33, 0.224, [0.13, 0, i * 0.154]);
    if (job === 'field') {
      for (let j = 0; j < 4; j++)
        a.orb(j === 3 ? cloth : hair, i * (0.321 + 0.031 * j), -0.17 - j * 0.116, -0.098, 0.176, 0.184, 0.148);
    }
    if (job === 'orchard') {
      a.orb(hair, i * 0.342, 0.222, -0.114, 0.348, 0.367, 0.35);
      a.orb(hair, i * 0.395, 0.026, -0.094, 0.226, 0.263, 0.245);
      a.orb('#ffd76e', i * 0.341, -0.118, 0.101, 0.071);
    }
  }
  eye.mesh(eyes);
  a.orb(tint(skin, 0.883), 0, -0.113, 0.389, 0.085, 0.081, 0.056);
  for (const i of [-1, 1]) a.beam('#713725', [0, -0.209, 0.345], [i * 0.06, -0.192, 0.336], 0.011, 0.011, 6);
  for (let j = -2; j <= 2; j++)
    a.orb(hair, j * 0.126, 0.213 - 0.027 * ((j + 2) % 3), 0.255 - Math.abs(j) * 0.025, 0.211, 0.197, 0.166, [
      0,
      j * 0.24,
      0.51,
    ]);
  if (job === 'mill') {
    for (const i of [-1, 1]) {
      a.orb('#3b201c', i * 0.085, -0.177, 0.377, 0.227, 0.092, 0.099, [0, 0, -i * 0.259]);
      a.orb(hair, i * 0.241, -0.16, 0.165, 0.107, 0.265, 0.213, [0, 0, i * -0.15]);
    }
    a.orb(hair, 0, -0.281, 0.179, 0.423, 0.212, 0.278);
    a.orb('#2e4d6c', 0, 0.26, 0.012, 0.898, 0.37, 0.798);
    a.orb('#416d92', -0.022, 0.362, -0.035, 0.832, 0.363, 0.786, [0, 0, -0.095]);
    a.orb('#273a56', 0, 0.185, 0.329, 0.754, 0.086, 0.371);
    a.box(gold, 0, 0.27, 0.404, 0.182, 0.071, 0.037);
  } else if (job === 'field') {
    a.cyl('#c17b24', 0, 0.24, 0, 0.553, 0.574, 0.061, 18);
    a.cyl('#f0b742', 0, 0.298, 0, 0.338, 0.57, 0.101, 18);
    a.cyl('#e7a52f', 0, 0.416, 0, 0.262, 0.366, 0.245, 16);
    a.ring('#f7ca59', 0, 0.538, 0, 0.262, 0.035, 16);
    a.cyl('#216457', 0, 0.336, 0, 0.366, 0.397, 0.083, 16);
    for (let j = 0; j < 6; j++)
      a.orb(
        '#fff5d1',
        0.298 + 0.064 * Math.sin((j * tau) / 6),
        0.368 + 0.069 * Math.cos((j * tau) / 6),
        0.243,
        0.082,
        0.081,
        0.076
      );
    a.orb('#ff8c24', 0.295, 0.373, 0.288, 0.082);
  } else if (job === 'bakery') {
    a.cyl('#fff2cc', 0, 0.278, 0, 0.39, 0.406, 0.213, 16);
    a.ring('#d45533', 0, 0.218, 0, 0.413, 0.065, 16);
    for (let j = 0; j < 7; j++)
      a.orb(
        j % 2 ? '#fff4d6' : '#fff9e7',
        0.23 * Math.sin((j * tau) / 7),
        0.433,
        0.221 * Math.cos((j * tau) / 7),
        0.46,
        0.422,
        0.439
      );
    a.orb('#fff8dc', 0, 0.542, 0, 0.583, 0.38, 0.534);
    a.orb(hair, 0, 0.128, -0.384, 0.384, 0.4, 0.38);
  } else if (job === 'orchard') {
    a.orb('#864183', 0, 0.287, -0.044, 0.899, 0.521, 0.812);
    a.ring('#e57b63', 0, 0.206, 0, 0.427, 0.081, 16);
    for (let j of [-1, 1]) a.orb('#ffbb4a', 0.213 + 0.092 * j, 0.29, 0.369, 0.159, 0.184, 0.08, [0, 0.25, j * 0.54]);
    a.orb('#f37b4f', 0.23, 0.299, 0.371, 0.126);
  } else {
    a.cyl('#e88a21', 0, 0.337, 0, 0.326, 0.394, 0.257, 16);
    a.orb('#ffbd32', 0, 0.456, 0, 0.633, 0.124, 0.66);
    a.cyl('#fec044', 0, 0.204, 0, 0.401, 0.516, 0.11, 18);
    a.cyl('#385549', 0, 0.275, 0, 0.397, 0.423, 0.073, 16);
    a.orb('#f5ecbf', -0.36, 0.441, 0.014, 0.124, 0.375, 0.083, [0, 0.18, 0.426]);
  }
  a.mesh(model);
  return { model, eyes };
}
function carried(parent: T.Group, key: Good) {
  const g = group(parent, 0, 0.777, 0.477),
    a = new Art();
  if (key === 'grain') {
    for (let i = -3; i <= 3; i++) {
      const h = 0.43 + 0.047 * Math.sin(i * 4);
      a.beam('#cc8f28', [i * 0.043, -0.25, 0], [i * 0.092, h, 0], 0.031, 0.022, 5);
      a.lump('#ffd34b', i * 0.092, h, 0.008, 0.116, 0.296, 0.141, [0, 0, -i * 0.103], 1);
    }
    a.box('#a14f27', 0, 0.003, 0, 0.472, 0.076, 0.153);
    g.rotation.z = -1.158;
  } else if (key === 'flour') {
    sack(a, 0, -0.218, 0, 1.113);
    a.orb('#c79b5d', 0, 0.09, 0.219, 0.088, 0.187, 0.122);
  } else {
    a.cyl('#b5713d', 0, 0, 0, 0.428, 0.342, 0.154, 12);
    a.ring('#e5aa5a', 0, 0.076, 0, 0.431, 0.067);
    if (key === 'bread') {
      loaf(a, 0.019, 0.198, -0.114, 1.12, 0.06);
      loaf(a, -0.02, 0.201, 0.151, 1.04, 0.043);
    } else if (key === 'apple')
      for (let j = -2; j < 3; j++) a.orb(j % 2 ? '#fd4c2c' : '#c92919', j * 0.113, 0.212, (j % 2) * 0.16, 0.235);
    else {
      a.orb('#72a5a9', 0, 0.172, 0, 0.532, 0.234, 0.209);
      a.lump('#267083', -0.286, 0.179, 0, 0.15, 0.13, 0.27, 0, 0);
      a.orb('#0f2422', 0.201, 0.219, 0.074, 0.043);
    }
  }
  a.mesh(g);
  g.visible = false;
  return g;
}
function model(parent: T.Group, c: Resident) {
  const g = group(parent),
    body = group(g),
    look = c.look,
    { skin, cloth, accent, job } = look;
  g.userData.resident = c.id;
  const sh = contact(g, 0, 0.026, 0, 1.51, 1.07, 0.713);
  const a = new Art();
  a.cyl(cloth, 0, 0.812, 0, 0.246, 0.318, 0.607, 12);
  a.orb(cloth, 0, 0.983, 0, 0.612, 0.337, 0.542);
  a.ring(tint(cloth, 0.61), 0, 0.538, 0, 0.323, 0.065, 12);
  a.ring('#653725', 0, 0.682, 0, 0.315, 0.091, 12);
  a.box(gold, 0, 0.679, 0.318, 0.117, 0.081, 0.038);
  a.orb(accent, 0, 1.081, 0.035, 0.607, 0.166, 0.536);
  a.orb(accent, -0.134, 1.019, 0.261, 0.121, 0.22, 0.083, [0, 0, -0.327]);
  if (job === 'field' || job === 'bakery') {
    a.cyl(tint(cloth, 0.88), 0, 0.595, 0, 0.282, 0.402, 0.31, 12);
    a.bevel('#fff0cb', 0, 0.682, 0.298, 0.362, 0.495, 0.091, 0.031);
    a.box('#e8ceb0', 0, 0.64, 0.351, 0.197, 0.111, 0.026);
    for (const j of [-1, 1]) a.beam('#fff2c2', [j * 0.121, 0.77, 0.294], [j * 0.197, 1.043, 0.192], 0.052, 0.041);
  } else if (job === 'orchard') {
    a.cyl('#773976', 0, 0.577, 0, 0.282, 0.433, 0.336, 12);
    a.ring('#ce657f', 0, 0.423, 0, 0.428, 0.054, 12);
  } else {
    for (let j of [-1, 1]) a.box(tint(cloth, 1.417), j * 0.158, 0.928, 0.214, 0.079, 0.283, 0.077);
    a.bevel(split, 0.272, 0.667, 0.158, 0.156, 0.16, 0.101, 0.023);
  }
  a.mesh(body);
  const face = head(body, look);
  const legs: T.Group[] = [],
    arms: T.Group[] = [];
  for (const sign of [-1, 1]) {
    const leg = group(body, sign * 0.141, 0.548, 0);
    a.cyl('#453338', 0, -0.168, 0, 0.105, 0.088, 0.326, 8);
    a.cyl('#603422', 0, -0.351, 0, 0.112, 0.123, 0.21, 9);
    a.ring('#93542c', 0, -0.297, 0, 0.129, 0.055, 8);
    a.bevel('#4e2c23', 0, -0.451, 0.06, 0.235, 0.167, 0.359, 0.059);
    a.box('#37241d', 0, -0.523, 0.061, 0.233, 0.047, 0.335);
    a.mesh(leg);
    legs.push(leg);
    const arm = group(body, sign * 0.29, 1.01, 0);
    a.orb(cloth, 0, -0.099, 0, 0.253, 0.355, 0.25);
    a.cyl(tint(cloth, 0.81), 0, -0.233, 0, 0.108, 0.102, 0.182, 9);
    a.ring(accent, 0, -0.293, 0, 0.112, 0.077, 10);
    a.orb(skin, 0, -0.38, 0, 0.208, 0.251, 0.224);
    a.mesh(arm);
    arms.push(arm);
  }
  const cargo = new Map(goods.map((k) => [k, carried(body, k)]));
  const pole = group(body, 0.297, 0.866, 0.365);
  a.beam('#d59345', [0, 0, 0], [0, 1.29, 1.426], 0.039, 0.014, 7);
  a.beam('#ede4bb', [0, 1.29, 1.426], [0, -1.312, 1.429], 0.008, 0.008, 4);
  a.orb('#ff5840', 0, -1.29, 1.429, 0.135);
  a.orb('#eee1ae', 0, -1.232, 1.429, 0.104);
  a.mesh(pole);
  const sickle = group(arms[1], 0, -0.401, 0.079);
  a.cyl(wood, 0, -0.11, 0, 0.033, 0.037, 0.48, 8);
  for (let j = 0; j < 7; j++) {
    const end = (k: number): Vec => [0.22 * Math.sin(0.42 * k), -0.538 + 0.215 * Math.cos(k * 0.42), 0];
    a.beam('#e2e8d8', end(j), end(j + 1), 0.05 - j * 0.004);
  }
  a.mesh(sickle);
  const peel = group(body, 0.094, 0.966, 0.314);
  a.beam(timber, [0, 0, -0.194], [0, 0, 0.52], 0.042, 0.047, 8);
  a.bevel(split, 0, 0, 0.601, 0.506, 0.042, 0.428, 0.018);
  loaf(a, 0, 0.089, 0.628, 0.78, 0.081);
  a.mesh(peel);
  peel.visible = false;
  const cup = group(body, 0.137, 1.014, 0.431);
  a.cyl('#5da4a4', 0, 0, 0, 0.102, 0.075, 0.184);
  a.ring('#fed883', 0, 0.086, 0, 0.104, 0.021);
  a.ring('#4083a4', 0, 0.097, 0, 0.086, 0.011);
  a.mesh(cup);
  cup.visible = false;
  const snack = group(body, 0, 1.127, 0.449);
  const apple = new Art();
  apple.orb('#ef442a', 0, 0, 0, 0.228, 0.236, 0.219);
  apple.lump('#64ad35', 0.03, 0.121, 0, 0.121, 0.07, 0.066, 0.6);
  apple.mesh(snack);
  loaf(a, 0, 0, 0, 0.815, 0.164);
  a.mesh(snack);
  snack.visible = false;
  const sheaf = group(body, -0.231, 0.921, 0.415);
  for (let i = 0; i < 4; i++) {
    a.beam('#ffb831', [-0.071 + 0.037 * i, -0.19, 0], [i * 0.046 - 0.095, 0.138, 0], 0.018, 0.018, 6);
    a.lump('#ffdb62', i * 0.046 - 0.095, 0.18, 0, 0.065, 0.17, 0.091);
  }
  a.mesh(sheaf);
  sheaf.visible = false;
  const coin = group(g);
  a.cyl('#de8322', 0, 0, 0, 0.204, 0.204, 0.062, 16, [pi / 2, 0, 0]);
  for (let side of [-1, 1]) {
    a.cyl('#ffcc4a', 0, 0, 0.035 * side, 0.188, 0.188, 0.024, 16, [pi / 2, 0, 0]);
    a.box('#fff4af', 0, 0, 0.053 * side, 0.115, 0.115, 0.008, [0, 0, pi * 0.25]);
  }
  a.mesh(coin, glow, false, false);
  coin.visible = false;
  const pay = { coin, balance: c.coins, since: -10 };
  return { g, body, sh, face, legs, arms, cargo, pole, sickle, peel, cup, snack, sheaf, pay };
}
const angleDelta = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export class Actors {
  actors: ReturnType<typeof model>[];
  private set: VillageSet;
  private sim: Village;
  constructor(set: VillageSet, sim: Village) {
    this.set = set;
    this.sim = sim;
    this.actors = sim.people.map((c) => model(set.root, c));
    for (let c of sim.people) this.actors[c.id].g.rotation.y = c.heading;
  }
  update(dt: number, time: number, still: boolean) {
    const sim = this.sim;
    this.set.working.clear();
    for (const [key, stack] of this.set.stock) {
      stack.forEach((o, i) => (o.visible = i < sim.stock[key as Good]));
    }
    for (const c of sim.people) {
      const { g, body, arms, legs, face, cargo, pole, sickle, peel, cup, snack, sheaf, pay } = this.actors[c.id];
      const site = c.order?.site,
        working = !!c.order && !c.walk.length && !c.moving;
      const fishing = working && site === 'jetty',
        harvest = working && site === 'field';
      if (working && site) this.set.working.add(site);
      const inside =
        (working && (site === 'inn' || site === 'sleep')) ||
        (!site && c !== sim.control && c.rest > 0 && dist(c.at, sites.inn.goal) < 0.03);
      g.visible = !c.asleep && !inside;
      let x = c.at.x,
        z = c.at.z;
      if (c.moving) {
        // Give another pedestrian space for their shoulders when passing on a trail.
        for (const other of sim.people)
          if (other !== c && !other.asleep) {
            const d = dist(c.at, other.at);
            if (d >= 0.82) continue;
            const f = (0.82 - d) * (other.moving ? 0.49 : 0.81) * (c.id < other.id ? 1 : -1);
            const nx = x + f * 0.593,
              nz = z + f * 0.805;
            if (this.set.paths.clear(nx, nz, 0.232)) {
              x = nx;
              z = nz;
            }
          }
      }
      g.position.set(x, walkY(x, z), z);
      // A brief toss only when the payment actually settles.
      if (c.coins !== pay.balance) {
        pay.balance = c.coins;
        pay.since = time;
      }
      const f = (time - pay.since) / 1.18;
      pay.coin.visible = !still && f < 1;
      if (pay.coin.visible) {
        const k = Math.sin(f * pi);
        pay.coin.rotation.y = f * tau * 1.5;
        pay.coin.scale.setScalar(Math.min(1, 4 * k));
        pay.coin.position.set(-0.49, 1.64 + 1.11 * k, 0.324);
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
      const carriedKey = !working || site === 'market' ? carrying : undefined;
      cargo.forEach((o, k) => (o.visible = k === carriedKey));
      pole.visible = fishing;
      sickle.visible = harvest;
      peel.visible = working && site === 'bakery';
      peel.position.z = 0.335 + 0.096 * work;
      peel.rotation.x = -0.045 * work;
      cup.visible = working && site === 'well';
      cup.position.y = 1.034 + 0.12 * work;
      cup.rotation.x = 0.046 - 0.226 * work;
      sheaf.visible = working && (site === 'field' || site === 'mill');
      sheaf.rotation.x = site === 'mill' ? 1.63 + 0.46 * work : 0.46 + work * 0.18;
      snack.visible = working && site === 'eat';
      snack.children[0].visible = !c.bag.bread;
      snack.children[1].visible = !!c.bag.bread;
      snack.position.y = 1.074 + 0.116 * work;
      legs[0].rotation.x = swing * 0.662;
      legs[1].rotation.x = -swing * 0.662;
      body.position.y = still ? 0 : 0.021 + 0.021 * Math.sin(t * 3.59) + Math.abs(swing) * 0.079;
      body.rotation.z = -swing * 0.044;
      body.rotation.x = harvest ? 0.211 + 0.12 * work : working && site === 'well' ? 0.2 : 0.01;
      face.model.rotation.y = still ? 0 : Math.sin(t * 1.16) * 0.122;
      face.model.rotation.x = (working ? 0.113 : -0.088) + work * 0.061;
      face.eyes.scale.y = !still && t % 4.08 < 0.124 ? 0.072 : 1;
      for (let i = 0; i < 2; i++) {
        const sign = i * 2 - 1;
        const arm = arms[i];
        arm.rotation.z = sign * (carriedKey ? -0.013 : 0.143);
        arm.rotation.x = carriedKey ? -1.238 : fishing ? -1.23 : sign * swing * 0.578;
        if (working && !fishing) {
          if (site === 'orchard') arm.rotation.x = -2.075 + sign * 0.6 * work;
          else if (site === 'eat' || site === 'well') arm.rotation.x = -1.751 - work * 0.293;
          else if (site === 'bakery') arm.rotation.x = -1.408 + sign * 0.148 * work;
          else if (site === 'mill') arm.rotation.x = -1.4 + sign * 0.122 * work;
          else if (site === 'field') arm.rotation.x = i ? -1.063 + 0.541 * work : -1.363;
          else if (site === 'market') arm.rotation.x = -1.392 + 0.091 * work;
          else if (site !== 'sleep' && site !== 'inn') arm.rotation.x = -1.1 + sign * 0.611 * work;
        }
      }
    }
  }
}
