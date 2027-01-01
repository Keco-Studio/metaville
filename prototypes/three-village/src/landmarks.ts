// All distances are in the same units as the models. South is +z.
export type Point = { x: number; z: number };
export const at = (x: number, z: number): Point => ({ x, z });
export const dist = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.z - a.z);
export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export function smooth(a: number, b: number, x: number) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
export function seeded(s: number) {
  return () => (s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296;
}
export const river = (z: number) => 9.1 + 1.62 * Math.sin((z + 4) * 0.36) - 5.1 * smooth(1, 9, z);
export const half = (z: number) => 2.22 + 0.21 * Math.cos(z * 0.85) + 0.34 * Math.sin((z + 1.5) * 0.73) ** 2;
export const bank = (x: number, z: number) => Math.abs(x - river(z)) - half(z);
export const bridge = { x: 10, z: -2.1, half: 3.85, width: 2.4 };
export const jetty = { x: 4.15, z: 5.65, half: 1.92, width: 1.85 };
export const onBridge = (x: number, z: number, r = 0) =>
  Math.abs(z - bridge.z) < bridge.width / 2 - r && Math.abs(x - bridge.x) < bridge.half;
export const onJetty = (x: number, z: number, r = 0) =>
  Math.abs(z - jetty.z) < jetty.width / 2 - r && Math.abs(x - jetty.x) < jetty.half - r;
export const millHill = (x: number, z: number) => 0.91 * (1 - smooth(1.9, 6.3, Math.hypot(x + 10.2, z + 5.05)));
export function ground(x: number, z: number) {
  const out = smooth(10.3, 22, Math.hypot(x * 0.83, z * 1.14));
  const far = smooth(15, 32, Math.hypot(x * 0.78, z * 1.17));
  const hills =
    out * (0.52 + 0.52 * Math.sin(x * 0.38 + z * 0.4)) +
    far * (2.4 + 1.65 * Math.sin(0.26 * x - 0.21 * z) + 0.8 * Math.cos(0.5 * z));
  const base = 0.38 + millHill(x, z) + hills + 0.042 * Math.sin(x * 0.71 + z * 0.16) * Math.cos(z * 0.86);
  const d = bank(x, z);
  return mix(-0.48, base, smooth(-0.44, 0.59, d));
}
export const bridgeY = (x: number) => 0.49 + 0.72 * Math.max(0, 1 - ((x - bridge.x) / bridge.half) ** 2);
export function walkY(x: number, z: number) {
  if (onBridge(x, z)) return bridgeY(x);
  if (onJetty(x, z)) return 0.54;
  return ground(x, z) + 0.024;
}
// The outdoor workstation and where a worker stands are distinct from the building center.
export const benches = {
  mill: at(-8.47, -2.954),
  bakery: local(-8.3, 3.64, 0.295, 1.74, 2.78),
};
export const sites = {
  field: {
    name: 'Wheat field',
    x: -5.65,
    z: -6.75,
    goal: at(-5.3, -4.18),
    verb: 'Harvest',
    desc: 'Cut ripe wheat for two sheaves of grain.',
  },
  mill: {
    name: 'Windmill',
    x: -10.2,
    z: -5.05,
    goal: at(-7.86, -2.162),
    verb: 'Grind flour',
    desc: 'Grind two sheaves of grain into a bag of flour.',
  },
  bakery: {
    name: 'Bakery',
    x: -8.3,
    z: 3.64,
    goal: local(-8.3, 3.64, 0.295, 2.385, 3.48),
    verb: 'Bake bread',
    desc: 'Turn one bag of flour into two warm loaves.',
  },
  market: {
    name: 'Market',
    x: 3.25,
    z: 0.16,
    goal: at(3.22, 1.92),
    verb: 'Trade',
    desc: 'Buy supplies or sell what you have made.',
  },
  orchard: {
    name: 'Apple orchard',
    x: 15.75,
    z: -3.7,
    goal: at(15.05, -2.54),
    verb: 'Pick apples',
    desc: 'Pick two ripe apples. Eat one or sell them at the stall.',
  },
  jetty: {
    name: 'Fishing pier',
    x: 4.25,
    z: 5.65,
    goal: at(5.27, 5.6),
    verb: 'Fish',
    desc: 'Cast a line for a river trout.',
  },
  inn: {
    name: 'Willow Inn',
    x: 0.08,
    z: -7.92,
    goal: at(0.37, -4.87),
    verb: 'Rest',
    desc: 'Rest at the inn to recover your energy.',
  },
  well: {
    name: 'Village fountain',
    x: -1.69,
    z: -0.02,
    goal: at(-1.7, 1.58),
    verb: 'Drink',
    desc: 'Take a break and refill your energy a little.',
  },
};
export type Place = keyof typeof sites;
export const keys = Object.keys(sites) as Place[];
export const paths: [number, number, number][][] = [
  [
    [-22, -1.1, 1.8],
    [-13, -1.38, 1.58],
    [-9.6, -1.68, 2.1],
    [-5, -0.73, 2.1],
    [-1.53, -0.17, 3.2],
    [2.2, -2.1, 2.15],
    [6.57, -2.1, 2.03],
  ],
  [
    [13.5, -2.1, 2.1],
    [15.4, -2, 1.77],
    [18.9, -4.51, 1.35],
    [23, -10, 1.18],
  ],
  [
    [-1.4, -0.1, 2.9],
    [0.46, -3.5, 2.2],
    [0.38, -5.94, 2.35],
  ],
  [
    [-3.2, -0.98, 2.5],
    [-4.33, 2.57, 1.75],
    [-5.98, 5.4, 2.15],
    [-7.8, 6.98, 1.78],
    [-9.4, 11.22, 1.72],
    [-9, 19, 1.89],
  ],
  [
    [-5.87, 5.7, 1.65],
    [-2.9, 4.4, 1.8],
    [1.82, 5.61, 1.42],
    [2.69, 5.63, 1.47],
  ],
  [
    [-3.27, 4.42, 1.46],
    [-1.71, 2.67, 2.7],
    [2.36, 2.62, 2.42],
    [4.34, 1.9, 2.04],
    [5.52, -1.82, 1.76],
  ],
  [
    [1.6, 2.6, 1.7],
    [1.81, 5.4, 1.3],
    [0.1, 9.12, 1.05],
    [-0.75, 16, 1.55],
  ],
  [
    [-4.96, -1, 1.46],
    [-5.33, -4.86, 1.25],
  ],
  [
    [-9.86, -1.47, 1.75],
    [-9.82, -3.85, 1.5],
  ],
  [
    [15.35, -2, 1.7],
    [16.62, 1.5, 1.4],
    [15.75, 5.77, 1.56],
    [11.8, 7.8, 1.38],
    [10.7, 13, 2],
  ],
  [
    [15.43, 5.78, 1.23],
    [12.36, 5.8, 1.1],
  ],
  [
    [-2.62, -3.24, 1.24],
    [0.38, -3.46, 1.44],
    [3.52, -5.35, 1.32],
    [3.91, -10.22, 1.2],
    [0.2, -15.32, 1.4],
  ],
];
export function pathDistance(x: number, z: number) {
  let d = Infinity;
  for (const line of paths)
    for (let n = 1; n < line.length; n++) {
      const [a, b, w] = line[n - 1],
        [c, e, v] = line[n],
        dx = c - a,
        dz = e - b;
      const f = clamp(((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz), 0, 1);
      const h = (x - a - dx * f) ** 2 + (z - b - dz * f) ** 2;
      if (h < 16) d = Math.min(d, Math.sqrt(h) - mix(w, v, f) * 0.5);
    }
  return Math.min(d, Math.hypot(x + 1.64, z) - 2.94);
}
export function local(x: number, z: number, yaw: number, dx: number, dz: number) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  return at(x + c * dx + s * dz, z - s * dx + c * dz);
}
