import type * as T from 'three';
import { between, col, group, tau, tint } from './art';
import { Sculpt, blend, cos, ramp, sin, sq, type Knot } from './sculpt';
import { fractal } from './strata';
import type { Outfit } from './figure';
import { eyeLine } from './anatomy';

// Transverse sections of the skull measured from the eyes. Width and
// depth are independent, especially at the jaw and the occipital bone.
const sections = [
  // height, temple, back, front, nasal bridge
  [-136, 1, 68, 70, 0],
  [-133, 22, 45, 92, 0],
  [-128, 33, 18, 101, 0],
  [-118, 46, -4, 106, 0],
  [-108, 58, -17, 104, 0],
  [-101, 66, -24, 103, 0],
  [-93, 71, -32, 106, 0],
  [-82, 77, -43, 108, 0],
  [-72, 81, -62, 108, 0],
  [-62, 84, -82, 106, 1],
  [-55, 85, -90, 104, 8],
  [-51, 86, -95, 102, 21],
  [-46, 87, -101, 102, 32],
  [-41, 88, -105, 102, 34],
  [-33, 90, -111, 102, 29],
  [-24, 92, -117, 103, 23],
  [-13, 94, -121, 102, 18],
  [0, 95, -124, 101, 13],
  [11, 96, -126, 103, 9],
  [24, 96, -126, 108, 5],
  [37, 96, -124, 107, 2],
  [54, 95, -121, 105, 0],
  [75, 90, -114, 99, 0],
  [97, 80, -99, 85, 0],
  [114, 65, -79, 68, 0],
  [127, 42, -54, 46, 0],
  [134, 21, -32, 21, 0],
  [136, 0, -8, -8, 0],
];
function sample(y: number) {
  let i = 0;
  while (i < sections.length - 2 && y > sections[i + 1][0]) i++;
  const p = sections[i],
    q = sections[i + 1],
    l = sections[i - 1] ?? p,
    r = sections[i + 2] ?? q;
  const h = q[0] - p[0],
    t = Math.min(1, Math.max(0, (y - p[0]) / h));
  const f = (j: number) =>
    blend(p[j], q[j], t * t * (3 - 2 * t)) +
    h * t * (1 - t) * (((1 - t) * (q[j] - l[j])) / (q[0] - l[0]) - (t * (r[j] - p[j])) / (r[0] - p[0]));
  return { width: f(1), back: f(2), front: f(3), nose: f(4) };
}
const bell = (d: number, w: number) => Math.exp(-sq(d / w));

/** Construct the face as a continuous surface. The lips, eyelids, brows
 * and facial hair use that same surface for their individual roots. The
 * very small distances here are in millimetres, converted at the mesh. */
export function features(o: Outfit) {
  const { bone, weathered, beard } = o;
  const strong = beard || o.job === 'mine' || o.job === 'logs' || o.job === 'river';
  const lean = o.job === 'river' || o.job === 'hunt',
    full = o.cut === 'bun',
    high = o.curl || o.job === 'orchard';
  const chin = (strong ? (lean ? 0.049 : 0.111) : full ? -0.058 : high ? -0.169 : -0.118) + 0.078 * bone;
  const eyes = 35.4 + 2.168 * bone + (high ? 1.527 : full ? -0.853 : 0);
  const breadth = 1 + 0.112 * bone + (high ? 0.173 : full ? -0.027 : 0);
  const nostril = (lean ? 11.542 : full ? 12.039 : 12.196) * breadth;
  const width = (row: ReturnType<typeof sample>, y: number) =>
    row.width *
    (1 +
      chin * ramp(-42, -111, y) +
      0.02 * bone +
      (full ? 0.062 : lean ? -0.096 : -0.017) * bell(y + 28, 46) -
      (strong ? 0.042 : 0.031) * bell(y + 101, 32) +
      (strong ? 0.018 : 0.047) * bell(y + 126, 17));
  function depth(x: number, y: number, c: number, row: ReturnType<typeof sample>) {
    const d = Math.abs(x),
      xEye = d - eyes;
    // The cheeks fall continuously between the cheekbone and jaw.
    // Keep the abrupt changes in profile confined to the nose and mouth.
    const cheekPlane = 102.7 - 1.9 * bell(y + 46, 29) + 1.37 * bell(y + 23, 24) + 1.65 * bell(y + 81, 36);
    const inset = ramp(9, 57, d) * ramp(6, -24, y) * ramp(-125, -83, y);
    const plane = blend(row.back, blend(row.front, cheekPlane, inset), (1 + c) * 0.5);
    if (c < 0) return plane;
    const flat = (13 + 5 * ramp(-44, -112, y)) * (1 - sq(c));
    const cheek =
      bell(d - (full ? 48 : 55), full ? 31 : 24) *
      bell(y + (high ? 21 : full ? 31 : 25), full ? 27 : 19) *
      (high ? 11.07 : full ? 9.763 : 7.24 + bone);
    const hollows = bell(d - 64, 18) * bell(y + 61, 27) * (1.31 + weathered * 5.43 + (lean ? 3.72 : 0));
    const socket = bell(xEye, 24) * bell(y - 1, 15) * (10.7 + bone + 1.913 * weathered);
    const browBone = bell(d - 19, 11) * bell(y - 15, 16) * (2.31 + weathered * 2.83);
    const orbit = bell(xEye, 27) * bell(y - 17 - 0.067 * xEye, 7.2) * (strong ? 5.13 : 3.314);

    const bridge =
      row.nose *
      bell(x - 0.89 * sin((y + 24) * 0.084), (10.94 + 4.4 * ramp(15, -41, y)) * breadth) *
      (1 + 0.104 * bone + (high ? -0.354 : lean ? 0.015 : full ? -0.217 : strong ? -0.069 : -0.131));
    const bulb = bell(x, 13.654 * breadth) * bell(y + 45, 8.4) * (lean ? 1.676 : high ? 2.732 : full ? 5.032 : 2.317);
    const jaw = bell(y + 109, 24) * bell(d, 49) * (strong ? 5.78 : full ? -0.37 : -1.84);
    const muzzle = bell(y + 76, 21) * bell(d, 32) * (high ? 6.19 : lean ? -3.43 : full ? 0.52 : 1.05);
    const foldUnder = bell(xEye, 19) * bell(y + 12 - 0.0053 * xEye * xEye, 2.87) * weathered;
    const ala = bell(d - 1.194 * nostril, 5.89 * breadth) * bell(y + 47, 6.419) * (15.896 + bone * 2.271);
    const bridgeEnd = bell(d, 4.622 * breadth) * bell(y + 52.789, 5.143) * 3.218;
    const nostrilPit = bell(d - nostril, 4.395) * bell(y + 50.914 - 0.244 * (d - nostril), 2.112) * 3.839;
    const crease = bell(d - 1.663 * nostril, 2.398) * bell(y + 48.19, 4.796) * 2.218;
    const philtrum = bell(d - 6, 3.3) * bell(y + 65, 6.8) * 1.6;
    const fold = bell(d - 21 - 0.443 * (-y - 52), 4.1) * bell(y + 68, 17);
    // Each cheek falls into its own nasolabial fold. The outer foot
    // of a smile rises as the lip pulls, changing the plane either side.
    const muscle = bell(d - 39 - 0.236 * (-y - 58), 14) * bell(y + 59, 21) * (full ? 3.794 : lean ? 1.314 : 2.032);
    const cleft = bell(x, 4.47) * bell(y + 110, 7.2) * (strong ? 1.82 : 0.633);
    const noseTilt =
      bell(y + 44, 10.46) * bell(x, 10.141) * (full ? 1.173 : high ? 1.653 : lean ? -1.68 : 2.373) +
      bell(y + 18, 15.54) * bell(x, 11.3) * (lean ? 3.603 : strong ? 3.052 : full ? 0.928 : -1.987);
    const temple = bell(y + 3, 24) * bell(d - 74, 15) * (lean ? 2.83 : 1.157);
    return (
      plane +
      ramp(0, 0.7, c) *
        (flat +
          cheek +
          browBone -
          hollows -
          socket +
          orbit +
          bridge +
          bulb +
          jaw +
          muzzle +
          ala +
          bridgeEnd -
          nostrilPit -
          crease +
          philtrum -
          (1.21 + 3.135 * weathered) * fold +
          muscle -
          cleft +
          noseTilt -
          temple -
          1.88 * foldUnder)
    );
  }
  const front = (x: number, y: number) => {
    const row = sample(y);
    return depth(x, y, Math.sqrt(Math.max(0, 1 - sq(x / width(row, y)))), row);
  };
  const meridian = (angle: number, y: number) => {
    const row = sample(y),
      x = width(row, y) * sin(angle);
    return { x, z: depth(x, y, cos(angle), row) };
  };
  return { width, depth, front, eyes, meridian, nostril };
}
type Profile = ReturnType<typeof features>;
type Skin = Profile['front'];
function cranium(a: Sculpt, look: Outfit, face: Profile) {
  const { skin, job, bone, weathered } = look;
  const pigment = col(skin),
    flush = between(skin, '#a83e30', 0.58);
  const fine = a.fine;
  // Allocate more rings around the mouth, sockets and nose.
  const rings = fine ? 3 : 1;
  const rows = sections.slice(0, -1).flatMap(([y], i) => {
    const steps = fine && y >= -55 && y <= -41 ? 6 : rings;
    return Array.from({ length: steps }, (_, k) => blend(y, sections[i + 1][0], k / steps));
  });
  rows.push(136);
  const sampling = rows.map(sample);
  a.use('skin').grid(fine ? 128 : 42, rows.length - 1, (u, _v, _i, j) => {
    const t = (u - 0.5) * tau;
    const theta = t - 0.589 * sin(t);
    const f = cos(theta),
      row = sampling[j],
      y = rows[j];
    const x = face.width(row, y) * sin(theta),
      d = Math.abs(x);
    const z = face.depth(x, y, f, row);
    const cheek = bell(d - 54, 25) * bell(y + 30, 18);
    const nose = bell(d, 20) * bell(y + 45, 13);
    const socket = bell(d - face.eyes, 24) * bell(y - 1, 14);
    const sun = (0.571 * cheek + 0.638 * nose + 0.289 * bell(y + 61, 24) * bell(x, 37)) * ramp(0, 0.75, f);
    const sideLight = ramp(0.1, 0.71, f);
    const orbit = bell(y + 10, 8) * bell(d - face.eyes, 19);
    const lipShadow = bell(y + 94, 5) * bell(x, 19);
    const temple = bell(y - 24, 24) * bell(d - 85, 18);
    const wrinkle = bell(d - face.eyes, 19) * bell(y + 11 - 0.0053 * (d - face.eyes) ** 2, 3) * weathered;
    const corner = bell(y + 80, 6) * bell(d - 32, 7);
    const tone =
      1 - 0.102 * temple - sideLight * (0.183 * orbit + 0.257 * lipShadow + 0.217 * wrinkle + 0.387 * corner);
    const wind = 0.34 * (fractal(0.049 * x + bone * 154, 0.057 * y) - 0.5);
    const beard = look.beard || job === 'river' || job === 'hunt' || job === 'craft';
    const jaw = beard ? (look.beard ? 0.623 : 0.319) * ramp(-44, -96, y) * ramp(27, 52, d + Math.max(0, -y - 72)) : 0;
    const c = sun > 0.004 ? pigment.clone().lerp(flush, sun) : pigment;
    const eyeBag = bell(y + 12 - 0.004 * (d - face.eyes) ** 2, 4.428) * bell(d - face.eyes, 16.071);
    const lowerCheek = bell(y + 54, 23.17) * bell(d - 37, 16.372);
    if (sun > 0.004) c.lerp(between(skin, '#ac4832', 0.53), 0.39 * lowerCheek + 0.186 * eyeBag);
    const furrows =
      bell(y - 35 - 0.00034 * x * x + 1.02 * sin(0.111 * x), 1.92) * 0.111 +
      bell(y - 47 + 0.00091 * x * x + 0.91 * sin(0.11 * x), 1.523) * 0.124 +
      bell(d - 9.31, 2.09) * bell(y - 26, 11) * 0.17;
    const foldShade = bell(d - 21 - 0.443 * (-y - 52), 3.135) * bell(y + 68, 16.64);
    const shade =
      1 -
      (0.39 * weathered + 0.104) * foldShade * sideLight -
      weathered * sideLight * furrows -
      0.517 * socket * ramp(0.44, 0.76, f) -
      0.221 * bell(y + 54, 5) * bell(d, 21) * ramp(0, 0.72, f) -
      jaw;
    return [x * 0.001, y * 0.001, z * 0.001, c, (shade * tone + wind) * (0.748 + 0.252 * ramp(-139, -93, y))];
  });
  for (const sign of [-1, 1]) {
    const red = between(skin, '#a13c2d', 0.413);
    // The columella continues below the wings. A small depression
    // each side meets a rolled rim on the underside of the nostril.
    const nx = face.nostril * sign;
    const naris = (t: number, scale: number): [number, number] => {
      const x = 4.565 * sin(t) * scale;
      return [nx + sign * x, -50.914 + 0.244 * x + 2.071 * cos(t) * scale * (1 + 0.11 * sin(t))];
    };
    const pit = tint(between(skin, '#883a2d', 0.211), 0.125);
    a.use('skin').grid(fine ? 22 : 10, fine ? 6 : 3, (u, v) => {
      const [x, y] = naris(u * tau, v * 1.496);
      const edge = ramp(0.438, 0.741, v);
      const z = face.front(x, y) + 0.517 + 1.11 * bell(v - 0.703, 0.215) - 0.74 * ramp(0.743, 1, v);
      return [x * 0.001, y * 0.001, z * 0.001, between(pit, red, edge), 0.775 + 0.185 * sin(u * tau) + 0.242 * edge];
    });
    if (fine) {
      const crease: Knot[] = [];
      for (let j = 0; j < 11; j++) {
        const t = j * 0.1;
        const y = -40.9 - 14.73 * t;
        const x = sign * (face.nostril + 6.78 + 2.778 * sin(4 * t - 0.301));
        crease.push([
          x * 0.001,
          y * 0.001,
          face.front(x, y) * 0.001 + 0.000122,
          0.000079 + sin(t * Math.PI) * 0.000448,
        ]);
      }
      a.use('skin').line(tint(red, 0.712), crease, 6, 1);
    }
    ear(a, look, sign);
    if (!fine) continue;
    if (job === 'field' || job === 'river' || weathered > 0.61) {
      for (let k = 0; k < 17; k++) {
        const x = sign * (20 + 24 * (1 + sin(7 * k + sign * 0.452))),
          y = -24 + 8 * sin(k * 4.42 + sign) - 4 * sin(k * 2.33);
        const r = 0.00066 + 0.0005 * cos(k * 4.775);
        a.use('skin').oval(
          tint(skin, 0.535 + 0.18 * sin(k * 3)),
          x * 0.001,
          y * 0.001,
          face.front(x, y) * 0.001 + 0.00016,
          r,
          r * 0.81,
          0.00039,
          6
        );
      }
    }
  }
}
// A continuous pinna. Local h runs up the side of the head, f towards
// the face and n out from the skull. Roll the rear surface back into the
// head, then carve out the concha under the raised rim and its inner fork.
function ear(a: Sculpt, o: Outfit, side: number) {
  const { bone, skin, weathered } = o;
  const x = 98.7 + 2.19 * bone;
  const point = (f: number, h: number, n: number): [number, number, number] => [
    0.001 * side * (x - 0.568 * f + 0.823 * n),
    0.001 * (h - 17.9),
    0.001 * (1.74 + 0.823 * f + 0.568 * n),
  ];
  const red = between(skin, '#ac4837', 0.383),
    depth = between(skin, '#812615', 0.713);
  const height = 31.21 + weathered * 2.19;
  a.use('skin').grid(a.fine ? 58 : 16, a.fine ? 37 : 10, (u, v) => {
    const theta = -side * tau * u,
      phi = 0.5 * tau * v;
    const r = sin(phi),
      front = cos(phi),
      top = cos(theta),
      across = sin(theta);
    const h = height * top * r;
    const f = (16.65 + bone * 0.85 + 4.53 * top * r) * across * r - 0.238 * h;
    const bowl = bell(f - 0.4, 9.6) * bell(h + 2.27, 14.94);
    const pit = bell(f - 4.7, 5.71) * bell(h + 3.07, 5.65);
    const ridge = bell(r - 0.834, 0.137) * ramp(-29, -8, h);
    const lobe = bell(h + 23, 9.17) * bell(f - 5.1, 8.71);
    const split = f - (-8.1 + 0.0095 * sq(h + 4.61));
    const fork =
      (bell(split, 3.29) + bell(f + 0.36 - 0.363 * (h - 9), 3.1) * ramp(24, 7, h) * ramp(4, 12, h)) *
      ramp(-21, -6, h) *
      ramp(23, 10, h);
    const tragus = bell(f - 9.37, 3.74) * bell(h + 3.75, 5.9);
    const shelf = bell(h - 4.27 - 0.13 * f, 2.125) * bell(f - 7.7, 7.11);
    const lift = ramp(-0.29, 0.254, front);
    const n =
      8.221 * front +
      (3.399 * ridge + 1.44 * lobe + 4.833 * fork - 3.73 * bowl - 2.19 * pit + 2.452 * tragus + 2.341 * shelf) * lift;
    const color = between(red, depth, lift * (0.54 * bowl + 0.287 * pit));
    return [
      ...point(f, h, n),
      color,
      0.68 +
        0.122 * lift +
        0.337 * ridge +
        0.264 * fork +
        0.107 * tragus +
        0.091 * shelf -
        lift * (0.303 * bowl + 0.432 * pit),
    ];
  });
  if (a.fine && (o.job === 'orchard' || o.job === 'herbalist' || o.job === 'river')) {
    // The hoop passes through the lobe.
    a.use('brass').grid(24, 8, (u, v) => {
      const t = tau * u,
        phi = tau * v,
        r = 8.5 + 1.223 * cos(phi);
      return [
        ...point(7 + 1.331 * sin(phi), -height - 3.52 + r * sin(t), 3.84 + r * cos(t)),
        '#c2945d',
        0.871 + 0.192 * cos(phi),
      ];
    });
  }
}

function mouth(a: Sculpt, look: Outfit, front: Skin) {
  const { skin, beard, bone, weathered, job } = look;
  const width =
    (beard ? 31.25 : job === 'field' ? 30.976 : job === 'bakery' ? 33.45 : job === 'orchard' ? 34.91 : 30.634) +
    bone * 1.974;
  const fullness =
    job === 'orchard' ? 1.32 : beard ? 0.72 : look.cut === 'bun' ? 1.017 : job === 'river' ? 0.798 : 1.078;
  const colour = between(skin, '#8f2924', job === 'orchard' ? 0.409 : 0.623);
  const smile =
    (look.cut === 'bun'
      ? 6.193
      : job === 'field'
        ? 5.914
        : job === 'orchard'
          ? 4.141
          : job === 'river'
            ? 0.946
            : 2.57) -
    1.786 * weathered;
  const seam = (t: number) =>
    (job === 'river' ? -80.86 : job === 'bakery' ? -78.97 : -79.624) +
    0.601 * bell(t, 0.258) -
    0.38 * bell(Math.abs(t) - 0.37, 0.307) +
    smile * ramp(0.125, 1, Math.abs(t)) +
    (1.136 + (job === 'field' ? -2.509 : bone * 0.782)) * t -
    0.107 * sin(4 * t + bone);
  function border(t: number) {
    return 3.51 * Math.max(0, 1 - t * t) ** 0.718;
  }
  for (const upper of [true, false]) {
    const shade = tint(colour, upper ? 0.746 : 1.042);
    a.use('lip').grid(
      a.fine ? 66 : 19,
      a.fine ? 10 : 4,
      (u, v) => {
        const t = u * 2 - 1,
          d = Math.abs(t);
        const lip = upper
          ? 5.961 + 1.883 * bell(d - 0.264, 0.209) - 0.373 * bell(d, 0.076)
          : 7.815 + 0.518 * bell(d - 0.327, 0.31);
        const f = lip * fullness * (1 - t * t) ** (upper ? 1.026 : 1.103);
        const x = t * width,
          k = upper ? v : 1 - v;
        const y = seam(t) + (upper ? 1 : -1) * k * f;
        const lines = sin(141 * u + sin(21 * u + k * 1.85)) * 0.41 + sin(84 * u - k * 1.12) * 0.34;
        const crest = sin(k * Math.PI) ** 1.13;
        const z =
          front(x, y) + border(t) * (1 - k) + (1 - d ** 3) * (crest * ((upper ? 2.319 : 3.414) + 0.156 * lines));
        const pigment = between(shade, skin, 0.903 * ramp(0.53, 1, k) + 0.051 * d);
        return [
          x * 0.001,
          y * 0.001,
          (z + 0.223) * 0.001,
          pigment,
          0.753 + 0.249 * crest + 0.097 * lines + 0.142 * k - 0.286 * bell(k, 0.148) - 0.198 * d ** 5,
        ];
      },
      false
    );
  }
  const line: Knot[] = [];
  for (let k = 0; k <= 32; k++) {
    const t = k / 16 - 1,
      x = t * width,
      y = seam(t);
    line.push([
      x * 0.001,
      y * 0.001,
      (front(x, y) + 0.417 + border(t)) * 0.001,
      0.000243 + 0.000113 * cos(t * 6) + 0.000258 * (1 - t * t),
      0.000286,
    ]);
  }
  a.use('lip').line(tint(colour, 0.328), line, 6, 1);
  for (const s of [-1, 1]) {
    const edge: Knot[] = [];
    for (let j = 0; j <= 6; j++) {
      const t = j / 6,
        x = s * (width - 0.584 + t * 3.274),
        y = seam(s) - t * (3.122 - smile * 0.313);
      edge.push([x * 0.001, y * 0.001, (front(x, y) + 0.195) * 0.001, 0.00005 + 0.000492 * (1 - t)]);
    }
    a.use('skin').line(tint(colour, 0.588), edge, 6, 1);
  }
}
// All open eye surfaces occupy exactly one almond-shaped aperture. An
// iris is cut off by the upper lid when looking forward, as in life.
function gaze(model: T.Group, a: Sculpt, o: Outfit, { front, eyes: spacing }: Profile) {
  const { skin, hair, eye, beard, weathered, job, bone } = o;
  const eyes = group(model),
    open = new Sculpt(a.fine),
    closed = new Sculpt(a.fine);
  const tone = tint(between(hair, '#563022', 0.128), 0.907);
  const crease = tint(skin, 0.45),
    liner = tint(tone, 0.371);
  const iris =
    eye ??
    (
      { field: '#425f58', river: '#496470', orchard: '#5f4335', mill: '#674231', bakery: '#695132' } as Record<
        string,
        string
      >
    )[job] ??
    '#526d71';
  const radius = 15.697 + bone * 0.711 - (beard ? 0.463 : 0);
  for (const s of [-1, 1]) {
    const centre = s * spacing;
    const slope = 0.996 + 0.1 * bone + (job === 'bakery' ? 0.029 : job === 'river' ? -0.158 : 0.037);
    const aperture = (t: number) => {
      const f = Math.max(0, 1 - t * t),
        inner = bell(t * s + 0.77, 0.25);
      const line = (0.868 + (o.curl ? 1.5 : 0) - 1.472 * weathered) * s * t - 0.49 * (1 - f) + s * 0.332 * t * t;
      return [
        line - f ** 0.866 * (4.174 + 0.267 * bone - weathered * 0.29) * (1 + 0.346 * t * s) - inner * 0.41,
        line + f ** 0.837 * (5.772 - 1.736 * weathered) * slope * (1 - 0.286 * t * s) - inner * 1.493,
      ];
    };
    const lens = (x: number, y: number) =>
      front(x, y) + 0.58 + 6.48 * Math.max(0, 1 - sq((x - centre) / radius) - sq(y / 14.54));
    open.cornea(spacing).grid(
      a.fine ? 33 : 13,
      a.fine ? 10 : 5,
      (u, v) => {
        const t = (2 * u - 1) * 0.998,
          x = centre + t * radius;
        const [l, h] = aperture(t),
          y = blend(l, h, v);
        const light = (0.891 - 0.584 * v ** 3 - 0.167 * (1 - v) ** 4) * (0.849 + 0.151 * (1 - t * t));
        return [x * 0.001, y * 0.001, lens(x, y) * 0.001, iris, light];
      },
      false
    );
    if (a.fine) {
      // Reflected window and the smaller secondary light.
      open.use('eye');
      for (const [dx, dy, r] of [
        [-2.65, 2.24, 0.86],
        [2.36, -1.898, 0.323],
      ]) {
        const x = centre + dx;
        open.oval(
          '#fff6e3',
          x * 0.001,
          dy * 0.001,
          lens(x, dy) * 0.001 + 0.00013,
          r * 0.001,
          r * 0.00083,
          0.000331,
          9
        );
      }
    }
    const lash: Knot[] = [],
      lower: Knot[] = [],
      fold: Knot[] = [],
      shut: Knot[] = [],
      brow: Knot[] = [];
    for (let i = 0; i <= 10; i++) {
      const t = 0.2 * i - 1,
        q = t * s,
        w = 1 - t * t,
        x = centre + t * radius;
      const [l, h] = aperture(t);
      const point = (y: number, z: number, r: number, d = r): Knot => [
        0.001 * x,
        0.001 * y,
        0.001 * z,
        0.001 * r,
        0.001 * d,
      ];
      lash.push(point(h, lens(x, h) + 0.57, 0.157 + 0.582 * w + 0.148 * q));
      lower.push(point(l, lens(x, l) + 0.355, 0.136 + 0.373 * w));
      fold.push(point(h + 4.4 * w, front(x, h + 4.4 * w) + 0.9, 0.286 * w + 0.021));
      shut.push(point(l * 0.829, front(x, l * 0.829) + 0.92, 0.169 + 0.732 * w + 0.121 * q));
      const bx = centre + t * 25.17,
        by =
          (beard ? 14.674 : job === 'river' ? 16.021 : o.curl ? 18.98 : 16.784) +
          (o.cut === 'bun' ? 4.286 : 2.689) * w +
          (o.curl ? 1.681 : 0.747) * q -
          (beard ? 2.826 : 3.783) * q ** 4 +
          s * (job === 'river' ? 1.667 : 0.781) +
          0.407 * sin(6 * q + bone) +
          1.037 * sin(3 * q);
      const thickness =
        (beard ? 3.126 : job === 'bakery' ? 1.492 : job === 'field' ? 1.815 : 2.164) *
        (1 - 0.357 * q) *
        ramp(1, 0.37, q) *
        ramp(-1, -0.658, q);
      brow.push([
        bx * 0.001,
        by * 0.001,
        front(bx, by) * 0.001 + 0.000647,
        0.0003 + thickness * 0.001,
        0.00026 + thickness * 0.000397,
      ]);
    }
    // The eyelids turn back into the sockets at the outer folds.
    for (const top of [false, true]) {
      open.use('skin').grid(
        a.fine ? 34 : 12,
        a.fine ? 8 : 4,
        (u, v) => {
          const t = (2 * u - 1) * 0.998,
            x = centre + t * radius;
          const [l, h] = aperture(t),
            y = top ? h : l,
            k = top ? v : 1 - v;
          // Follow the cheek and brow right out to the seam. Fade the
          // rise and its derivative to zero before the two skins meet.
          const yy = y + (top ? 11.43 : -12.19) * k * (1 - t * t);
          const rise = lens(x, y) - front(x, y);
          const lip = (1 - t * t) * bell(k - (top ? 0.21 : 0.16), 0.164);
          const z = front(x, yy) + rise * sq(1 - k) + (top ? 1.883 : 1.338) * lip * k * (1 - k) * 4 - 0.133 * k;
          const socket = 1 - 0.519 * bell(x - centre, 24) * bell(yy - 1, 14);
          const orbit = 1 - 0.199 * bell(yy + 10, 8) * bell(x - centre, 19);
          const shadow = socket * orbit;
          const base = 0.69 + 0.11 * sin(k * 5.71) - (top ? 0.236 : 0.114) * bell(k - 0.492, 0.117);
          const colour = between(skin, top ? '#7b3b31' : '#984039', 0.581 - 0.463 * k);
          return [x * 0.001, yy * 0.001, z * 0.001, colour, blend(base, shadow, ramp(0.35, 0.88, k))];
        },
        false
      );
    }
    open.use('ink').line(liner, lash, 7, 2);
    open.use('lip').line(between(skin, '#813d35', 0.29), lower, 6, 2);
    if (a.fine) {
      const duct = centre - s * radius * 0.853;
      open.oval(
        between(skin, '#ae4948', 0.68),
        duct * 0.001,
        -0.00134,
        lens(duct, -1.34) * 0.001 + 0.00004,
        0.0017,
        0.00081,
        0.000624,
        9
      );
      for (const onTop of [true, false])
        for (let j = 0; j < (onTop ? 26 : 14); j++) {
          const t = s * (-0.694 + (1.59 * (j + (onTop ? 0.317 : 0.503))) / (onTop ? 26 : 14));
          const x = centre + t * radius;
          const [l, h] = aperture(t),
            y = onTop ? h : l;
          const z = lens(x, y) + 0.445,
            spread = sin(j * 1.779 + bone);
          const dy = (onTop ? 1 : -1) * (0.53 + 0.295 * spread + 0.214 * t * s);
          const length = (2.382 + 0.497 * cos(7.51 * j) + 1.658 * t * s) * (onTop ? 1 : 0.663);
          const size = (onTop ? 0.000214 : 0.000118) * (0.88 + 0.246 * spread);
          const dx = s * (0.43 + 0.44 * t * s + 0.203 * spread);
          open.use('hair').line(
            tint(tone, onTop ? 0.641 : 1.274),
            [
              [x * 0.001, y * 0.001, z * 0.001, size],
              [(x + dx * 0.726) * 0.001, (y + dy * 0.619) * 0.001, (z + length * 0.734) * 0.001, size * 0.71],
              [(x + dx * 1.472) * 0.001, (y + dy * 1.82) * 0.001, (z + length) * 0.001, size * 0.051],
            ],
            4,
            1
          );
        }
    }
    if (a.fine) open.use('skin').line(tint(crease, 1.093), fold, 5, 1);
    closed.use('ink').line(liner, shut, 6, 2);
    a.use('hair').line(between(tone, skin, a.fine ? 0.171 : 0.039), brow, 11, 2, [0, 0, 1], 3);
    if (a.fine) {
      // The inner hairs lift towards the forehead. At the temporal end
      // they lie along the brow and taper back towards the skin.
      for (let j = 0; j < 49; j++) {
        const t = ((s === 1 ? j : 48 - j) * 9.71) / 48 + 0.135;
        const q = Math.floor(t);
        const get = (i: 0 | 1 | 2 | 3) => blend(brow[q][i], brow[q + 1][i], t - q);
        const x = get(0),
          y = get(1),
          z = get(2);
        const phase = sin(j * 4.71 + bone) * 0.327 + cos(j * 2.191) * 0.477;
        const r = 0.00023 + get(3) * (0.693 + phase * 0.161);
        const len = s * (0.00196 + 0.00124 * ramp(3, 39, j) + 0.000691 * phase);
        const rise = (0.73 + 0.33 * cos(j * 5.28) + 0.33 * phase - 1.483 * ramp(23, 49, j)) * r;
        const depth = front((x + len) * 1000, (y + rise) * 1000) * 0.001;
        const tone2 = tint(tone, 0.93 + 0.433 * cos(39.1 * j + s));
        a.line(
          tone2,
          [
            [x, y - r * (0.439 + phase * 0.518), z - 0.00006, 0.000154],
            [x + 0.39 * len, y + rise * 0.473 + phase * r, z + 0.000815, 0.00027],
            [x + 0.77 * len, y + rise + 0.68 * phase * r, blend(z, depth, 0.736) + 0.00099, 0.00029],
            [x + len, y + rise + 0.312 * r, depth + 0.000331, 0.000027],
          ],
          4,
          1
        );
      }
      if (weathered > 0.418) {
        for (let k = 0; k < 2; k++) {
          const line: Knot[] = [];
          for (let j = 0; j < 6; j++) {
            const x = s * (spacing + 12 + j * 3),
              y = -4.91 - k * 2.723 - j * (0.413 + k * 0.412) + 0.71 * sin(0.671 * j);
            line.push([x * 0.001, y * 0.001, front(x, y) * 0.001 + 0.00021, 0.00052 * sin(j * 0.627)]);
          }
          a.use('skin').line(tint(skin, 0.696), line, 5, 1);
        }
      }
    }
  }
  open.mesh(eyes);
  const rest = closed.mesh(model);
  rest.visible = false;
  const frames = job === 'herbalist' ? spectacles(model, spacing, a.fine) : undefined;
  return Object.assign(eyes, { rest, glasses: frames });
}
export function eyelids(time: number) {
  // A quick close, a short rest and a slower release. The small timing
  // variation breaks the common rhythm among neighbours.
  const phase = (time + 0.177 * sin(0.84 * time)) % 4.081;
  return 1 - 0.937 * ramp(0, 0.054, phase) * ramp(0.18, 0.094, phase);
}
export function blink(eyes: ReturnType<typeof gaze>, lift: number) {
  const shut = lift < 0.16;
  eyes.visible = !shut;
  eyes.rest.visible = shut;
  eyes.scale.y = Math.max(0.001, lift);
}
export function visage(root: T.Group, look: Outfit, a: Sculpt) {
  const model = group(root, 0, eyeLine),
    face = features(look);
  cranium(a, look, face);
  mouth(a, look, face.front);
  const eyes = gaze(model, a, look, face);
  return { model, eyes };
}
function spectacles(parent: T.Group, x: number, fine: boolean) {
  const a = new Sculpt(fine),
    bronze = '#93633b',
    wire = '#513c29';
  a.use('brass');
  for (const sign of [-1, 1]) {
    a.grid(a.count(37), 6, (u, v) => {
      const x0 = (0.027 + 0.00165 * cos(tau * v)) * cos(tau * u);
      return [
        sign * (x * 0.001 + x0),
        -0.006 + (0.022 + 0.00165 * cos(tau * v)) * sin(tau * u),
        0.122 - x0 * 0.163 + 0.00165 * sin(tau * v),
        bronze,
      ];
    });
    a.line(
      wire,
      [
        [sign * (x * 0.001 + 0.026), -0.002, 0.118, 0.002],
        [sign * 0.086, -0.002, 0.102, 0.0021],
        [sign * 0.099, 0.009, 0.025, 0.0016],
        [sign * 0.099, 0.017, -0.002, 0.0016],
        [sign * 0.098, 0.003, -0.017, 0.002],
      ],
      7,
      3
    );
  }
  a.line(
    bronze,
    [
      [-0.012, -0.003, 0.126, 0.0019],
      [-0.009, 0.007, 0.127, 0.0019],
      [0, 0.011, 0.126, 0.00184],
      [0.009, 0.007, 0.127, 0.0019],
      [0.012, -0.003, 0.126, 0.0019],
    ],
    8,
    2
  );
  return a.mesh(parent);
}
