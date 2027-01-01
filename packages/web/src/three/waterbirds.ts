import type * as T from 'three';
import { between, group, tau, tint, type Vec, type Tint } from './art';
import { Sculpt, sin, cos } from './sculpt';
import { blade, cover, clad, noise, skin, bell, ease, type Hue } from './pelt';

const cream = '#e5d2b1',
  ink = '#17191b',
  russet = '#a85722';
const { abs } = Math;
function eye(a: Sculpt, sign: number, p: Vec, r: number, lid: Tint) {
  const [x, y, z] = p;
  const rot: Vec = [0, -sign * 0.244, 0];
  a.use('leather').oval(lid, x, y, z, 0.822 * r, 1.132 * r, 1.378 * r, 13, rot);
  a.use('eye').oval('#17110d', x + 0.273 * r * sign, y, z, 0.777 * r, r, 1.046 * r, 16, rot);
  a.oval('#c8d5d2', x + 0.97 * r * sign, y + 0.285 * r, z + 0.189 * r, 0.117 * r, 0.174 * r, 0.145 * r, 8);
}

export function railBird(bird: T.Group, head: T.Group) {
  const a = new Sculpt(),
    azure = '#1f717f',
    night = '#19394a',
    turquoise = '#4baca5';
  // Splay the inner toes around the post and fold the hallux behind it.
  for (const s of [-1, 1]) {
    const x = s * 0.028;
    a.use('leather').line(
      '#a33e1c',
      [
        [x, 0.119, -0.009, 0.014],
        [x, 0.057, -0.016, 0.008],
        [x, 0.009, 0.012, 0.009],
      ],
      7
    );
    for (let j = -1; j <= 1; j++) {
      a.line(
        '#b84921',
        [
          [x, 0.012, 0.003, 0.005],
          [x + 0.015 * j, 0.007, 0.029, 0.005],
          [x + 0.017 * j, 0.004, 0.056, 0.003],
          [x + 0.015 * j, 0, 0.06, 0.0014],
        ],
        6
      );
      a.line(
        '#422c21',
        [
          [x + 0.017 * j, 0.004, 0.055, 0.003],
          [x + 0.018 * j, 0.003, 0.061, 0.002],
          [x + 0.017 * j, 0, 0.065, 0.0003],
        ],
        6
      );
    }
    a.line(
      '#64382b',
      [
        [x, 0.011, 0.008, 0.005],
        [x, 0.004, -0.021, 0.005],
        [x, 0.001, -0.045, 0.002],
      ],
      6
    );
  }
  const feet = group(bird, 0, 0.101, 0);
  a.mesh(feet).position.y = -0.101;
  const body = skin([
    [0.246, 0.151, 0.002, 0.002],
    [0.224, 0.128, 0.044, 0.048],
    [0.191, 0.079, 0.076, 0.106, 0.182],
    [0.163, 0.023, 0.083, 0.097, 0.21],
    [0.156, -0.041, 0.074, 0.083],
    [0.139, -0.119, 0.058, 0.057],
    [0.116, -0.203, 0.007, 0.009],
  ]);
  const tone: Hue = (p, u, v) => {
    const belly = ease(0.376, -0.317, sin(u * tau));
    const breast = between(
      between(azure, turquoise, 0.654 * bell(p[0], 0.039)),
      between(russet, '#dd8e48', bell(v - 0.31, 0.19)),
      belly * ease(0.891, 0.614, v)
    );
    const bib = ease(0.176, 0.224, p[1] - 0.31 * abs(p[0])) * ease(0.068, 0.126, p[2]);
    return between(breast, '#f4e9d0', bib);
  };
  a.use('fur');
  cover(a, body, 36, 28, tone);
  clad(
    a,
    body,
    {
      kind: 'feather',
      u0: 0,
      u1: 1,
      v0: 0.158,
      v1: 0.84,
      rows: 15,
      cols: 34,
      len: 0.033,
      wid: 0.764,
      lift: 0.064,
      cup: 0.078,
      curve: -0.093,
    },
    tone,
    (c) => tint(c, 1.18)
  );
  for (let i = -3; i <= 3; i++) {
    blade(
      a,
      [i * 0.008, 0.171, -0.114],
      [0.046 * i, -0.524, -1],
      [0, 1, -0.184],
      0.193 - 0.009 * abs(i),
      0.015,
      'feather',
      azure,
      i % 2 ? night : azure,
      0.053,
      0.22,
      3,
      7
    );
  }
  a.mesh(bird);
  // A light throat patch and long dark eye stripe distinguish the head
  // even when the bird is less than twenty pixels high on the railing.
  head.position.set(0, 0.268, 0.085);
  // A low brow, a long nape and a steep chin give the head its wedge.
  const skull = skin(
    [
      [0.013, -0.131, 0.002, 0.002],
      [0.009, -0.101, 0.046, 0.036],
      [0.008, -0.062, 0.068, 0.059],
      [0.012, -0.023, 0.075, 0.066],
      [0.013, 0.024, 0.074, 0.061],
      [0.011, 0.063, 0.06, 0.044],
      [0.008, 0.09, 0.042, 0.032],
      [0.009, 0.113, 0.008, 0.006],
    ],
    (c, s, v) => 1 - 0.048 * bell(v - 0.679, 0.066) * bell(s - 0.18, 0.161)
  );
  const white = '#fff3d9';
  const crown: Hue = (p, u) => {
    const [, y, z] = p;
    // The eye stripe points back under a barred crown. The white ear patch
    // and throat are separate, divided by a blue moustachial stripe.
    const t = y - 0.082 * z + 0.0016 * sin(z * 290 + 22 * u);
    const bars = sin(z * 357 + 2.6 * sin(29 * u) + 0.4 * sin(tau * 56 * u));
    let c = between('#0e4051', '#30a7ac', 0.154 + 0.432 * ease(0.0, 0.976, bars));
    c = between(c, '#0b2630', 1 - ease(0.029, 0.045, t));
    const cheek = ease(0.058, 0.022, z) * ease(-0.077, -0.053, z) * ease(-0.034, -0.018, t) * ease(0.023, 0.007, t);
    c = between(c, between('#ae4918', '#e78232', ease(-0.069, 0.018, z)), cheek);
    c = between(c, white, ease(0.02, 0.003, t) * ease(-0.048, -0.036, t) * ease(-0.036, -0.072, z));
    c = between(c, azure, ease(-0.018, -0.033, t) * ease(-0.049, -0.025, z));
    c = between(c, white, ease(-0.019, -0.033, t + 0.198 * (0.046 - z)));
    c = between(
      c,
      '#d47123',
      ease(0.052, 0.081, z) * ease(0.055, 0.038, t) * ease(0.026, 0.034, t) * ease(0.016, 0.04, abs(p[0]))
    );
    return c;
  };
  a.use('fur');
  cover(a, skull, 54, 52, crown);
  clad(
    a,
    skull,
    {
      kind: 'feather',
      u0: -0.028,
      u1: 0.528,
      v0: 0.17,
      v1: 0.69,
      rows: 13,
      cols: 26,
      len: 0.021,
      wid: 0.707,
      lift: 0.034,
      flow: -1,
      curve: -0.068,
      cup: 0.15,
    },
    crown,
    (c) => tint(c, 1.12)
  );
  // A single tapered surface keeps the upper and lower mandibles together
  // through a turn. The cutting edges meet on either side of the bill.
  a.use('lacquer');
  const bill = skin(
    [
      [0.008, 0.058, 0.037, 0.023],
      [0.009, 0.092, 0.028, 0.021],
      [0.009, 0.113, 0.021, 0.017],
      [0.009, 0.179, 0.013, 0.012],
      [0.011, 0.242, 0.0062, 0.0058],
      [0.013, 0.296, 0.0005, 0.0005],
    ],
    (c, s) => 1 - 0.127 * abs(c * s)
  );
  cover(a, bill, 28, 30, ([, , z], u) => {
    const h = sin(tau * u);
    const edge = ease(0.29, 0.01, abs(h + 0.061));
    const base = between('#9c411f', ink, Math.min(0.914, ease(0.077, 0.221, z)));
    const top = between('#202327', '#43413c', ease(0.87, 1, h) * 0.7);
    return between(between(base, top, ease(-0.18, 0.02, h)), '#090e11', edge);
  });
  for (const s of [-1, 1]) {
    // Recess the dark eye in a warm, hairline lid. Only a small section
    // of the cornea projects beyond the line of the feathers.
    const rot: Vec = [0, -0.423 * s, 0];
    const x = s * 0.0598,
      y = 0.021,
      z = 0.055;
    a.use('leather').oval('#161b19', x, y, z, 0.0059, 0.0129, 0.0143, 21, rot);
    a.oval('#776040', x + 0.0018 * s, y, z + 0.0006, 0.0049, 0.0111, 0.0121, 19, rot);
    a.use('eye').oval('#110f0d', x + 0.0026 * s, y, z + 0.0011, 0.0052, 0.0106, 0.0115, 22, rot);
    a.oval('#cbd5d9', x + 0.0061 * s, y + 0.0043, z + 0.0064, 0.00093, 0.00127, 0.00103, 9, rot);
    a.use('leather').oval('#151617', s * 0.0165, 0.0198, 0.121, 0.0011, 0.0026, 0.0095, 11, [0.067, -0.147 * s, 0]);
  }

  a.mesh(head);
  return [-1, 1].map((sign) => {
    const wing = group(bird, sign * 0.065, 0.247, 0.014);
    a.use('fur').oval(azure, 0.048 * sign, 0.001, -0.026, 0.081, 0.014, 0.056, 21);
    for (let row = 0; row < 3; row++)
      for (let j = 0; j < 10; j++) {
        const f = j / 9,
          theta = 0.347 + 1.17 * f;
        const span = (0.191 - 0.028 * f) * (1 - 0.301 * row);
        const base = tint([night, azure, azure][row], 0.81 + 0.327 * noise(11 * row + j));
        blade(
          a,
          [sign * (0.111 - 0.109 * f), row * 0.008, -0.015],
          [sign * cos(theta), -0.016, -sin(theta)],
          [0, 1, 0],
          span,
          0.025 - 0.0037 * row,
          'feather',
          base,
          row === 0 ? between(night, azure, 0.223) : tint(turquoise, 0.673 + 0.335 * noise(j + row)),
          -0.046,
          0.208,
          3,
          7
        );
      }
    // Folding draws the flight feathers along the flank and twists the
    // surface normal outwards. A rigid hinge leaves the primaries pointing
    // down through the rail when the bird settles.
    const fan = a.mesh(wing),
      geometry = fan.geometry;
    const folded = geometry.getAttribute('position').clone();
    const normal = geometry.getAttribute('normal').clone();
    // On the recovery stroke the flight feathers trail the wrist. The
    // shoulder and the short coverts stay against the shoulder blade.
    const flex = folded.clone(),
      bent = normal.clone();
    for (let i = 0; i < folded.count; i++) {
      const span = sign * folded.getX(i),
        chord = -folded.getZ(i),
        thickness = folded.getY(i);
      const reach = 0.741 * span + 0.504 * chord;
      const sweep = ease(0.02, 0.22, reach);
      const out = Math.max(0, span - 0.062),
        bend = out * 4.2;
      flex.setXYZ(i, sign * (span - 0.29 * out * bend), thickness - 0.72 * out * bend, -chord - 0.34 * out * bend);
      folded.setXYZ(
        i,
        sign * (0.008 + thickness + 0.159 * chord - 0.052 * sweep + 0.02 * bell(reach - 0.104, 0.07)),
        -0.027 - 0.234 * span - 0.523 * chord,
        -reach + 0.025
      );
      const nx = normal.getX(i),
        ny = normal.getY(i),
        nz = normal.getZ(i);
      normal.setXYZ(i, sign * ny, nz, -sign * nx);
      bent.setXYZ(i, nx * cos(bend) + sign * ny * sin(bend), ny * cos(bend) - sign * nx * sin(bend), nz);
    }
    geometry.morphAttributes.position = [folded, flex];
    geometry.morphAttributes.normal = [normal, bent];
    fan.updateMorphTargets();
    const fold = (f: number, tuck = 0, bend = 0) => {
      fan.morphTargetInfluences![0] = f;
      fan.morphTargetInfluences![1] = (1 - f) * bend;
      wing.scale.x = 1 + (1 - f) * 0.347;
      if (sign === 1) feet.rotation.x = tuck * 1.919;
    };
    fold(1);
    return { wing, sign, fold };
  });
}

/** Mallard. A low keel, tapered stern and overlapping primaries keep the
 * profile legible against the reflected foliage. The young share the swim
 * cycle with a smaller bill, downy mantle and dark stripe through each eye. */
export function paddler(model: T.Group, head: T.Group, mother: boolean) {
  const a = new Sculpt();
  const belly = mother ? '#a48865' : '#dab570',
    mallard = mother ? '#836348' : '#725739',
    coverts = mother ? '#5a432e' : '#4d392b',
    dark = mother ? '#302720' : '#362619',
    cap = mother ? '#715038' : '#805b2b';
  const body = skin([
    [0.114, 0.279, 0.005, 0.008],
    [0.093, 0.246, 0.082, 0.102],
    [0.073, 0.179, 0.142, 0.135],
    [0.058, 0.092, 0.169, 0.147],
    [0.037, -0.031, 0.181, 0.147],
    [0.038, -0.137, 0.16, 0.131],
    [0.058, -0.245, 0.102, 0.086],
    [0.096, -0.328, 0.042, 0.041],
    [0.105, -0.357, 0.005, 0.005],
  ]);
  const plumage: Hue = (p, u, v) => {
    const [x, h, z] = p;
    const fleck = 0.27 * sin(9 * tau * u + 23 * v) + 0.59 * cos(113 * z + 2.44 * cos(109 * h + 15 * x));
    const back = between(mallard, coverts, 0.51 + 0.413 * fleck);
    return between(back, belly, ease(0.774, -0.317, sin(tau * u)) * (1 - 0.217 * fleck));
  };
  a.use('fur');
  cover(a, body, 47, 36, plumage);
  clad(
    a,
    body,
    {
      kind: mother ? 'feather' : 'fur',
      u0: -0.104,
      u1: 0.609,
      v0: 0.076,
      v1: 0.87,
      rows: 17,
      cols: 39,
      scatter: 1.033,
      len: mother ? 0.054 : 0.038,
      wid: mother ? 0.652 : 0.535,
      lift: mother ? 0.154 : 0.237,
      curve: mother ? -0.128 : -0.211,
      cup: 0.113,
      k: 4,
    },
    plumage,
    (c) => between(c, mother ? '#d7b88c' : '#e9c875', mother ? 0.178 : 0.233)
  );
  // Wrap the wing around the back and flank. Its secondaries meet
  // the tail at a shallower angle than the speckled shoulder feathers.
  // A pair of pale bars borders the blue speculum of the adult.
  for (const side of [-1, 1]) {
    // A continuous mantle sits under the vanes. Short feathers
    // near its margin settle into the back instead of hanging in air.
    function wing(u: number, v: number, lift: number): Vec {
      const p = body(side > 0 ? 0.5 - u : u, v);
      const span = ease(0.008, 0.08, u) * ease(0.24, 0.17, u);
      const band = ease(0.162, 0.368, v) * ease(0.907, 0.548, v);
      const out = lift - 0.005 + span * band * (mother ? 0.036 : 0.022);
      p[0] += side * cos(tau * u) * out;
      p[1] += sin(tau * u) * out;
      return p;
    }
    a.grid(
      21,
      36,
      (q, t) => {
        const p = wing(0.01 + 0.229 * q, 0.129 + 0.753 * t, 0);
        return [...p, between(coverts, mallard, 0.68), 0.921 + 0.077 * noise(q * 127 + t * 103)];
      },
      false
    );
    const rows = mother ? 5 : 2;
    for (let row = 0; row < rows; row++) {
      const flight = row === 0 && mother;
      const n = flight ? 10 : mother ? 11 : 8;
      for (let j = 0; j < n; j++) {
        const ratio = (j + 0.5) / n,
          seed = 39.261 * row + 21 * j;
        const spike = flight ? 0.026 : 0.031;
        const tip = (mother ? 0.808 : 0.635) - row * (mother ? 0.098 : 0.098) + 0.041 * ratio + spike * noise(seed);
        const start = tip - (flight ? 0.369 : 0.176 + 0.058 * noise(seed + 6));
        const mantle = tint(mallard, 0.604 + 0.493 * noise(j * 43 + row));
        const bar = flight && j >= 1 && j <= 5;
        a.grid(
          6,
          flight ? 15 : 9,
          (q, t) => {
            const spread = 0.033 + 0.967 * Math.sqrt(Math.max(0, 1 - t ** 3.2));
            const blade = (q - 0.5) * spread;
            const v = start + (tip - start) * t;
            const spreadY = 0.113 + 0.047 * Math.sin(row * 0.719);
            const rake = (flight ? 0.021 : 0.028) * (t - 0.51);
            const u =
              0.052 - 0.002 * row + spreadY * (ratio + (blade * 1.722) / n) + rake + 0.013 * (noise(seed + 4) - 0.5);
            const baseLift = 0.0094 + 0.00175 * row;
            const reach =
              -0.012 +
              (0.012 + baseLift) * ease(0.02, 0.46, t) -
              0.048 * blade * blade * 0.1 -
              0.003 * t ** 5 +
              0.0028 * Math.sin(t * 3.142) -
              0.005 * ease(0.85, 1, ratio);
            const p = wing(u, v, reach);
            const shaft = (1 - Math.abs(q * 2 - 1)) ** 3;
            const edge = ease(0.569, 1, abs(q - 0.5) * 2 + t * 0.213);
            const pale = between(mantle, cream, 0.49);
            const base = between(mantle, coverts, 0.788 - 0.378 * shaft);
            let tone: Tint = between(base, pale, Math.max(edge, ease(0.852, 0.988, t)) * 0.736);
            if (bar) {
              if (t > 0.866 || t < 0.637) tone = dark;
              else tone = between('#142852', '#2f599a', 0.237 + 0.491 * ratio + 0.27 * shaft);
              if (t > 0.964 || (t < 0.637 && t > 0.502)) tone = cream;
            } else {
              const mark = bell(t - 0.784 + 0.255 * abs(2 * q - 1), 0.09) * ease(0.01, 0.39, t);
              tone = between(tone, dark, 0.67 * mark);
              tone = between(tone, belly, 0.74 * ease(0.69, 0.964, t));
              if (!mother) tone = between(tone, belly, 0.23 + 0.216 * edge);
            }
            return [...p, tone, 0.827 + 0.169 * shaft + 0.093 * cos(t * 54 + q * 8) + 0.128 * noise(seed)];
          },
          false
        );
      }
    }
  }
  for (let i = -5; i <= 5; i++)
    blade(
      a,
      [i * 0.014, 0.109, -0.224],
      [i * 0.067, 0.14, -1],
      [0, 1, 0.14],
      0.189 - 0.014 * abs(i),
      0.026,
      'feather',
      coverts,
      between(dark, belly, 0.291),
      0.041,
      0.291,
      3,
      6
    );
  const neck = skin([
    [0.312, 0.18, 0.041, 0.043, 1.16],
    [0.272, 0.183, 0.079, 0.083, 1.274],
    [0.211, 0.184, 0.091, 0.091, 1.13],
    [0.161, 0.156, 0.116, 0.119, 0.827],
    [0.12, 0.121, 0.128, 0.129, 0.719],
  ]);
  const mantle: Hue = ([x, y, z], u) => {
    const fleck = cos(72 * y + sin(268 * z + 33 * x));
    const throat = between(coverts, belly, ease(0.64, -0.531, sin(tau * u)) * 0.823);
    return tint(between(throat, belly, 0.28 * ease(0.159, 0.274, y)), 1 + 0.112 * fleck);
  };
  cover(a, neck, 41, 26, mantle);
  clad(
    a,
    neck,
    {
      kind: 'fur',
      u0: 0,
      u1: 1,
      v0: 0.206,
      v1: 0.81,
      cols: 34,
      rows: 8,
      len: 0.038,
      wid: 0.71,
      lift: 0.12,
      curve: -0.11,
      scatter: 1.04,
      cup: 0.173,
    },
    mantle,
    (c) => tint(c, 1.14)
  );
  a.mesh(model);
  head.position.set(0, 0.292, 0.191);
  const skull = skin([
    [0.018, -0.128, 0.006, 0.005],
    [0.014, -0.097, 0.064, 0.063],
    [0.012, -0.063, 0.083, 0.081],
    [0.016, 0.003, 0.095, 0.093],
    [0.015, 0.055, 0.082, 0.076],
    [-0.012, 0.096, 0.058, 0.044],
    [-0.022, 0.131, 0.01, 0.008],
  ]);
  const colors: Hue = ([x, y, z]) => {
    const marbling = sin(z * 427 + 5.1 * sin(y * 178) + x * 17) + 0.57 * cos(x * 163 - z * 277);
    y += 0.0034 * marbling;
    const brow = y - z * 0.024 + 0.022 * bell(z - 0.041, 0.084);
    let c = between(belly, cap, ease(0.012, 0.098, brow));
    c = between(c, dark, ease(0.061, 0.083, brow) * 0.822);
    c = between(
      c,
      cream,
      0.49 * bell(y - 0.039 - z * 0.123, 0.013) * ease(0.089, 0.054, z) * ease(-0.123, -0.062, z)
    );
    c = between(
      c,
      dark,
      0.957 * bell(y - 0.013 - z * 0.147, 0.0115) * ease(0.093, 0.039, z) * ease(-0.117, -0.086, z)
    );
    return tint(between(c, cream, 0.537 * ease(-0.031, -0.077, y)), 0.987 + 0.081 * marbling);
  };
  cover(a, skull, 62, 54, colors);
  clad(
    a,
    skull,
    {
      kind: 'fur',
      v0: 0.131,
      v1: 0.634,
      rows: 17,
      cols: 27,
      scatter: 1.016,
      u0: -0.08,
      u1: 0.58,
      len: 0.0121,
      wid: 0.47,
      lift: 0.067,
      cup: 0.062,
      flow: -1,
    },
    colors,
    (c) => tint(c, 1.077)
  );
  const bill = mother ? '#bc6528' : '#594335';
  a.use('lacquer');
  for (const top of [false, true]) {
    const beak = skin(
      top
        ? [
            [-0.007, 0.061, 0.032, 0.013],
            [-0.017, 0.091, 0.045, 0.019],
            [-0.024, 0.147, 0.043, 0.014],
            [-0.026, 0.195, 0.041, 0.009],
            [-0.029, 0.216, 0.032, 0.008],
            [-0.033, 0.224, 0.013, 0.006],
            [-0.036, 0.225, 0.001, 0.002],
          ]
        : [
            [-0.03, 0.077, 0.024, 0.006],
            [-0.035, 0.118, 0.037, 0.007],
            [-0.04, 0.166, 0.039, 0.006],
            [-0.041, 0.201, 0.03, 0.005],
            [-0.041, 0.219, 0.007, 0.003],
          ]
    );
    cover(a, beak, 19, 23, (p, u, v) =>
      between(
        bill,
        dark,
        (top ? 0.134 + 0.142 * cos(12 * u) + 0.39 * bell(u - 0.25, 0.123) : 0.578) + 0.46 * ease(0.71, 0.96, v)
      )
    );
  }
  for (const s of [-1, 1]) {
    a.use('ink').oval(dark, 0.02 * s, -0.012, 0.135, 0.0041, 0.0023, 0.009, 9);
    eye(a, s, [s * 0.087, 0.022, 0.032], mother ? 0.011 : 0.0135, dark);
  }
  a.mesh(head);
}
