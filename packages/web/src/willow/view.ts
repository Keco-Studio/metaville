import { surface } from '../three/surface';
import * as T from 'three';
import type { PhotoMode } from '../three/photo';
import { WillowInn } from './inn';
import { Route } from '../three/route';
import { at, clamp, sites, smooth, mix, walkY, type Point, type Place } from '../../../shared/src/willow/landmarks';
import type { Stage } from './stage';
import type { Actors } from './people';
import { activity, type Resident } from '../../../shared/src/willow/village';
import { rustle } from '../three/leaves';
import { mat } from '../three/art';

const homeAngle = -0.205;
const focusHeight: Record<Place, number> = {
  field: 1.18,
  orchard: 1.49,
  mill: 2.85,
  market: 1.25,
  well: 1.11,
  jetty: 0.83,
  bakery: 2.32,
  inn: 3.13,
};
export type Hit = { person?: Resident; place?: Place; point: Point };
type Screen = { x: number; y: number };
export class View {
  stage: Stage;
  private actors: Actors;
  private inn: WillowInn;
  private residents: Resident[];
  private places: T.Mesh[] = [];
  private ray = new T.Raycaster();
  private subject = new T.Vector3();
  private target = new T.Vector3();
  private route: Route;
  private full = true;
  private zoomLevel = 22;
  private look = homeAngle;
  private person: Resident | null = null;
  private place: Place | null = null;
  private inset = 0;
  photo?: PhotoMode;
  portraitHead() {
    return this.following && this.person ? this.actors.actors[this.person.id].face.model : undefined;
  }
  photoFrame() {
    const { stage } = this;
    const center = stage.center.clone();
    if (this.inn.open) {
      center.copy(this.inn.root.position);
      center.y += this.inn.upstairs ? 3.18 : 1.18;
    } else if (this.following && this.person) {
      center.copy(this.actors.actors[this.person.id].g.position);
      center.y += 1.14;
    } else if (this.place) {
      const p = sites[this.place];
      center.set(p.x, walkY(p.x, p.z) + focusHeight[this.place], p.z);
    }
    return {
      center,
      yaw: stage.yaw,
      pitch: stage.pitch,
      span: stage.span,
      maxSpan: Math.max(stage.span, this.townSpan),
      minPitch: 0.145,
      ground: walkY,
      portraitLift: this.following && this.person && !this.inn.open ? 0.537 : 0,
      bounds: [-17, 18, -13, 13] as [number, number, number, number],
    };
  }
  following = false;
  moving = false;
  constructor(stage: Stage, actors: Actors, residents: Resident[]) {
    this.stage = stage;
    this.actors = actors;
    this.residents = residents;
    this.inn = new WillowInn(stage.set, actors);
    stage.set.root.traverse((o) => {
      if (!(o instanceof T.Mesh)) return;
      let p: T.Object3D | null = o;
      while (p && !p.userData.place) p = p.parent;
      if (p) {
        o.userData.hit = p.userData.place;
        this.places.push(o);
      }
    });
    this.route = new Route(stage.scene);
    // Keep the followed villager visible even when a roof or tree is in front.
    const clearView = (shader: T.WebGLProgramParametersWithUniforms) => {
      shader.uniforms.villager = { value: this.subject };
      shader.fragmentShader =
        'uniform vec3 villager;\n' +
        shader.fragmentShader.replace(
          '#include <clipping_planes_fragment>',
          `
        #include <clipping_planes_fragment>
        if (-vViewPosition.z > villager.z + 1.03) {
          float edge = length((vViewPosition.xy + villager.xy)*vec2(1.38,1.0));
          float dither = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
          if (edge < .99 + .075 * dither) discard;
        }`
        );
    };
    mat.onBeforeCompile = (shader) => {
      surface(shader);
      clearView(shader);
    };
    mat.needsUpdate = true;
    stage.set.foliage.alphaTest = 0.41;
    stage.set.foliage.onBeforeCompile = (shader) => {
      clearView(shader);
      rustle(shader, stage.set.breeze);
    };
    this.home();
    this.update(0.01, true);
  }
  get narrow() {
    const { width, height } = this.stage;
    return width <= 760 && !(height <= 520 && width > height);
  }
  private get townSpan() {
    const aspect = this.stage.width / this.stage.height;
    return Math.min(58 / aspect, clamp(Math.max(20.65, 35.76 / aspect), 20.65, this.narrow ? 28.8 : 30.1));
  }
  frame(person: Resident | null, place: Place | null, zoom = true) {
    this.person = person;
    this.inn.floor = null;
    this.place = place;
    this.full = false;
    this.following = !!person && !place;
    if (zoom) this.zoomLevel = place ? (this.narrow ? 17 : 13.9) : this.narrow ? 15.3 : 11.8;
    if (zoom && place === 'inn') this.zoomLevel = this.narrow ? 15.75 : 9.79;
    if (place) {
      const s = sites[place];
      this.aim(s.x, walkY(s.x, s.z) + focusHeight[place], s.z);
    }
  }
  activity(c: Resident) {
    return this.inn.motion.get(c) ?? activity(c);
  }
  sleeping(c: Resident) {
    return c.asleep && !this.inn.motion.has(c);
  }
  get upstairs() {
    return this.inn.floor ?? this.inn.upstairs;
  }
  switchFloor() {
    const up = !this.upstairs;
    this.frame(null, 'inn', this.place !== 'inn');
    this.inn.floor = up;
  }
  setPanel(height: number) {
    this.inset = height;
  }
  private aim(x: number, y: number, z: number) {
    const { span, yaw, pitch, height } = this.stage;
    const side = this.narrow ? 0 : (-span * Math.min(157, this.stage.width * 0.24)) / height;
    const fore = this.narrow ? (Math.max(0, this.inset * 0.5 - 32) * span) / height / Math.sin(pitch) : 0.019 * span;
    this.target.set(
      x + Math.cos(yaw) * side + Math.sin(yaw) * fore,
      y,
      z - Math.sin(yaw) * side + Math.cos(yaw) * fore
    );
  }
  home(person: Resident | null = null) {
    this.target.set(-0.06, 1.63, -0.86);
    this.zoomLevel = this.townSpan;
    this.look = homeAngle;
    this.following = false;
    this.full = true;
    this.person = person;
    this.place = null;
  }
  resize() {
    this.stage.resize();
    if (this.full) this.home(this.person);
  }
  project(x: number, y: number, z: number): Screen {
    const p = new T.Vector3(x, y, z).project(this.stage.camera);
    return { x: (p.x + 1) * 0.5 * this.stage.width, y: (1 - p.y) * 0.5 * this.stage.height };
  }
  head(c: Resident, above = 0.18) {
    const actor = this.actors.actors[c.id];
    if (actor.inside) {
      const pos = actor.face.model.getWorldPosition(new T.Vector3());
      return this.project(pos.x, pos.y + 0.458 + above * (c.asleep ? 0.38 : 1), pos.z);
    }
    const pos = actor.g.position;
    return this.project(pos.x, pos.y + 2.14 + above, pos.z);
  }
  pick(x: number, y: number, touch = false): Hit {
    const { width, height, camera, span } = this.stage;
    this.ray.setFromCamera(new T.Vector2((2 * x) / width - 1, 1 - (2 * y) / height), camera);
    const { origin, direction } = this.ray.ray;
    let level = 0.43,
      p = at(0, 0);
    for (let i = 0; i < 4; i++) {
      const d = (level - origin.y) / direction.y;
      p = at(origin.x + direction.x * d, origin.z + direction.z * d);
      level = walkY(p.x, p.z);
    }
    let person: Resident | undefined,
      best = Infinity;
    for (const c of this.residents) {
      const actor = this.actors.actors[c.id].g;
      if (!actor.visible) continue;
      const a = this.head(c, -1.05),
        r = height / span;
      const ds =
        ((x - a.x) / Math.max(touch ? 22 : 10, r * 0.56)) ** 2 +
        ((y - a.y) / Math.max(touch ? 24 : 14, r * 0.966)) ** 2;
      if (ds < 1 && ds < best) {
        best = ds;
        person = c;
      }
    }
    if (person) return { person, point: p };
    const hit = this.ray.intersectObjects(this.places, false).find(({ object }) => {
      for (let p: T.Object3D | null = object; p; p = p.parent) if (!p.visible) return false;
      return true;
    });
    const place: Place | undefined = hit?.object.userData.hit;
    return { place, point: p };
  }
  vector(x: number, y: number): Point {
    const a = this.stage.yaw;
    return at(x * Math.cos(a) + y * Math.sin(a), -x * Math.sin(a) + y * Math.cos(a));
  }
  pan(dx: number, dy: number) {
    const { height, pitch } = this.stage;
    const offset = this.vector(dx, dy / Math.sin(pitch)),
      scale = this.zoomLevel / height;
    this.release();
    this.target.x -= offset.x * scale;
    this.target.z -= offset.z * scale;
    this.bound();
  }
  release() {
    this.following = false;
    this.place = null;
    this.full = false;
  }
  turn(amount: number) {
    this.look += amount;
    this.full = false;
  }
  zoom(factor: number, x?: number, y?: number) {
    const { width, height, pitch } = this.stage;
    const next = clamp(this.zoomLevel * factor, 5.7, Math.max(this.townSpan, Math.min(34, (height * 57) / width)));
    if (x !== undefined && y !== undefined && !this.following && !this.place) {
      const a = this.vector(x - width * 0.5, (y - height * 0.5) / Math.sin(pitch));
      this.target.x += (a.x * (this.zoomLevel - next)) / height;
      this.target.z += (a.z * (this.zoomLevel - next)) / height;
      this.bound();
    }
    this.full = false;
    this.zoomLevel = next;
  }
  private bound() {
    this.target.x = clamp(this.target.x, -17, 18);
    this.target.z = clamp(this.target.z, -13, 13);
  }
  private detail() {
    const stage = this.stage;
    const pixels = (stage.height * stage.renderer.getPixelRatio()) / stage.span;
    for (const person of this.actors.actors) person.detail(pixels);
  }
  update(dt: number, still: boolean) {
    const stage = this.stage,
      c = this.person,
      actor = c ? this.actors.actors[c.id].g : null;
    const photo = this.photo;
    stage.finish.perspective = !!photo?.active && photo.perspective;
    if (photo?.active) {
      this.moving = photo.update(dt, still);
      stage.camera.near = photo.near(52, 0.2);
      stage.center.copy(photo.center);
      stage.pitch = photo.angle;
      stage.yaw = photo.yaw;
      stage.span = photo.span;
      this.detail();
      this.inn.update(
        stage.yaw,
        !photo.scenic && this.following ? c : null,
        !photo.scenic && this.place === 'inn',
        still
      );
      this.route.show(null);
      this.subject.set(0, 0, 10000);
      stage.cameraUpdate();
      return;
    }
    const f = still ? 1 : 1 - Math.exp(-dt * 9.2);
    stage.camera.near = 0.2;
    stage.pitch = Math.max(0.125, stage.pitch);
    stage.pitch += (0.717 - stage.pitch) * f;
    // Take the short way back after a full turn of the photo camera.
    stage.yaw += Math.round((this.look - stage.yaw) / (2 * Math.PI)) * 2 * Math.PI;
    stage.yaw += (this.look - stage.yaw) * f;
    stage.span += (this.zoomLevel - stage.span) * f;
    this.detail();
    this.inn.update(stage.yaw, this.following ? c : null, this.place === 'inn', still);
    if (this.inn.open) {
      const pos = this.inn.root.position;
      const h = pos.y + (this.inn.upstairs ? 3.18 : 1.18);
      if (actor && c && this.following) {
        // Keep a room in frame while it fits. At hand level or on a
        // phone, lead the eye along the guest's actual path.
        const clearWidth = stage.width - (this.narrow ? 0 : 324);
        const follow = smooth(10.31, 4.05, (stage.span * clearWidth) / stage.height);
        const bed = this.sleeping(c);
        const p = actor.position;
        this.aim(mix(pos.x, p.x, follow), mix(h, p.y + (bed ? 0.45 : 1.066), follow), mix(pos.z, p.z, follow));
      } else this.aim(pos.x, h, pos.z);
    } else if (actor && this.following) {
      const pos = actor.position;
      this.aim(pos.x, pos.y + (actor.visible ? 1.2 : 2.8), pos.z - (actor.visible ? 0 : 2.7));
    } else if (this.place) {
      const s = sites[this.place];
      this.aim(s.x, walkY(s.x, s.z) + focusHeight[this.place], s.z);
    }
    stage.center.lerp(this.target, f);
    this.moving =
      Math.abs(stage.pitch - 0.717) > 0.0001 ||
      Math.abs(this.zoomLevel - stage.span) > 0.001 ||
      Math.abs(this.look - stage.yaw) > 0.0002 ||
      stage.center.distanceToSquared(this.target) > 0.00001;
    stage.cameraUpdate();
    const on = !!actor?.visible && !(c && this.actors.actors[c.id].inside);
    this.route.show(actor && on ? actor.position : null);
    if (actor && on) {
      this.subject.copy(actor.position);
      this.subject.y += 1;
      this.subject.applyMatrix4(stage.camera.matrixWorldInverse);
    } else this.subject.set(0, 0, 10000);
    if (c && this.following) this.route.path(actor && on ? actor.position : c.at, c.walk, walkY);
  }
}
