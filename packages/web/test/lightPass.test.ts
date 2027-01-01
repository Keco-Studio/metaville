import { describe, expect, test, vi } from 'vitest';
import { BoxGeometry, DepthTexture, Mesh, Scene, Vector2, type WebGLRenderer } from 'three';
import { enabled, names, readEffects, setEffect } from '../src/three/graphics';
import { Shutter } from '../src/three/shutter';
import {
  DataUtils,
  Euler,
  EquirectangularReflectionMapping,
  HalfFloatType,
  OrthographicCamera,
  PerspectiveCamera,
  Vector3,
} from 'three';
import { maps, noise, setts } from '../src/three/strata';
import { radiance, orientSky } from '../src/three/daylight';
import { Pilings } from '../src/three/pilings';
import { Mirror } from '../src/three/mirror';

describe('reflecting the river into the main camera', () => {
  const camera = new OrthographicCamera(-9, 9, 6, -6, 0.03, 140);
  test('rotating or pitching the view keeps reflected objects registered with the water', () => {
    const water = new Mirror();
    water.add(-0.3, 0.8, 1.37, 1.51);
    for (const level of [-0.181, 0.02]) {
      water.height = level;
      for (const yaw of [0.079, 0.37, -1.37, Math.PI, 2.227])
        for (const pitch of [0.278, 0.583, 1.25]) {
          camera.position.setFromSphericalCoords(38, Math.PI * 0.5 - pitch, yaw).add(new Vector3(0.37, 1, 0.35));
          camera.lookAt(0.37, 1, 0.35);
          camera.updateMatrixWorld();
          expect(water.project(camera)).toBe(true);
          const { x, y, z, w } = water.crop;
          expect(z * w).toBeGreaterThan(1);
          const original = new Vector3(0.17, 1.07, 0.83);
          const virtual = original.clone();
          virtual.y = 2 * level - original.y;
          virtual.project(camera);
          const sample = original.clone().project(water.camera);
          expect(0.5 + 0.5 * sample.x).toBeCloseTo((0.5 + 0.5 * virtual.x - x) * z, 6);
          expect(0.5 + 0.5 * sample.y).toBeCloseTo((0.5 - 0.5 * virtual.y - y) * w, 6);
          expect(sample.z).toBeGreaterThan(-1);
          expect(new Vector3(0.17, level - 0.01, 0.83).project(water.camera).z).toBeLessThan(-1);
        }
    }
  });
  test('a street-level orbit reflects each riverbank from the correct side of the water', () => {
    const river = new Mirror();
    river.add(0, 0, 3, 3);
    const lens = new PerspectiveCamera(36, 1, 0.07, 155);
    for (const level of [-0.181, 0.02]) {
      river.height = level;
      for (const aspect of [9 / 19.5, 16 / 9]) {
        lens.aspect = aspect;
        lens.updateProjectionMatrix();
        for (const yaw of [-1.8, 0.1, 1.443, 2.88])
          for (const pitch of [0.021, 0.184, 0.674, 1.226]) {
            lens.position.setFromSphericalCoords(8, Math.PI / 2 - pitch, yaw);
            lens.position.y += level;
            lens.lookAt(0, level, 0);
            lens.updateMatrixWorld();
            expect(river.projectLens(lens)).toBe(true);
            const world = new Vector3(0.36, level + 0.72, 0.148);
            const reflected = world.clone().project(river.lens);
            const expected = world.clone();
            expected.y = 2 * level - world.y;
            expected.project(lens);
            expect(reflected.x).toBeCloseTo(expected.x, 6);
            expect(reflected.y).toBeCloseTo(-expected.y, 6);
            expect(reflected.z).toBeGreaterThan(-1);
            expect(reflected.z).toBeLessThan(1);
            expect(new Vector3(0.01, level - 0.02, 0.04).project(river.lens).z).toBeLessThan(-1);
          }
      }
      lens.position.set(0, level - 0.2, 0);
      lens.updateMatrixWorld();
      expect(river.projectLens(lens)).toBe(false);
      expect(river.crop.z).toBe(0);
    }
  });
  test('an inland view forgets its old reflection', () => {
    camera.position.set(0, 14, 7);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const water = new Mirror();
    water.add(0, 0, 4, 2);
    expect(water.project(camera)).toBe(true);
    camera.position.x = 96;
    camera.updateMatrixWorld();
    expect(water.project(camera)).toBe(false);
    expect(water.crop.toArray()).toEqual([0, 0, 0, 0]);
  });
});

test('the sky retains radiance above display white for lighting and reflections', () => {
  const sky = radiance();
  expect(sky.mapping).toBe(EquirectangularReflectionMapping);
  expect(sky.type).toBe(HalfFloatType);
  expect(sky.generateMipmaps).toBe(false);
  const samples = sky.image.data as Uint16Array;
  let peak = 0;
  for (let i = 0; i < samples.length; i += 4) peak = Math.max(peak, samples[i]);
  const value = DataUtils.fromHalfFloat(peak);
  expect(value).toBeGreaterThan(10);
  expect(Number.isFinite(value)).toBe(true);
  expect(radiance()).toBe(sky);
});

test('the brightest texel in the panorama tracks the direction of the casting light', () => {
  const map = radiance(),
    pixels = map.image.data as Uint16Array;
  let peak = 0;
  for (let i = 4; i < pixels.length; i += 4) if (pixels[i] > pixels[peak]) peak = i;
  const az = ((((peak / 4) % map.image.width) + 0.5) / map.image.width - 0.5) * 2 * Math.PI;
  const el = ((Math.floor(peak / (4 * map.image.width)) + 0.5) / map.image.height - 0.5) * Math.PI;
  const disk = new Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
  for (const sun of [
    new Vector3(-22, 7, 4),
    new Vector3(0.5, 12, -0.4),
    new Vector3(14, 19, 1),
    new Vector3(6, 1, -24),
  ])
    expect(disk.clone().applyEuler(orientSky(new Euler(), sun)).angleTo(sun)).toBeLessThan(0.008);
});
test('seamless fields generate separate, normalized relief and roughness maps', () => {
  for (const q of [-3.4, 0.001, 0.27, 4.932]) {
    expect(noise(q, 0.382, 16, 8)).toBeCloseTo(noise(q + 16, 0.382 - 8, 16, 8), 10);
  }
  for (const kind of ['shale', 'timber', 'soil', 'weave', 'skin', 'water'] as const) {
    const pair = maps(kind);
    expect(pair).toBe(maps(kind));
    const n = pair.normal.image.data as Uint8Array,
      r = pair.roughness.image.data as Uint8Array;
    expect(n.length).toEqual(r.length);
    expect(n).not.toBe(r);
    let deviation = 0,
      min = 255,
      max = 0,
      ridge = 0;
    for (let k = 0; k < n.length; k += 4) {
      const x = n[k] / 127.5 - 1,
        y = n[k + 1] / 127.5 - 1,
        z = n[k + 2] / 127.5 - 1;
      deviation = Math.max(deviation, Math.abs(1 - Math.hypot(x, y, z)));
      min = Math.min(min, r[k + 1]);
      max = Math.max(max, r[k + 1]);
      ridge = Math.max(ridge, Math.abs(x), Math.abs(y));
    }
    expect(deviation).toBeLessThan(0.007);
    expect(max - min).toBeGreaterThan(12);
    expect(ridge).toBeGreaterThan(0.106);
  }
});
test('the lane has both exposed and buried setts with independent slopes and mineral colour', () => {
  const texture = setts();
  expect(texture).toBe(setts());
  const pixels = texture.image.data as Uint8Array;
  const min = Array(4).fill(255),
    max = Array(4).fill(0);
  for (let i = 0; i < pixels.length; i++) {
    const channel = i % 4;
    min[channel] = Math.min(min[channel], pixels[i]);
    max[channel] = Math.max(max[channel], pixels[i]);
  }
  expect(min[2]).toBe(0);
  for (let i = 0; i < 4; i++) expect(max[i] - min[i]).toBeGreaterThan(135);
});

test('a motion buffer slot follows the current surface when a bending rod replaces a rigid tool', () => {
  const time = vi.spyOn(performance, 'now');
  try {
    const shutter = new Shutter(),
      camera = new OrthographicCamera(-2, 2, 2, -2, 0.1, 20);
    const scene = new Scene(),
      prop = new Mesh(new BoxGeometry(0.19, 0.31, 0.5));
    const bent = prop.geometry.clone();
    bent.morphAttributes.position = [bent.getAttribute('position').clone()];
    const rod = new Mesh(bent);
    rod.morphTargetInfluences![0] = 0.637;
    camera.position.z = 5;
    camera.updateMatrixWorld();
    scene.add(prop, rod);
    scene.userData.moving = true;
    let read = 0;
    const renderer = {
      getClearAlpha() {
        return 1;
      },
      getClearColor() {},
      setClearColor() {},
      setRenderTarget() {},
      render(pass: Scene) {
        const item = pass.children[0] as Mesh;
        const expected = read++ === 1 ? rod : prop;
        expect(item.geometry).toBe(expected.geometry);
        expect(item.morphTargetInfluences).toEqual(expected.morphTargetInfluences);
      },
    } as unknown as WebGLRenderer;
    const depth = new DepthTexture(500, 500),
      size = new Vector2(500, 500);
    for (const [frame, item] of [null, prop, rod, prop].entries()) {
      time.mockReturnValue(1000 + frame * 16);
      if (item) item.position.x += 0.1;
      scene.updateMatrixWorld();
      shutter.draw(renderer, scene, camera, depth, size, 1 + frame * 0.016, false, 5);
    }
    expect(read).toBe(3);
  } finally {
    time.mockRestore();
  }
});

test('an effect keeps its own switch, including when browser storage is unavailable', () => {
  const storage = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => storage.get(k),
    setItem: (k: string, v: string) => storage.set(k, v),
    removeItem: (k: string) => storage.delete(k),
  });
  try {
    const key = 'metaville.graphics.v1';
    for (const k of names) {
      setEffect(k, false);
      expect(names.filter((x) => !enabled(x))).toEqual([k]);
      setEffect(k, true);
    }
    expect(storage.size).toBe(0);
    storage.set(key, '["removed","volume","scatter","volume"]');
    readEffects();
    expect(names.filter((x) => !enabled(x))).toEqual(['scatter', 'volume']);
    storage.set(key, '{');
    readEffects();
    expect(enabled('volume')).toBe(false);
    vi.stubGlobal('localStorage', undefined);
    setEffect('all', false);
    expect(names.some(enabled)).toBe(false);
    setEffect('normals', true);
    readEffects();
    expect(names.filter(enabled)).toEqual(['normals']);
  } finally {
    setEffect('all', true);
    vi.unstubAllGlobals();
  }
});

test('a bridge wake uses the nearest real support on each bank and leaves open water alone', () => {
  const p = new Pilings();
  p.add(6.06, 4.76, 0.148, true);
  p.add(10, -0.975, 0.0865);
  p.add(10, -3.225, 0.0865);
  const image = p.lookup.image;
  const texel = (x: number, z: number) => {
    const { x: left, y: back, z: scale } = p.grid;
    const i = Math.floor((x - left) * scale),
      j = Math.floor((z - back) * scale);
    const k = (j * image.width + i) * 4;
    return image.data!.slice(k, k + 4);
  };
  expect(texel(6.13, 4.58)[2]).toBeCloseTo(0.148, 5);
  expect(texel(6.13, 4.58)[3]).toBe(1);
  expect(texel(10.03, -1.01)[1]).toBeCloseTo(-0.975, 5);
  expect(texel(10, -3.14)[3]).toBe(-1);
  expect(texel(6.05, -3.12)[2]).toBe(0);
  p.dispose();
  const empty = new Pilings();
  expect(empty.lookup.image.data!.some((x) => x !== 0)).toBe(false);
  empty.dispose();
});
