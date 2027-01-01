import * as T from 'three';
import { VillageSet } from './set.ts';
import { landscape } from './land.ts';
import { houses } from './houses.ts';
import { nature } from './nature.ts';
import { col, windowLight } from './art.ts';
import { Finish } from './finish.ts';
import { atmosphere } from './atmosphere.ts';
export class Stage {
  scene = new T.Scene();
  set = new VillageSet();
  renderer: T.WebGLRenderer;
  camera = new T.OrthographicCamera(-17, 17, 11, -11, 0.2, 144);
  sun = new T.DirectionalLight(0xffebc7, 2.45);
  sky = new T.HemisphereLight(0xcce9ff, 0xe4b2c1, 1.71);
  center = new T.Vector3(-0.06, 1.63, -0.86);
  yaw = -0.205;
  pitch = 0.717;
  span = 22.35;
  width = 1;
  height = 1;
  elapsed = 0;
  finish = new Finish();
  constructor(canvas: HTMLCanvasElement) {
    const renderer = (this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    }));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    this.scene.background = new T.Color('#cae4cd');
    this.scene.fog = new T.Fog('#cce2c2', 55, 86);
    const s = this.sun;
    s.position.set(-12, 20, 11);
    s.castShadow = true;
    s.shadow.mapSize.set(2048, 2048);
    Object.assign(s.shadow.camera, { left: -22, right: 22, top: 21, bottom: -21, near: 1, far: 64 });
    s.shadow.camera.updateProjectionMatrix();
    s.shadow.bias = -0.00022;
    s.shadow.normalBias = 0.029;
    s.shadow.radius = 2.8;
    const v = this.set;
    this.scene.add(v.root, this.sky, s);
    landscape(v);
    houses(v);
    nature(v);
    atmosphere(v);
    v.paths.prepare();
    this.resize();
  }
  resize() {
    this.width = innerWidth;
    this.height = innerHeight;
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio, Math.sqrt(2980000 / (innerWidth * innerHeight))));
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
    this.sun.color.copy(col('#fff0d0')).lerp(col('#ffae68'), twilight).lerp(col('#88adff'), night);
    this.sun.intensity = (2.5 - 0.51 * twilight) * (1 - night) + 0.681 * night;
    this.sun.position.set(sunX * (1 - night) - 14 * night, 20 - twilight * 6.4, 11);
    this.sky.color.copy(col('#cdeaff')).lerp(col('#efaeb2'), twilight).lerp(col('#628cd9'), night);
    this.sky.groundColor.copy(col('#dfb4c9')).lerp(col('#3d427c'), night);
    this.sky.intensity = (1.735 - 0.112 * twilight) * (1 - night) + 1.025 * night;
    this.scene.fog!.color.copy(col('#cbe6ca')).lerp(col('#f6c5a0'), twilight).lerp(col('#2d4679'), night);
    windowLight.opacity = 0.085 + 0.915 * night + 0.24 * twilight;
    for (let o of v.fires)
      o.intensity =
        o.userData.power * (night + 0.11 * twilight) * (0.97 + 0.028 * Math.cos(this.elapsed * 6.2 + o.position.z));
    for (let o of v.lamps) o.material.opacity = 0.12 + night * 0.66 + 0.139 * twilight;
    for (let fn of v.animate) fn(this.elapsed, night);
    this.cameraUpdate();
    this.finish.draw(this.renderer, this.scene, this.camera, night);
  }
}
