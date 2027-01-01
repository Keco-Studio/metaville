import { flames } from '../three/embers';
import { brickOven, millstone } from '../three/stations';
import { particles } from './particles';
import * as T from 'three';
import { Art, glow, glowSprite, group, pi } from '../three/art';
import { benches, ground, seeded } from '../../../shared/src/willow/landmarks';
import type { VillageSet } from './set';

function grinder(v: VillageSet) {
  const p = benches.mill,
    g = group(v.root, p.x, ground(p.x, p.z), p.z, -0.145);
  g.userData.place = 'mill';
  v.quern = millstone(g, [0.51, -0.177]);
}
function oven(v: VillageSet) {
  const g = group(v.spots.get('bakery')!, 1.74, 0, 2.329),
    r = seeded(524);
  brickOven(g);
  const coals = new Art();
  for (let j = 0; j < 48; j++) {
    coals.lump(
      j % 6 ? '#dc4514' : '#ff9f1f',
      (r() - 0.5) * 0.783,
      0.96 + r() * 0.048,
      0.329 + r() * 0.14,
      0.041 + 0.063 * r(),
      0.039,
      0.081,
      r() * 3,
      0
    );
  }
  coals.mesh(g, glow, false, false);
  const burn = flames(group(g, 0, 1.008, 0.361), 9, 0.71, 0.058);
  const fire = glowSprite(g, 0, 1.134, 0.45, 1.374, '#ff651c', 0.55);
  const light = new T.PointLight('#ff7427', 0.6, 2.379, 1.38);
  // Centre the emitter over the coals. A lamp at the lip would
  // intersect the loaf as the baker draws the peel through the arch.
  light.position.set(-0.024, 1.272, 0.371);
  g.add(light);
  const sparks = particles(g, 23, 'spark');
  v.animate.push((time, night) => {
    const baking = v.working.has('bakery'),
      flicker = 0.87 + 0.16 * Math.sin(time * 17) + 0.14 * Math.sin(time * 9);
    const active = baking ? 1 : 0.39;
    for (let i = 0; i < 23; i++) {
      const u = (time * (1.044 + 0.186 * (i % 5)) + i * 0.527) % 1;
      sparks.set(
        i,
        0.36 * Math.sin(i * 2.399 + u * 0.13),
        1.079 + u * 0.642 * active,
        0.44 + u * 0.054,
        0.109 + (i % 4) * 0.037,
        Math.sin(pi * u) * active
      );
    }
    sparks.draw();
    burn(time, baking ? 0.473 : 0.205);
    fire.material.opacity = (baking ? 0.625 : 0.32) * flicker;
    light.intensity = (baking ? 1.49 : 0.57) * (0.7 + night * 0.35) * flicker;
  });
}
export function workshops(v: VillageSet) {
  grinder(v);
  oven(v);
}
