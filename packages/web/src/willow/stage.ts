import { enabled } from '../three/graphics';
import { skyDome, snapShadows } from '../three/daylight';
import { foreground } from '../three/space';
import * as T from 'three';
import { river, half, smooth } from '../../../shared/src/willow/landmarks';
import { VillageSet } from './set';
import { landscape } from './land';
import { houses } from './houses';
import { nature } from './nature';
import { col, windowLight } from '../three/art';
import { Finish } from '../three/finish';
import { atmosphere } from './atmosphere';
export class Stage {
  scene = new T.Scene();
  set = new VillageSet();
  renderer: T.WebGLRenderer;
  camera = new T.OrthographicCamera(-17, 17, 11, -11, 0.2, 144);
  sun = new T.DirectionalLight(0xffebc7, 2.45);
  rim = new T.DirectionalLight('#fff3c3', 0.44);
  sky = new T.HemisphereLight(0xcce9ff, 0xe4b2c1, 1.71);
  center = new T.Vector3(-0.06, 1.63, -0.86);
  yaw = -0.205;
  pitch = 0.717;
  span = 22.35;
  width = 1;
  height = 1;
  elapsed = 0;
  finish = new Finish(52);
  constructor(canvas: HTMLCanvasElement) {
    const renderer = (this.renderer = new T.WebGLRenderer({
      canvas,
      // Finish resolves depth and antialiasing offscreen. The canvas
      // only receives a fullscreen pass.
      depth: false,
      powerPreference: 'high-performance',
      alpha: false,
    }));
    renderer.shadowMap.enabled = true;
    this.finish.sun = this.sun;
    this.finish.dome = skyDome(this.scene);
    renderer.shadowMap.type = T.PCFShadowMap;
    this.scene.fog = new T.Fog('#cce2c2', 56, 114);
    this.scene.background = this.scene.fog.color;
    const s = this.sun;
    s.position.set(-12, 20, 11);
    s.castShadow = true;
    s.shadow.mapSize.set(2048, 2048);
    Object.assign(s.shadow.camera, { left: -22, right: 22, top: 21, bottom: -21, near: 1, far: 150 });
    s.shadow.camera.updateProjectionMatrix();
    s.shadow.bias = -0.000084;
    s.shadow.normalBias = 0.029;
    const v = this.set;
    this.scene.add(v.root, this.sky, s, s.target, this.rim);
    this.rim.position.set(3, 3, 8);
    landscape(v);
    this.finish.mirror.height = 0.02;
    for (let z = -70; z <= 70; z += 1) this.finish.mirror.add(river(z), z, half(z) + 0.818, 0.575);
    houses(v);
    nature(v);
    atmosphere(v);
    this.resize();
  }
  resize() {
    this.width = innerWidth;
    this.height = innerHeight;
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio, Math.sqrt(2.7e6 / (innerWidth * innerHeight))));
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.cameraUpdate();
  }
  cameraUpdate() {
    const c = this.camera,
      m = this.span / 2,
      w = (m * this.width) / this.height;
    c.top = m;
    c.bottom = -m;
    c.left = -w;
    c.right = w;
    c.updateProjectionMatrix();
    const horiz = Math.cos(this.pitch);
    c.position
      .set(horiz * Math.sin(this.yaw), Math.sin(this.pitch), horiz * Math.cos(this.yaw))
      .multiplyScalar(52)
      .add(this.center);
    c.lookAt(this.center);
    c.updateMatrixWorld();
  }
  render(dt: number, night = 0, twilight = 0, sunX = -12) {
    this.elapsed += dt;
    const v = this.set;
    this.sun.color.copy(col('#ffebc5')).lerp(col('#ffae68'), twilight).lerp(col('#88adff'), night);
    this.sun.intensity = (3.62 - 0.32 * twilight) * (1 - night) + 0.853 * night;
    // A smaller shadow frustum keeps the saw teeth and wicker legible in
    // close-ups without a larger texture. Keep the light direction fixed
    // when panning. Snap the projection to whole shadow texels.
    const sun = this.sun,
      shadow = sun.shadow;
    const reach = Math.min(48, Math.max(11, Math.ceil(this.span * Math.max(1.38, this.width / this.height) * 0.61)));
    if (shadow.camera.right !== reach || shadow.camera.top !== reach) {
      Object.assign(shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, far: 150 });
      shadow.camera.updateProjectionMatrix();
      shadow.normalBias = 0.011 + reach * 0.0006;
      shadow.bias = -reach * 0.0000038;
    }
    shadow.radius = !enabled('shadows') ? 0.001 : reach > 18 ? 2.38 : 3.16;
    sun.target.position.copy(this.center);
    // Keep the setting sun on the same side of the river until its
    // disk has faded. Then give the moon the shared shadow camera.
    const lunar = smooth(0.665, 0.967, night),
      dayHeight = 17.2 - 13.4 * smooth(0, 0.563, night);
    sun.position
      .set(sunX * 1.3 * (1 - lunar) - 14 * lunar, dayHeight * (1 - lunar) + 17.2 * lunar, -7.4 + lunar * 11.7)
      .setLength(75)
      .add(this.center);
    snapShadows(sun);
    this.sky.color.copy(col('#cdeaff')).lerp(col('#efaeb2'), twilight).lerp(col('#628cd9'), night);
    this.sky.groundColor.copy(col('#c09b84')).lerp(col('#3d427c'), night);
    this.sky.intensity = (0.827 - 0.096 * twilight) * (1 - night) + 0.86 * night;
    this.scene.fog!.color.copy(col('#86a3ad')).lerp(col('#d5ac8b'), twilight).lerp(col('#243761'), night);
    this.rim.color.copy(col('#ffebd7')).lerp(col('#ffb063'), twilight).lerp(col('#95c5ff'), night);
    this.rim.intensity = 0.331 + 0.199 * twilight - 0.052 * night;
    windowLight.opacity = 0.085 + 0.915 * night + 0.24 * twilight;
    for (let o of v.fires)
      o.intensity =
        o.userData.power * (night + 0.11 * twilight) * (0.97 + 0.028 * Math.cos(this.elapsed * 6.2 + o.position.z));
    for (let o of v.lamps) o.material.opacity = 0.013 + night * 0.241 + 0.065 * twilight;
    const reachOut = foreground(this.span, this.pitch);
    const dx = Math.sin(this.yaw),
      dz = Math.cos(this.yaw);
    for (const { root, x, z, radius = 0 } of v.backdrop) {
      root.visible = (x - this.center.x) * dx + (z - this.center.z) * dz < reachOut + radius;
    }
    for (const fn of v.animate) fn(this.elapsed, night);
    this.cameraUpdate();
    this.finish.draw(this.renderer, this.scene, this.camera, night, this.elapsed, twilight);
  }
}
