import * as T from 'three';
import { Art, glowSprite, group, softTexture } from './art.ts';
import { river, ground, seeded } from './landmarks.ts';
import type { VillageSet } from './set.ts';

function ducks(v: VillageSet) {
  const wake = new T.RingGeometry(0.96, 1, 36);
  for (let i = 0; i < 3; i++) {
    const mum = i === 0;
    const g = group(v.root),
      a = new Art();
    const coat = mum ? '#fff7dc' : '#ffd343';
    a.orb(coat, 0, 0.162, 0, 0.478, 0.457, 0.764);
    a.orb(coat, 0, 0.468, 0.241, 0.413, 0.424, 0.408);
    a.lump('#ff872e', 0, 0.417, 0.474, 0.239, 0.089, 0.261, 0.04, 1);
    a.lump(coat, 0, 0.257, -0.29, 0.236, 0.191, 0.374, [0.38, 0, 0], 1);
    for (let sign of [1, -1]) {
      a.orb(mum ? '#ffeac7' : '#f3b339', sign * 0.184, 0.202, -0.01, 0.19, 0.244, 0.547, [0.131, 0, sign * 0.2]);
      a.orb('#252227', sign * 0.156, 0.504, 0.361, 0.056);
    }
    a.mesh(g);
    const ring = new T.Mesh(
      wake,
      new T.MeshBasicMaterial({ color: '#b8ffff', transparent: true, depthWrite: false, opacity: 0.41 })
    );
    g.add(ring);
    ring.rotation.x = -Math.PI * 0.5;
    g.scale.setScalar(mum ? 1.236 : 0.765);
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
      ring.scale.set(0.344 + 0.105 * (1 + Math.sin(3.05 * u)), 0.616 + 0.121 * (1 + Math.sin(3.05 * u)), 1);
      ring.position.set(0, 0.031, -0.113);
      ring.material.opacity = 0.365 * (1 - night * 0.813);
      g.children[0].position.y = 0.024 * Math.sin(t * 3.1 + i);
      g.children[0].rotation.x = 0.065 * Math.sin(t * 2 + i);
    });
  }
}
function smoke(v: VillageSet) {
  const tex = softTexture(0);
  v.chimney.forEach(([x, y, z], index) => {
    for (let j = 0; j < 7; j++) {
      const puff = new T.Sprite(
        new T.SpriteMaterial({ color: '#fff6ed', map: tex, depthWrite: false, transparent: true, opacity: 0 })
      );
      v.root.add(puff);
      v.animate.push((time, night) => {
        const phase = (time * 0.213 + j / 7 + index * 0.29) % 1;
        puff.position.set(
          x + 0.89 * phase ** 1.49 + 0.125 * Math.sin(time * 1.3 + index - phase * 6) * phase,
          y + phase * 2.53,
          z + 0.34 * phase + 0.112 * Math.sin(time * 1.68 + index - phase * 5) * phase
        );
        puff.scale.setScalar(0.378 + phase * 1.29);
        puff.material.opacity = Math.min(1, phase * 17) * (0.49 - night * 0.243) * (1 - phase) ** 1.33;
      });
    }
  });
}
function embers(v: VillageSet) {
  const rng = seeded(5661);
  const geo = new T.SphereGeometry(0.029, 5, 4);
  const spark = new T.MeshBasicMaterial({ color: '#fffac6', transparent: true });
  for (let i = 0; i < 34; i++) {
    const g = group(v.root);
    const x = rng() * 28 - 14,
      z = rng() * 20 - 10,
      y = Math.max(0.16, ground(x, z)) + 0.59 + rng() * 1.21;
    const flare = glowSprite(g, 0, 0, 0, 0.854, '#ffcc45', 0.35);
    g.add(new T.Mesh(geo, spark));
    v.animate.push((t, dark) => {
      g.visible = dark > 0.12;
      if (!g.visible) return;
      g.position.set(
        x + 0.54 * Math.cos(0.81 * t + i),
        y + 0.35 * Math.sin(1.34 * t - i * 0.3),
        z + 0.37 * Math.sin(0.99 * t + i)
      );
      g.scale.setScalar((0.762 + 0.436 * Math.sin(t * 2.62 + i * 52)) * dark);
      flare.material.opacity = 0.75 * dark;
    });
  }
}
export function atmosphere(v: VillageSet) {
  ducks(v);
  smoke(v);
  embers(v);
  v.light(-6.87, 2.34, -2.83, 7.7, 5.1);
  v.light(6.29, 2.51, -3.427, 7.6, 5.3);
  v.light(5.267, 2.29, 3.749, 7.3, 5.8);
  v.light(-3.09, 2.24, 2.12, 6.72, 5.2);
}
