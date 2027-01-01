/** A single integer switches the same features across material, depth and
 * resolve shaders. No shader recompilation, even when restoring all twelve. */
export const effects = {
  grain: ['Procedural noise', 'Weathering, grain and lichen on surfaces'],
  normals: ['Normal maps', 'Fine relief on tiles, stone, cloth and water'],
  roughness: ['Roughness maps', 'Vary the spread of highlights across each surface'],
  occlusion: ['Ambient occlusion', 'Contact shadows in creases and corners'],
  sky: ['HDRI sky', 'High dynamic range panorama and skylight'],
  shadows: ['Soft shadows', 'Soften the edges of sun and moon shadows'],
  mirror: ['Planar reflections', 'Reflect the riverbanks, bridge and sky in the water'],
  scatter: ['Subsurface scattering', 'Light through leaves and under skin'],
  particles: ['Particles', 'Pollen, fireflies, smoke, sparks and precipitation'],
  volume: ['Volumetric light', 'Sun shafts and light suspended around lanterns'],
  motion: ['Motion blur', 'Camera and subject motion during an exposure'],
  grade: ['Color grade', 'Tone, contrast and color balance'],
} as const;

export type Effect = keyof typeof effects;
export const names = Object.keys(effects) as Effect[];
const bits = new Map(names.map((key, i) => [key, 1 << i]));
const preference = 'metaville.graphics.v1';
export const disabledEffects = { value: 0 };
export const enabled = (key: Effect) => !(disabledEffects.value & bits.get(key)!);
export const inShader = (key: Effect) => `((disabledEffects & ${bits.get(key)!}) == 0)`;

export function readEffects() {
  // Store names, so reordering controls or adding a new one is safe.
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(preference) || '[]');
    if (Array.isArray(saved)) {
      disabledEffects.value = names.reduce((mask, key) => (saved.includes(key) ? mask | bits.get(key)! : mask), 0);
    }
  } catch {
    // A private or offline browser can decline storage.
  }
}

export function setEffect(key: Effect | 'all', on: boolean) {
  const mask = key === 'all' ? (1 << names.length) - 1 : bits.get(key)!;
  disabledEffects.value = on ? disabledEffects.value & ~mask : disabledEffects.value | mask;
  try {
    if (!disabledEffects.value) localStorage.removeItem(preference);
    else localStorage.setItem(preference, JSON.stringify(names.filter((k) => !enabled(k))));
  } catch {
    // The current session keeps its preferences.
  }
}
