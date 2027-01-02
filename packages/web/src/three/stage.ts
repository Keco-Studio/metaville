import { enabled } from './graphics';
import { wisp } from './air';
import { maps } from './strata';
import { skyDome, snapShadows } from './daylight';
import { flames } from './embers';
import * as T from 'three';
import type { Season, Weather } from '@metaville/shared';
import { cloudOf, fallOf, hazeOf } from '../weather';
import { hoursOf, lightAt } from '../light';
import { col, glowSprite, group, softTexture, windowLight } from './art';
import { Ahead } from './ahead';
import { Finish } from './finish';
import { DISTANCE, Lens } from './lens';
import { clamp, mix, seeded, smooth, type Lot, type Point } from './space';

type WeatherKind = Weather['kind'];
type Pool = { point: T.Vector3; intensity: number; range: number; weight: number };
const r = seeded(903);
/** One local coordinate system for each stove, chimney or outdoor hearth.
 * The caller owns its lifetime, even when the roof is removed. */
export class Hearth {
  root: T.Group;
  private halo: T.Sprite;
  private flame?: ReturnType<typeof flames>;
  private world = new T.Vector3();
  constructor(
    root: T.Object3D,
    x: number,
    y: number,
    z: number,
    readonly kind: 'lantern' | 'fire' | 'smoke' | 'room' | 'oven',
    readonly scale = 1
  ) {
    this.root = group(root, x, y, z);
    this.halo = glowSprite(this.root, 0, 0, 0, (kind === 'room' ? 5 : 3.3) * scale, '#ffac38', 0.3);
    if (kind === 'smoke' || kind === 'room') this.halo.visible = false;
    if (kind === 'fire' || kind === 'oven') {
      const fire = group(this.root);
      fire.scale.setScalar(scale);
      this.flame = flames(fire, 7, kind === 'fire' ? 0.61 : 0.803, kind === 'fire' ? 0.242 : 0.113);
    }
  }
  show(stage: Stage, on: boolean) {
    const fire = !!this.flame;
    this.root.visible = on;
    if (!on) return;
    this.root.getWorldPosition(this.world);
    if (!stage.lens.sees(this.world, 7)) return;
    const t = stage.time + this.world.x * 0.67;
    if (this.kind === 'smoke' || this.kind === 'fire') {
      stage.smoke(this.world, this.scale, this.kind === 'fire');
      if (this.kind === 'smoke') return;
    }
    this.flame?.(t, this.kind === 'fire' ? 0.611 : 0.456);
    const power = (fire ? 0.42 : 0) + stage.lamps;
    this.halo.material.opacity = clamp((fire ? 0.28 : 0.036) + power * 0.57, 0, 0.83);
    stage.light(
      this.world,
      (this.kind === 'oven' ? 3.59 : fire ? 6.9 : this.kind === 'room' ? 6.69 : 5.89) *
        power *
        this.scale *
        (fire ? 0.94 + 0.08 * Math.cos(t * 15) : 1),
      (this.kind === 'room' ? 8.2 : 5.6) * this.scale
    );
  }
}

class Smoke {
  private points: T.Points;
  private pos = new T.BufferAttribute(new Float32Array(3 * 480), 3);
  private size = new T.BufferAttribute(new Float32Array(480), 1);
  private alpha = new T.BufferAttribute(new Float32Array(480), 1);
  private scale = { value: 1 };
  private color = { value: new T.Color() };
  private count = 0;
  constructor(scene: T.Scene) {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', this.pos);
    geo.setAttribute('size', this.size);
    geo.setAttribute('alpha', this.alpha);
    const material = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { scale: this.scale, tint: this.color, drift: { value: maps('soil').roughness } },
      vertexShader: `uniform float scale; attribute float size;attribute float alpha;varying float a; varying vec3 origin;
        void main(){origin=position;a=alpha;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=max(1.,scale*size);}`,
      fragmentShader:
        wisp +
        `uniform vec3 tint;varying float a;varying vec3 origin;void main(){
        gl_FragColor=vec4(tint,a*plume(2.*gl_PointCoord-1.,origin));
        #include <colorspace_fragment>
      }`,
    });
    this.points = new T.Points(geo, material);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  add(p: T.Vector3, t: number, s: number, low: boolean) {
    const speed = low ? 0.63 : 0.263;
    for (let i = 0; i < 14 && this.count < this.size.count; i++) {
      const age = i / 14 + t * speed + p.x * 0.43 + p.z * 0.07;
      const f = age - Math.floor(age);
      const k = this.count++;
      this.pos.setXYZ(
        k,
        p.x + f * f * (low ? 0.4 : 1.93) + Math.sin(i + t) * f * 0.2,
        p.y + s * f * (low ? 1.9 : 3.7),
        p.z + Math.sin(t * 2 + i) * 0.23 * f
      );
      this.alpha.setX(k, (low ? 0.163 : 0.264) * (1 - f) * Math.min(1, 22 * f));
      this.size.setX(k, (0.371 + f * 2.07) * s);
    }
  }
  flush(scale: number, night: number) {
    this.color.value.copy(col('#ddd6c5')).lerp(col('#8291b7'), night);
    this.scale.value = scale;
    this.pos.needsUpdate = this.size.needsUpdate = this.alpha.needsUpdate = true;
    this.points.visible = enabled('particles') && this.count > 0;
    this.points.geometry.setDrawRange(0, this.count);
    this.count = 0;
  }
}

/** World-space flakes, rain and small wandering lights. */
class WeatherField {
  private geo = new T.BufferGeometry();
  private data = new T.BufferAttribute(new Float32Array(3 * 2400), 3);
  private material = new T.PointsMaterial({
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    map: softTexture(0),
  });
  private snow = new T.Points(this.geo, this.material);
  private rainMaterial = new T.LineBasicMaterial({
    transparent: true,
    color: '#dbf4ff',
    opacity: 0.52,
    depthWrite: false,
  });
  private rain = new T.LineSegments(this.geo, this.rainMaterial);
  private seeds = Array.from({ length: 2400 }, () => [r(), r(), r()]);
  constructor(scene: T.Scene) {
    this.geo.setAttribute('position', this.data);
    this.rain.frustumCulled = this.snow.frustumCulled = false;
    scene.add(this.rain, this.snow);
  }
  draw(stage: Stage, weather: WeatherKind) {
    const { lens, time } = stage,
      fall = fallOf(weather, stage.still),
      flies = weather === 'clear' && stage.night > 0.18 && stage.season !== 'winter';
    const rain = fall.n > 0 && !fall.snow;
    this.snow.visible = (flies || fall.snow) && !stage.still && enabled('particles');
    this.rain.visible = rain && enabled('particles');
    if (!this.rain.visible && !this.snow.visible) return;
    const w = clamp((lens.width / lens.scale) * 1.6, 30, 140),
      d = clamp(lens.span * 2.4, 36, 170);
    const count = Math.round(Math.min(rain ? 1200 : 2400, w * d * (flies ? 0.081 : fall.n * 0.007)));
    const wind = fall.aside * 0.024;
    const wrap = (x: number) => x - Math.floor(x);
    let n = 0;
    const slope = 1 / Math.tan(Math.max(0.016, lens.pitch)),
      dx = Math.sin(lens.yaw) * slope,
      dz = Math.cos(lens.yaw) * slope;
    for (let i = 0; i < count; i++) {
      const [xi, yi, zi] = this.seeds[i],
        speed = 0.8 + 0.46 * zi;
      const x =
        lens.center.x +
        w * (wrap(xi + (wind * time * speed - lens.center.x) / w) - 0.5) +
        (rain ? 0 : Math.sin(i + time * 0.81) * 0.49);
      const z = lens.center.z + d * (wrap(zi - lens.center.z / d) - 0.5);
      const y = flies
        ? 0.94 + yi * 0.4 + 0.45 * Math.sin(i + time)
        : wrap(yi - time * speed * fall.down * 0.0021) * 12;
      // Keep the cutaway dry at every camera angle. Project the full drop
      // onto floor and loft levels, including the top of each rain streak.
      const mid = y + (rain ? fall.down * 0.00055 : 0);
      if (
        stage.rooms.some(
          (b) =>
            Math.abs(x - b.x - dx * (mid - b.high * 0.5)) < b.w * 0.5 + 0.18 + Math.abs(dx) * (b.high * 0.5 + 0.63) &&
            Math.abs(z - b.z - dz * (mid - b.high * 0.5)) < b.d * 0.5 + 0.18 + Math.abs(dz) * (b.high * 0.5 + 0.63)
        )
      )
        continue;
      this.data.setXYZ(n++, x, y, z);
      if (rain) this.data.setXYZ(n++, x - wind * 0.055, y + fall.down * 0.0011, z);
    }
    this.data.needsUpdate = true;
    this.geo.setDrawRange(0, n);
    this.material.color.set(flies ? '#fff697' : '#ffffff');
    this.material.size = clamp(lens.scale * 0.12, 2, 6);
    this.material.opacity = flies ? stage.night * 0.83 : 0.89;
  }
}

export class Stage {
  scene = new T.Scene();
  renderer: T.WebGLRenderer;
  lens: Lens;
  /** The crates that stand about, for what grows under them. */
  crates: readonly Lot[] = [];
  /** With whom the followed person is busy, and how far the leaves before that one have parted, from 0 to 1. */
  readonly partner = new T.Vector4();
  readonly finish = new Finish(DISTANCE, true);
  private sun = new T.DirectionalLight(0xffecca, 2.5);
  private sky = new T.HemisphereLight(0xcceaff, 0xe0b8cb, 1.7);
  private fill = new T.DirectionalLight('#ffedce', 0.45);
  private fog = new T.Fog('#cee6c7', DISTANCE + 6, DISTANCE + 39);
  private skyColor = new T.Color();
  private smog = new Smoke(this.scene);
  private weatherField = new WeatherField(this.scene);
  private lights: T.PointLight[] = [];
  private pool: Pool[] = [];
  private lightCount = 0;
  /** Shaders that are soon needed. */
  readonly ahead: Ahead;
  private sunVector = new T.Vector3();
  private lastWeather = '';
  private shadeSize = 0;
  time = 0;
  hour = 0;
  still = false;
  night = 0;
  lamps = 0;
  dusk = 0;
  private held?: number;
  private elapsed = 0;
  get paused() {
    return this.held !== undefined;
  }
  set paused(p: boolean) {
    if (p === this.paused) return;
    if (p) this.held = performance.now();
    else {
      this.elapsed += performance.now() - this.held!;
      this.held = undefined;
    }
  }
  get now() {
    return (this.held ?? performance.now()) - this.elapsed;
  }
  weather: WeatherKind = 'clear';
  season: Season = 'spring';
  constructor(canvas: HTMLCanvasElement) {
    const renderer = (this.renderer = new T.WebGLRenderer({
      canvas,
      alpha: false,
      depth: false,
      powerPreference: 'high-performance',
    }));
    renderer.shadowMap.enabled = true;
    this.finish.sun = this.sun;
    this.finish.dome = skyDome(this.scene);
    renderer.shadowMap.type = T.PCFShadowMap;
    this.lens = new Lens(canvas, (w, h, dpr) => {
      renderer.setDrawingBufferSize(Math.ceil(w), Math.ceil(h), dpr);
    });
    this.scene.fog = this.fog;
    this.scene.background = this.fog.color;
    const s = this.sun;
    this.fill.position.set(-0.4, 0.68, 1);
    this.scene.add(this.sky, this.fill, s, s.target);
    s.castShadow = true;
    s.shadow.mapSize.setScalar(2048);
    s.shadow.normalBias = 0.024;
    s.shadow.bias = -0.000087;
    for (let i = 0; i < 5; i++) {
      const light = new T.PointLight('#ffae54', 0, 6, 1.54);
      this.lights.push(light);
      this.scene.add(light);
    }
    this.ahead = new Ahead(this.scene, this.finish.target, [this.sky, this.fill, s, ...this.lights]);
  }
  /** The projected floor of each open room is the protected area, including
   * its entrance. Clear a foreground tree even when it hides a guest on the
   * far side of a large inn, away from the camera target. */
  readonly rooms: (Lot & { high: number })[] = [];
  covers(p: Point, w: number, d: number, height: number, margin = 0.25) {
    if (!this.rooms.length || this.lens.whole) return false;
    const distance = height / Math.tan(Math.max(0.016, this.lens.pitch));
    const dx = Math.sin(this.lens.yaw) * distance,
      dz = Math.cos(this.lens.yaw) * distance;
    for (const room of this.rooms) {
      if (p === room) continue;
      const x = p.x - room.x,
        z = p.z - room.z,
        halfX = (room.w + w) * 0.5 + margin,
        halfZ = (room.d + d) * 0.5 + margin;
      if (Math.abs(x) > halfX + Math.abs(dx) || Math.abs(z) > halfZ + Math.abs(dz)) continue;
      // Clip the ray running down from the obstruction to floor height.
      const u = Math.abs(dx) < 0.0001 ? 0.0001 : dx,
        v = Math.abs(dz) < 0.0001 ? 0.0001 : dz;
      const a = (x - halfX) / u,
        b = (x + halfX) / u,
        c = (z - halfZ) / v,
        e = (z + halfZ) / v;
      if (Math.max(0, Math.min(a, b), Math.min(c, e)) <= Math.min(1, Math.max(a, b), Math.max(c, e))) return true;
    }
    return false;
  }
  smoke(p: T.Vector3, s: number, low: boolean) {
    if (!this.still) this.smog.add(p, this.time, s, low);
  }
  light(p: T.Vector3, intensity: number, range: number) {
    if (intensity < 0.001) return;
    const o = (this.pool[this.lightCount] ??= { point: new T.Vector3(), intensity: 0, range: 0, weight: 0 });
    o.point.copy(p);
    o.intensity = intensity;
    o.range = range;
    o.weight = intensity / (4 + p.distanceToSquared(this.lens.center));
    this.lightCount++;
  }
  begin(dt: number, tick: number, still: boolean) {
    this.finish.still = still;
    this.still = still;
    if (!still) this.time += dt;
    const h = (this.hour = hoursOf(tick)),
      cloud = cloudOf(this.weather);
    const { sun, lamps } = lightAt(h, cloud);
    this.lamps = lamps;
    const night = (this.night = 1 - smooth(4.82, 6.12, h) + smooth(18.15, 20.61, h));
    const dusk = (this.dusk = (1 - night) * (1 - smooth(5.57, 8.41, h) + smooth(16.02, 18.9, h)) * cloud.shadows);
    const state = this.weather + this.season;
    if (state !== this.lastWeather) {
      this.lastWeather = state;
      this.skyColor
        .setHex(hazeOf(this.weather, this.season))
        .lerp(col('#ffffff'), this.weather === 'storm' ? 0.04 : 0.25);
    }
    const s = this.sun;
    const storm = this.weather === 'storm' ? 1 - night * 0.71 : 0;
    s.color.copy(col('#fff0cd')).lerp(col('#ffbf79'), dusk).lerp(col('#90b4ff'), night);
    s.intensity = mix(3.286 - 0.374 * dusk, 1.048, night) * cloud.shadows * clamp(sun.strength * 4, 0, 1);
    s.intensity *= 1 - storm * 0.66;
    this.sunVector.set(-sun.x, 1, -sun.y * 1.08).normalize();
    this.sky.color
      .copy(col('#d5ebff'))
      .lerp(col('#ffe1c4'), dusk)
      .lerp(col('#618ed9'), night)
      .multiply(this.skyColor);
    this.sky.groundColor.copy(col('#d2ad93')).lerp(col('#47467c'), night).multiply(this.skyColor);
    this.sky.intensity = mix(0.873, 0.844, night) + (0.978 - 0.94 * storm) * (1 - cloud.shadows);
    this.fill.intensity = mix(0.348, 0.213, night) * (1 - storm * 0.87);
    this.fill.color.copy(col('#ffedce')).lerp(col('#ffca7a'), dusk).lerp(col('#a7bfff'), night);
    this.fog.color
      .copy(col(this.lens.photo?.active && this.lens.photo.perspective ? '#91acb7' : '#cce5c7'))
      .lerp(col('#edc89c'), dusk)
      .lerp(col('#304776'), night)
      .multiply(this.skyColor);
    windowLight.opacity = clamp(0.08 + 0.94 * lamps + 0.17 * dusk, 0, 1);
    this.lightCount = 0;
  }
  draw() {
    const { lens, sun } = this;
    const w = Math.max(lens.span, lens.width / lens.scale);
    this.fog.near = DISTANCE + Math.max(5, lens.span * 0.19);
    // At street level the far treeline meets the panorama. Keep the
    // ridge visible through the haze until it meets the distant hills.
    const deep = lens.photo?.active && lens.photo.perspective;
    this.fog.far = DISTANCE + Math.max(deep ? 56 + 48 * cloudOf(this.weather).shadows : 37, lens.span * 2.45);
    const reach = clamp(Math.ceil((w * 0.75) / 5) * 5, 21, 158),
      s = sun.shadow;
    if (this.shadeSize !== reach) {
      Object.assign(s.camera, {
        left: -reach,
        right: reach,
        top: reach,
        bottom: -reach,
        near: 0.3,
        far: reach * 3.1 + 36,
      });
      s.camera.updateProjectionMatrix();
      s.normalBias = 0.011 + reach * 0.00061;
      s.bias = -(reach * 0.000541) / s.camera.far;
      this.shadeSize = reach;
    }
    sun.target.position.copy(lens.center);
    sun.position
      .copy(this.sunVector)
      .multiplyScalar(reach * 1.51 + 16)
      .add(sun.target.position);
    snapShadows(sun);
    const live = this.pool.slice(0, this.lightCount).sort((a, b) => b.weight - a.weight);
    this.lights.forEach((l, i) => {
      const o = live[i];
      if (o) {
        l.position.copy(o.point);
        l.distance = o.range;
        l.intensity = o.intensity;
      } else l.intensity = 0;
    });
    this.weatherField.draw(this, this.weather);
    this.smog.flush(lens.scale * this.renderer.getPixelRatio(), this.night);
    this.finish.perspective = !!this.lens.photo?.active && this.lens.photo.perspective;
    s.radius = !enabled('shadows') ? 0.001 : reach > 25 ? 2.317 : 2.863;
    this.finish.draw(
      this.renderer,
      this.scene,
      this.lens.camera,
      this.night,
      this.time,
      this.dusk,
      cloudOf(this.weather).shadows
    );
    this.ahead.step(this.renderer, this.lens.camera);
  }
}
