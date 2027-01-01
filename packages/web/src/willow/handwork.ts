import { lips } from '../three/anatomy';
import { mug } from '../three/ceramics';
import { Sculpt } from '../three/sculpt';
import { sheaf as bundle } from '../three/crops';
import * as T from 'three';
import { group, pi } from '../three/art';
import { sickle as forge, bakerPeel } from '../three/handtools';
import type { Arm } from '../three/limbs';
import { reach, grasp, turnHandle } from '../three/grip';
import { apple, loaf } from '../three/props';
import { benches, dist, sites, smooth } from '../../../shared/src/willow/landmarks';
import { duration, type Resident } from '../../../shared/src/willow/village';
import type { VillageSet } from './set';

/** Props are in the coordinate system of the torso. Both hands aim at
 * points on the object, so the grip survives a turn, a lean or a pause. */
export function handwork(body: T.Group, arms: Arm[]) {
  const a = new Sculpt(),
    sickle = group(body);
  forge(a, true);
  a.mesh(sickle);
  const peel = group(body);
  bakerPeel(a, true);
  loaf(a, 0, 0.098, 0.396, 0.752, 0.426);
  a.mesh(peel);

  const cup = group(body);
  mug(a, 0, -0.105, 0, '#469184', 1.119, true);
  a.mesh(cup);
  cup.scale.setScalar(0.689);

  const snack = group(body);
  apple(a, 0, 0, 0, 0.436);
  a.mesh(snack);
  loaf(a, 0, 0, 0, 0.571, 0.071);
  a.mesh(snack);
  const sheaf = group(body);
  bundle(a, 0, -0.202, 0, 0.884);
  a.mesh(sheaf);
  const picked = [0, 1].map((i) => {
    const obj = group(body);
    apple(a, 0, 0, 0, 0.576, 2 * i);
    a.mesh(obj);
    return obj;
  });
  for (const o of [sickle, peel, cup, snack, sheaf, ...picked]) o.visible = false;
  const tmp = new T.Vector3();

  function pose(set: VillageSet, c: Resident, working: boolean, still: boolean) {
    const site = working ? c.order?.site : undefined;
    sickle.visible = site === 'field';
    peel.visible = site === 'bakery';
    cup.visible = site === 'well';
    snack.visible = site === 'eat';
    sheaf.visible = sickle.visible || site === 'mill';
    for (const obj of picked) obj.visible = false;
    if (!site) return;
    const phase = still ? 0.42 : 1 - c.left / duration[site];
    const wave = still ? 0 : Math.sin(phase * pi * 4);
    if (site === 'well' || site === 'eat') {
      const drinking = site === 'well',
        prop = drinking ? cup : snack;
      // Only the first visitor stands within reach of the bronze spout.
      // The others hold their filled cups clear of the person in front.
      const dip = drinking && dist(c.at, sites.well.goal) < 0.121 ? smooth(0.39, 0.137, phase) : 0;
      if (dip > 0) set.filling.value = smooth(0.86, 0.974, dip);
      const lift = smooth(0.24, 0.56, phase) * smooth(0.99, 0.848, phase);
      body.rotation.x = 0.043 + 0.259 * dip;
      body.position.y -= 0.047 * dip;
      const end = drinking ? lips - 0.054 : c.bag.bread ? lips - 0.031 : lips - 0.008;
      const depth = drinking ? 0.218 : c.bag.bread ? 0.224 : 0.184;
      prop.position.set(0, 1.156 + 0.089 * dip + (end - 1.156) * lift, 0.403 + 0.161 * dip + (depth - 0.403) * lift);
      prop.rotation.x = (drinking ? -0.39 : 0.174) * lift - 0.302 * dip;
      snack.children[0].visible = !c.bag.bread;
      snack.children[1].visible = !!c.bag.bread;
      const radius = drinking ? 0.091 : c.bag.bread ? 0.138 : 0.067;
      arms.forEach((arm, i) => reach(arm, (2 * i - 1) * radius, prop.position.y - 0.019, prop.position.z - 0.014));
    } else if (site === 'bakery') {
      body.rotation.x = 0.049 + 0.036 * wave;
      const push = 0.383 + 0.078 * wave;
      peel.position.set(0.042, 1.042, push);
      peel.rotation.set(0.041 * wave, -0.095, 0);
      grasp(arms[1], peel, -0.151);
      grasp(arms[0], peel, 0.045);
    } else if (site === 'field') {
      // Sweep across the standing grain, then lift the cutting edge on
      // the return stroke. The point stays in front of the other hand.
      const up = still ? 0.73 : 0.5 + 0.5 * Math.cos(phase * pi * 4);
      body.rotation.x = 0.307 - 0.161 * up;
      body.position.y -= 0.108 * (1 - up);
      sheaf.position.set(-0.212, 0.946 + 0.109 * up, 0.348);
      sheaf.rotation.set(0.397 - 0.211 * up, -0.157, -0.176);
      reach(arms[0], -0.212, sheaf.position.y - 0.033, 0.301);
      sickle.position.set(0.272 + 0.079 * wave, 0.902 + 0.179 * up, 0.374 - 0.047 * up);
      sickle.rotation.set(0.046 - 0.459 * up, 0.72 + 0.529 * wave, -0.217 - 0.21 * up, 'YXZ');
      grasp(arms[1], sickle);
      // Follow the moving edge, not the field centre. The same uniforms
      // feed stems and ears when several people harvest side by side.
      sickle.localToWorld(set.blades[set.cutters.value++].set(-0.182, 0, 0.395));
    } else if (site === 'mill' && set.quern) {
      const side = Number(c.at.x < benches.mill.x);
      body.rotation.x = 0.173;
      set.quern.knobs[side].getWorldPosition(tmp);
      body.worldToLocal(tmp);
      turnHandle(arms[1 - side], tmp, body.rotation.x);
      const x = side ? 0.236 : -0.236;
      sheaf.position.set(x, 1.019, 0.397);
      sheaf.rotation.set(1.71 + 0.316 * wave, side ? -0.32 : 0.32, 0);
      reach(arms[side], x, 1.002, 0.389);
    } else if (site === 'orchard') {
      const branch = set.boughs.find((b) => Math.abs(b.x - c.at.x) < 0.04);
      // Leaning the whole torso into the bough would put Bram's beard
      // through the inner apple. The hand can reach from an upright pose.
      body.rotation.x = 0.018;
      picked.forEach((obj, i) => {
        const s = i * 2 - 1;
        const t = phase * 2 - i;
        const up = smooth(0, 0.273, t) * smooth(0.931, 0.321, t);
        const pick = smooth(0.29, 0.872, t);
        const hanging = branch?.apples[i];
        if (hanging) body.worldToLocal(hanging.getWorldPosition(tmp));
        else tmp.set(0.245 * s, 1.489, 0.537);
        obj.position.set(0.197 * s, 1.022, 0.357).lerp(tmp, 1 - pick);
        obj.visible = t > 0.29;
        if (hanging) hanging.visible = !obj.visible;
        const hand = tmp.copy(obj.position);
        if (!obj.visible) hand.set(0.243 * s, 0.871, 0.199).lerp(obj.position, up);
        reach(arms[i], hand.x, hand.y - 0.035, hand.z - 0.04);
      });
    }
  }
  return pose;
}
