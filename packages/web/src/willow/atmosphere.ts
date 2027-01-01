import { duck, minnow } from '../three/pond';
import { particles } from './particles';
import { cottages } from '../../../shared/src/willow/grounds';
import { river, ground, seeded } from '../../../shared/src/willow/landmarks';
import type { VillageSet } from './set';

function ducks(v: VillageSet) {
  for (let i = 0; i < 3; i++) {
    const { root: g, swim } = duck(v.root, i);
    const point = (t: number) => {
      const z = -8.62 + 3.18 * Math.sin(0.181 * t);
      return [river(z) + 1.11 * Math.cos(t * 0.181), z];
    };
    v.animate.push((t, night) => {
      const u = t + 2.37 - i * 2.26;
      const [x, z] = point(u),
        [next, down] = point(u + 0.034);
      g.position.set(x, 0.022, z);
      g.rotation.y = Math.atan2(next - x, down - z);
      swim(t, night);
    });
  }
  for (let k = 0; k < 7; k++) {
    const fish = minnow(v.root, k);
    const point = (t: number) => {
      const z = (k < 4 ? 5.67 : -8.81) + 2.73 * Math.sin(t * 0.314);
      return [
        river(z) +
          (k < 4 ? -0.37 : 0.03) +
          (0.748 + (k % 3) * 0.239) * Math.cos(t * 0.314) +
          0.12 * Math.sin(t * 1.9),
        z,
      ];
    };
    v.animate.push((t) => {
      const time = t + k * 1.13;
      const [x, z] = point(time),
        [u, w] = point(time + 0.034);
      fish(t, x, 0.028, z, Math.atan2(u - x, w - z));
    });
  }
}
function smoke(v: VillageSet) {
  const puffs = 21;
  const vapour = particles(v.root, v.chimney.length * puffs, 'smoke');
  v.animate.push((time, night) => {
    v.chimney.forEach(({ origin: [x, y, z], shell }, index) => {
      for (let j = 0; j < puffs; j++) {
        const u = (time * 0.191 + j / puffs + index * 0.29) % 1;
        const bend = Math.sin(time * 1.17 + index * 0.52 - u * 6.5);
        vapour.set(
          index * puffs + j,
          x + 1.446 * u ** 1.51 + 0.317 * bend * u,
          y + u * 2.73,
          z + 0.396 * u + 0.262 * Math.sin(time * 0.932 + index - u * 6.74) * u,
          shell.visible && shell.parent?.visible ? 0.357 + u * 2.387 : 0,
          Math.min(1, u * 19) * (0.223 - night * 0.163) * (1 - u) ** 1.375
        );
      }
    });
    vapour.draw();
  });
}
function embers(v: VillageSet) {
  const r = seeded(5661);
  const bugs = Array.from({ length: 54 }, () => {
    const x = r() * 31 - 14,
      z = r() * 20 - 10;
    return { x, z, y: Math.max(0.16, ground(x, z)) + 0.29 + r() * 1.62 };
  }).filter(
    ({ x, z }) =>
      !cottages.some(
        ([u, w, , width, depth]) => Math.abs(u - x) < width * 0.5 + 0.69 && Math.abs(w - z) < depth * 0.5 + 0.621
      )
  );
  const lights = particles(v.root, bugs.length, 'firefly');
  v.animate.push((t, dark) => {
    if (dark > 0.09)
      bugs.forEach(({ x, z, y }, i) => {
        const flicker = 0.63 + 0.353 * Math.sin(t * 2.62 + i * 52);
        lights.set(
          i,
          x + 0.54 * Math.cos(0.81 * t + i),
          y + 0.35 * Math.sin(1.34 * t - i * 0.3),
          z + 0.37 * Math.sin(0.99 * t + i),
          (0.412 + flicker * 0.509) * dark,
          flicker * dark
        );
      });
    lights.draw(dark > 0.09);
  });
}
export function atmosphere(v: VillageSet) {
  ducks(v);
  smoke(v);
  embers(v);
}
