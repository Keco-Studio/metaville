import { stroke, sin, cos } from './sculpt';
import { railBird } from './waterbirds';
import type * as T from 'three';
import { Art, between, group, pi, tau, type Vec } from './art';
import { smooth } from './space';

/** The bird from the fountain, visiting two actual rail posts. Its
 * flight bows over water, keeping the deck free for passing residents. */
export function kingfisher(parent: T.Group, from: Vec, to: Vec, away: number) {
  const root = group(parent),
    bird = group(root),
    head = group(bird, 0, 0.25, 0.091);
  const wings = railBird(bird, head);
  const reach = Math.hypot(to[0] - from[0], to[2] - from[2]);
  const bearing = Math.atan2(to[0] - from[0], to[2] - from[2]);
  const arc = Math.min(reach * 0.373, 1.095) * away;
  const duration = 1.22 + reach * 0.223;
  return (time: number, night: number) => {
    root.visible = night < 0.717;
    if (!root.visible) return;
    const tick = time % 19,
      back = tick >= 9.5,
      step = tick % 9.5;
    const u = smooth(9.5 - duration, 9.5, step);
    const along = back ? 1 - u : u,
      lift = Math.sin(pi * u);
    const spread = smooth(9.24 - duration, 9.53 - duration, step) * smooth(9.5, 9.19, step);
    const phase = (step - (9.5 - duration)) * 36;
    const tuck = smooth(0.082, 0.569, lift);
    // Take the first short downstroke above the rail. Once clear, the
    // wrist can sweep through the full arc below the breast.
    const amplitude = 0.579 + 0.347 * smooth(0.042, 0.244, lift);
    const side = back ? -1 : 1,
      turn = smooth(9.0, 9.5, step);
    root.position.set(
      from[0] + (to[0] - from[0]) * along + Math.cos(bearing) * arc * lift,
      from[1] + (to[1] - from[1]) * along + lift * (0.658 + reach * 0.147),
      from[2] + (to[2] - from[2]) * along - Math.sin(bearing) * arc * lift
    );
    root.rotation.y =
      bearing +
      (back ? pi : 0) +
      side * (0.32 * away * (1 - 2 * turn) + Math.cos(u * pi) * 0.579 * away * spread + turn * pi * away);
    bird.rotation.x = lift * 0.252 - 0.24 * Math.sin(tau * u);
    const glance = Math.sin(time * 2.17);
    head.rotation.set(
      0.09 + 0.292 * Math.pow(Math.max(0, glance), 4) * (1 - spread) - 0.187 * lift,
      0.61 * Math.sin(time * 1.389) * (1 - spread),
      0.119 * glance
    );
    for (const { wing, sign, fold } of wings) {
      fold(1 - spread, tuck, Math.max(0, -Math.sin(phase)));
      wing.rotation.z = sign * spread * (0.084 + amplitude * Math.cos(phase));
    }
  };
}

/** Tiny, paired forewings and hindwings. The flight loops start and
 * finish over the same flower, with a short pause to sip nectar. */
export function butterfly(parent: T.Group, flower: Vec, seed: number) {
  const root = group(parent),
    a = new Art();
  const dark = '#3c2640',
    shade = seed % 2 ? '#ffa124' : '#46c7ee';
  stroke(
    a,
    dark,
    [
      [0, 0, -0.087, 0.003],
      [0, 0, -0.034, 0.013],
      [0, 0, 0.037, 0.017],
      [0, 0, 0.067, 0.012],
    ],
    8
  );
  for (const sign of [-1, 1]) {
    a.orb('#422039', sign * 0.009, 0.003, 0.069, 0.013, 0.017, 0.013);
    stroke(
      a,
      dark,
      [
        [sign * 0.009, 0, 0.065, 0.002],
        [sign * 0.019, 0.012, 0.104, 0.001],
        [sign * 0.036, 0.024, 0.118, 0.002],
      ],
      4
    );
    a.orb('#ffc774', sign * 0.036, 0.024, 0.118, 0.009);
  }
  a.mesh(root, undefined, false);
  const wings = [-1, 1].map((sign) => {
    const wing = group(root);
    for (const front of [false, true]) {
      // Each fan grows out from the thorax. The distal boundary curls
      // upwards and scallops along the ends of the veins.
      const n = front ? 6 : 5;
      const point = (u: number, v: number): Vec => {
        const d = front ? 1 : -1;
        const theta = 1.248 - (front ? 1.481 : 1.263) * u;
        const r = front ? 0.132 + 0.102 * sin(pi * u ** 0.625) : 0.089 + 0.081 * sin(pi * u);
        const span = v * (r - 0.009 * sin(n * u * pi) ** 2);
        return [
          sign * (0.008 + span * cos(theta)),
          0.023 * v * v + 0.013 * sin(v * pi) + (front ? 0.009 : 0),
          d * (span * sin(theta) + 0.019),
        ];
      };
      a.grid(
        n * 4,
        11,
        (u, v, i, j) => [
          ...point(u, v),
          i % 4 === 0 || j > 8 || j === 0 ? dark : between(shade, front ? '#fff3a9' : '#b43959', 0.471 * (1 - v)),
        ],
        false
      );
      for (let i = 0; i < n; i++) {
        const [x, y, z] = point((i + 0.5) / n, 0.879);
        a.orb('#fff8cf', x, y, z, 0.011, 0.008, 0.011);
      }
      if (!front) {
        const [x, y, z] = point(0.524, 0.625);
        a.orb(dark, x, y, z, 0.055, 0.008, 0.053);
        a.orb(shade, x, y + 0.002, z, 0.034, 0.009, 0.035);
        a.orb('#ffedab', x, y + 0.004, z, 0.014, 0.009, 0.014);
      }
    }
    a.mesh(wing, undefined, false);
    return { wing, sign };
  });
  return (time: number, night: number) => {
    root.visible = night < 0.39;
    if (!root.visible) return;
    const t = time + seed * 2.37;
    const u = t * (0.561 + seed * 0.023);
    const flight = smooth(0.073, 0.79, Math.abs(Math.sin(u * 0.5)));
    root.position.set(
      flower[0] + 0.631 * Math.sin(2 * u) * flight,
      flower[1] + 0.077 + flight * (0.782 + 0.232 * Math.sin(1.96 * t) + 0.076 * Math.sin(7 * t)),
      flower[2] + 0.473 * Math.cos(u * 3) * flight
    );
    root.rotation.set(-0.28, 0.45 * seed + 2 * u, 0.167 * Math.cos(t * 3.82));
    const flap = 0.534 + 0.669 * Math.sin(t * (22.4 + seed * 0.421));
    for (const { wing, sign } of wings)
      wing.rotation.z = sign * (flight * flap + (1 - flight) * (0.824 + 0.406 * Math.sin(t * 2.39)));
  };
}
