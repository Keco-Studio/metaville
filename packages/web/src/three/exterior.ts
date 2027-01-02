import { surface } from './surface';
import { bracket, casing, panes } from './metalwork';
import { UP, type Plan } from './plan';
import { millCap, millTower, balcony } from './landmarks';
import * as T from 'three';
import {
  Art,
  col,
  joinFacade,
  dark,
  gold,
  group,
  mat,
  pi,
  seeded,
  split,
  tau,
  timber,
  tint,
  windowLight,
  wood,
} from './art';
import {
  sails,
  roof,
  walls,
  pane,
  door,
  flue,
  awning,
  sign,
  ivy,
  reds,
  blues,
  honey,
  cream,
  plaster,
  type Rng,
} from './architecture';
import { Hearth } from './stage';
import { own } from '@metaville/shared';

/** Snow collects on the upward-facing shingles. The exposed edges still
 * show the roof colour and the fascia and walls stay dry. */
export const snowRoof = mat.clone();
snowRoof.onBeforeCompile = (shader) => {
  surface(shader);
  shader.vertexShader =
    'varying vec3 localRoof; varying float slope;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
    #include <begin_vertex>
    localRoof=position;
    slope=normal.y;
  `
    );
  shader.fragmentShader =
    'varying vec3 localRoof; varying float slope;\n' +
    shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
    #include <color_fragment>
    float tint=sin(localRoof.z*2.25+localRoof.x*1.37)+cos(localRoof.z*5.7-localRoof.x*2.64);
    float depth=smoothstep(-.46,.53,localRoof.y-.612+tint*.244);
    float cover=smoothstep(.36,.767,slope)*(.37+.57*depth);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.817,.907,.945)+tint*.016,cover);
  `
    );
};

const green = ['#394f48', '#4c5848', '#38483d', '#596351', '#52604f', '#505746'];
const straw = ['#967245', '#92744c', '#9a714b', '#a3825b', '#83633e', '#a17948'];
const slate = ['#484554', '#62525c', '#6b6062', '#625661', '#766663', '#524c57'];
const violet = ['#534756', '#685662', '#735d65', '#524550', '#6f585c', '#564654'];

const byTrade: Record<string, [string[], string, string]> = {
  baker: [honey, '#fff1bf', '#26615b'],
  miller: [reds, '#e0d2af', '#276571'],
  farmer: [straw, '#c8aa72', '#558052'],
  healer: [green, '#ead5cb', '#654674'],
  fisher: [blues, '#a3ada1', '#a74727'],
  woodcutter: [green, '#cd9050', '#753e28'],
  carpenter: [reds, '#b6986f', '#295c66'],
  miner: [slate, '#cec6b4', '#9d4324'],
  hunter: [honey, '#c68742', '#356246'],
  cook: [blues, '#f2c867', '#b74027'],
  forager: [violet, '#f2deaf', '#517346'],
};
const byKind: Record<string, [string[], string, string]> = {
  inn: [blues, cream, '#2c6a6a'],
  workshop: [slate, '#ae885b', '#42678c'],
  bakery: [reds, plaster, '#397966'],
  healer: [green, '#d0b9aa', '#81567d'],
  mill: [reds, '#f4e4c9', '#36718a'],
};
function colours(p: Plan): [string[], string, string] {
  if (p.look) {
    const { colour, accent } = p.look;
    return [
      [0.84, 1.07, 0.94, 0.75, 1.26, 1.19].map((f) => '#' + tint(colour, f).getHexString()),
      '#' + col(accent).clone().lerp(col(plaster), 0.71).getHexString(),
      accent,
    ];
  }
  if (p.hut) return [straw, '#c88f53', '#594234'];
  return (
    own(byKind, p.kind) ?? own(byTrade, p.trade) ?? [[honey, reds, green, blues][p.seed % 4], plaster, '#a44e36']
  );
}
export type Outside = { lights: Hearth[]; smoke?: Hearth; turn?: T.Group; window: T.Mesh[] };
export function lantern(g: T.Group, a: Art, x: number, y: number, z: number, s = 1) {
  casing(a, x, y, z, s);
  panes(a, x, y, z, s, 0.96);
  const h = new Hearth(g, x, y, z, 'lantern', s);
  const light = new Art();
  panes(light, 0, 0, 0, s);
  light.mesh(h.root, windowLight, false, false);
  return h;
}
function mill(g: T.Group, p: Plan, a: Art, r: Rng) {
  const z = p.front - 1.26,
    h = p.wall + 2.21;
  const base = group(g, 0, p.wall - 0.31, z);
  const cupola = new Art();
  millTower(cupola, '#ffeaca', false);
  millCap(cupola, 3.321, 0.872, blues);
  cupola.mesh(base);
  for (const side of [-1, 1]) pane(base, side * 1.417, 2.245, 0, (side * pi) / 2, r, false, false, '', 0.721);
  a.cyl(timber, 0, h, p.front + 0.25, 0.214, 0.253, 1.34, 12, [pi / 2, 0, 0]);
  const blades = group(g, 0, h, p.front + 0.884),
    b = new Art();
  blades.scale.setScalar(Math.min(0.916, (p.w - 0.28) / 7.4));
  sails(blades, b);
  return blades;
}
function shopEmblem(a: Art, x: number, y: number, z: number, k: string) {
  sign(a, x, y, z, k);
  if (k === 'workshop') {
    a.plank(split, x - 0.035, y - 0.036, z + 0.182, 0.09, 0.591, 0.049, [0, 0, -0.57]);
    a.box('#ecd49a', x + 0.089, y + 0.144, z + 0.188, 0.471, 0.163, 0.092, [0, 0, -0.57]);
  } else if (k === 'healer') {
    a.box('#ffe4bb', x, y, z + 0.16, 0.168, 0.61, 0.086);
    a.box('#ffe4bb', x, y, z + 0.16, 0.61, 0.174, 0.086);
  } else if (k === 'mill') {
    for (const s of [-1, 0, 1]) {
      a.beam(gold, [x, y - 0.295, z + 0.162], [x + s * 0.148, y + 0.205, z + 0.162], 0.028);
      a.lump('#ffe39e', x + s * 0.129, y + 0.147, z + 0.166, 0.108, 0.252, 0.083, [0, 0, -0.42 * s], 1);
    }
  }
}

function timberCladding(b: Art, p: Plan, r: Rng, c: string) {
  for (const s of [-1, 1]) {
    for (let y = 0.737; y < p.wall - 0.2; y += 0.258) {
      b.box(tint(c, 0.81 + r() * 0.31), 0, y, p.front * s, p.w - 0.115, 0.233, 0.082);
      b.box(tint(c, 0.79 + r() * 0.26), s * p.right, y, 0, 0.083, 0.233, p.d - 0.132);
    }
  }
}
function bell(p: Plan, a: Art, palette: string[]) {
  const y = p.wall + p.peak;
  a.plank(wood, 0, y + 0.17, 0, 1.09, 0.19, 1.162);
  a.box(plaster, 0, y - 0.23, 0, 1.071, 0.591, 1.153);
  for (const x of [-0.383, 0.383])
    for (const z of [-0.38, 0.38]) a.plank(timber, x, y + 0.667, z, 0.119, 1.132, 0.114);
  a.cyl(gold, 0, y + 0.684, 0, 0.136, 0.261, 0.48, 9);
  a.orb(gold, 0, y + 0.442, 0, 0.192);
  a.cyl(palette[2], 0, y + 1.563, 0, 0.066, 0.996, 0.98, 4, pi / 4);
  a.orb(gold, 0, y + 2.104, 0, 0.225);
}
export function exterior(g: T.Group, p: Plan): Outside {
  const { w, d, wall: h, kind: k, front: z, two } = p,
    r = seeded(53543 + p.seed * 6989);
  const [palette, wall, shutter] = colours(p);
  const a = new Art(),
    state: Outside = { lights: [], window: [] };
  const inn = k === 'inn',
    bake = k === 'bakery',
    main = bake || inn || k === 'workshop' || k === 'healer' || k === 'mill';
  walls(g, w, h, d, r, two, wall);
  if (
    p.hut ||
    k === 'workshop' ||
    (p.home && ['woodcutter', 'hunter', 'carpenter', 'fisher'].includes(p.trade ?? ''))
  )
    timberCladding(a, p, r, wall);
  const jutted = p.look?.shape === 'hall';
  roof(g, d, w, h, p.peak, palette, r, true, wall, wood, inn);
  for (const side of [-1, 1]) {
    const n = Math.max(1, Math.min(5, Math.floor((w - 2.512) / 4.2)));
    for (let i = 0; i < n; i++) {
      const x = side * (1.404 + ((i + 0.5) * (w / 2 - 1.404)) / n);
      if (!main || side < 0 || i > 0) pane(g, x, 1.516, z, 0, r, !p.hut && w > 6.39, true, shutter, 0.87);
      pane(g, x, 1.569, -z, pi, r, false, false, shutter, 0.818);
      if (two) {
        pane(g, x, 3.86, z, 0, r, true, true, shutter, 0.863);
        pane(g, x, 3.867, -z, pi, r, true, false, shutter, 0.822);
      }
    }
    const nEnd = Math.max(2, Math.min(6, Math.floor(d / 2.29)));
    for (let j = 0; j < nEnd; j++) {
      const dz = ((j + 0.5) * d) / nEnd - z;
      pane(g, (side * w) / 2, 1.539, dz, (side * pi) / 2, r, false, !p.hut && j === nEnd - 1, shutter, 0.821);
      if (two) pane(g, (side * w) / 2, 3.87, dz, (side * pi) / 2, r, true, false, shutter, 0.847);
    }
    if (!p.hut && p.peak > 1.39)
      pane(g, side * (w / 2 + 0.09), h + 0.541, 0, (side * pi) / 2, r, false, false, shutter, 0.49);
  }
  if (inn) {
    const porch = group(g, 0, 0, z - 0.36);
    roof(porch, 2.082, 1.482, h + 0.804, 1.234, palette, r);
    balcony(g, a, z, UP, h + 0.804, cream);
  } else if (bake) {
    // Over the table with the goods, clear of whoever sells next to it.
    const wide = Math.min(1.989, w / 2 - 2.08);
    awning(a, -2.03 - wide / 2, 2.318, z + 0.071, wide, 0.714, p.look?.colour ?? '#ce3923');
    const dorm = group(g, 0, 0, z - 0.817);
    a.box(cream, 0, h + 0.59, z - 0.82, 1.55, 1.415, 1.361);
    roof(dorm, 1.557, 1.371, h + 1.28, 0.876, palette, r);
    pane(dorm, 0, h + 0.78, 0.73, 0, r, false, false, '', 0.706);
  }
  if (k === 'mill' && !p.look) state.turn = mill(g, p, a, r);
  else if (k === 'healer' || p.look?.shape === 'tower') bell(p, a, palette);
  if (jutted) {
    for (const i of [-1, 1]) a.plank(timber, i * 1.188, 1.17, z + 0.61, 0.188, 2.371, 0.196);
    a.box(wall, 0, 2.333, z + 0.353, 3.03, 0.175, 0.989);
  }
  door(g, 0, z, 0, r, inn ? '#b34527' : shutter);
  if (main) shopEmblem(a, Math.min(w * 0.34, 2.474), inn ? 2.127 : 1.73, z + 0.837, k);
  for (const j of p.hut ? [1] : [-1, 1]) {
    const x = j * (inn ? 1.177 : 1.011),
      y = 1.91,
      depth = inn ? 1 : 0.342;
    bracket(a, x, y, z + depth, depth, 0.817);
    state.lights.push(lantern(g, a, x, y, z + depth, 0.817));
  }
  if (!p.hut) {
    ivy(a, -w * 0.48, Math.min(h - 0.187, 3.86), z + 0.089, r, two ? 2.57 : 1.582);
    if (two) ivy(a, w * 0.402, h - 0.259, z + 0.093, r, 1.64);
  }
  if (p.fire) {
    const { x, z } = p.fire;
    const through = h + p.peak * (1 - Math.abs(z) / p.front);
    const top = through + 1.483;
    flue(g, x, z, top, k === 'workshop' ? 0.89 : 0.713);
    state.smoke = new Hearth(g, x, top + 0.2, z, 'smoke');
  }
  a.mesh(g);
  joinFacade(g, state.turn);
  g.traverse((o) => {
    if (o instanceof T.Mesh && o.material === windowLight) state.window.push(o);
  });
  return state;
}
