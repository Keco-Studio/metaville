import * as T from 'three';
import { Art, contact, dark, glow, glowSprite, group, pi, split, tau, timber, tint, wood } from './art.ts';
import { benches, ground, local, seeded } from './landmarks.ts';
import type { VillageSet } from './set.ts';

function grinder(v: VillageSet) {
  const p = benches.mill,
    r = seeded(732),
    g = group(v.root, p.x, ground(p.x, p.z), p.z, -0.145);
  g.userData.place = 'mill';
  v.paths.circle(p.x, p.z, 0.502);
  const a = new Art();
  for (let j of [-1, 1]) {
    for (let i of [-1, 1]) a.box(timber, 0.281 * i, 0.149, 0.281 * j, 0.14, 0.695, 0.14);
    a.box(wood, 0, 0.314, j * 0.279, 0.738, 0.13, 0.15);
  }
  a.cyl(wood, 0, 0.413, 0, 0.469, 0.417, 0.132);
  a.cyl('#ae906c', 0, 0.537, 0, 0.455, 0.451, 0.155, 16);
  a.cyl('#5c5344', 0, 0.613, 0, 0.45, 0.457, 0.056, 16);
  a.mesh(g);
  const wheel = group(g);
  a.cyl('#bbb39a', 0, 0.716, 0, 0.467, 0.473, 0.176, 16);
  a.ring('#766e5d', 0, 0.678, 0, 0.478, 0.06, 16);
  for (let j = 0; j < 16; j++) {
    const t = (j * tau) / 16;
    a.box('#8c836c', Math.sin(t) * 0.298, 0.801, Math.cos(t) * 0.298, 0.019, 0.021, 0.286, t);
  }
  a.cyl(dark, 0, 0.812, 0, 0.132, 0.132, 0.042);
  for (let j = 0; j < 34; j++) {
    const t = tau * r(),
      u = r() ** 2 * 0.319 + 0.033;
    a.lump(j % 3 ? '#ffd466' : '#fce1a9', Math.sin(t) * u, 0.836, Math.cos(t) * u, 0.049, 0.045, 0.066, t, 0);
  }
  a.ring(wood, 0.343, 0.926, 0, 0.033, 0.27, 8);
  a.orb(split, 0.343, 1.051, 0, 0.126);
  a.mesh(wheel);
  v.animate.push((t) => {
    if (v.working.has('mill')) wheel.rotation.y = t * 2.853;
  });
  contact(g, 0, 0.025, 0, 1.655, 1.578);
}
function oven(v: VillageSet) {
  const g = group(v.spots.get('bakery')!, 1.74, 0, 2.329),
    a = new Art(),
    r = seeded(524);
  const p = local(-8.3, 3.64, 0.295, 1.74, 2.41);
  v.paths.rect(p.x, p.z, 1.587, 1.082, 0.295);
  // Storage under a stone hearth, with the oven mouth at the height of the peel.
  a.box('#683c27', 0, 0.452, -0.151, 1.384, 0.869, 0.538);
  for (const s of [-1, 1]) {
    a.box(timber, s * 0.657, 0.434, 0.119, 0.15, 0.87, 0.846);
    for (let j = 0; j < 3; j++)
      a.box(j === 1 ? '#b1754e' : '#ac6038', s * 0.621, 0.83 + j * 0.226, 0.057, 0.262, 0.216, 0.858);
  }
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 6; i++) {
      const x = (i - 2.5) * 0.19,
        y = 0.195 + j * 0.202;
      a.cyl(wood, x, y, 0.322, 0.103, 0.096, 0.396, 8, [pi / 2, 0, 0]);
      a.cyl(j % 2 ? '#f5c077' : '#cc944d', x, y, 0.514, 0.081, 0.081, 0.02, 8, [pi / 2, 0, 0]);
    }
  a.bevel('#87614b', 0, 0.81, 0.021, 1.654, 0.205, 1.147, 0.043);
  a.bevel('#deb67f', 0, 0.903, 0.072, 1.516, 0.078, 1.115, 0.032);
  a.box('#502b20', 0, 1.226, 0.014, 1.196, 0.62, 0.761);
  a.orb('#bc5d35', 0, 1.354, -0.034, 1.573, 1.314, 1.088);
  a.cyl('#341f1a', 0, 1.246, 0.44, 0.525, 0.525, 0.107, 20, [pi / 2, 0, 0]);
  a.box('#2e1c1b', 0, 1.077, 0.416, 1.034, 0.292, 0.194);
  for (let i = 0; i < 11; i++) {
    const t = ((i + 0.5) * pi) / 11;
    a.box(
      tint(i === 5 ? '#e19858' : '#ba602e', 0.86 + r() * 0.34),
      0.607 * Math.cos(t),
      1.221 + 0.607 * Math.sin(t),
      0.425,
      i === 5 ? 0.286 : 0.234,
      0.175,
      0.296,
      [0, 0, t]
    );
  }
  a.mesh(g);
  const coals = new Art();
  for (let j = 0; j < 4; j++) coals.orb('#eb5723', (j - 1.5) * 0.18, 1.012, 0.526, 0.25, 0.175, 0.104);
  coals.mesh(g, glow, false, false);
  const flame = group(g, 0, 1.029, 0.543);
  for (let i = -3; i <= 3; i++) {
    for (let j = 0; j < 2; j++) {
      const h = (0.19 + r() * 0.254) * (j ? 0.59 : 1);
      coals.lump(j ? '#ffee91' : '#fa8a1f', i * 0.111, h * 0.381, 0.033 * j, 0.14, h, 0.047, [0, 0, i * 0.122]);
    }
  }
  coals.mesh(flame, glow, false, false);
  const fire = glowSprite(g, 0, 1.134, 0.624, 1.574, '#ff651c', 0.55);
  const light = new T.PointLight('#ff7427', 0.6, 2.379, 1.38);
  light.position.set(0, 1.251, 0.79);
  g.add(light);
  v.animate.push((time, night) => {
    const baking = v.working.has('bakery'),
      flicker = 0.87 + 0.16 * Math.sin(time * 17) + 0.14 * Math.sin(time * 9);
    flame.scale.y = (baking ? 1.31 : 0.58) * flicker;
    fire.material.opacity = (baking ? 0.856 : 0.37) * flicker;
    light.intensity = (baking ? 1.85 : 0.61) * (0.7 + night * 0.35) * flicker;
  });
}
export function workshops(v: VillageSet) {
  grinder(v);
  oven(v);
}
