import * as T from 'three';
import { at, clamp, sites, walkY, type Point, type Place } from './landmarks.ts';
import type { Stage } from './stage.ts';
import type { Actors } from './people.ts';
import type { Resident } from './village.ts';
import { mat } from './art.ts';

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
  private residents: Resident[];
  private places: T.Mesh[] = [];
  private ray = new T.Raycaster();
  private subject = new T.Vector3();
  private target = new T.Vector3();
  private ring: T.Mesh;
  private dots: T.InstancedMesh;
  private full = true;
  private zoomLevel = 22;
  private look = homeAngle;
  private person: Resident | null = null;
  private place: Place | null = null;
  private inset = 0;
  following = false;
  moving = false;
  constructor(stage: Stage, actors: Actors, residents: Resident[]) {
    this.stage = stage;
    this.actors = actors;
    this.residents = residents;
    stage.set.root.traverse((o) => {
      if (!(o instanceof T.Mesh)) return;
      let p: T.Object3D | null = o;
      while (p && !p.userData.place) p = p.parent;
      if (p) {
        o.userData.hit = p.userData.place;
        this.places.push(o);
      }
    });
    const light = new T.MeshBasicMaterial({ color: '#ffdd68', side: T.DoubleSide, toneMapped: false });
    this.ring = new T.Mesh(new T.RingGeometry(0.621, 0.689, 48), light);
    this.ring.rotation.x = -Math.PI / 2;
    this.dots = new T.InstancedMesh(new T.SphereGeometry(0.067, 6, 4), light, 128);
    this.dots.frustumCulled = false;
    stage.scene.add(this.ring, this.dots);
    // Keep the followed villager visible even when a roof or tree is in front.
    mat.onBeforeCompile = (shader) => {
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
    mat.needsUpdate = true;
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
    this.place = place;
    this.full = false;
    this.following = !!person && !place;
    if (zoom) this.zoomLevel = place ? (this.narrow ? 17 : 13.9) : this.narrow ? 15.3 : 11.8;
    if (place) {
      const s = sites[place];
      this.aim(s.x, walkY(s.x, s.z) + focusHeight[place], s.z);
    }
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
    const pos = this.actors.actors[c.id].g.position;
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
    const hit = this.ray.intersectObjects(this.places, false).find((o) => o.object.visible);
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
  update(dt: number, still: boolean) {
    const stage = this.stage,
      c = this.person,
      actor = c ? this.actors.actors[c.id].g : null;
    const f = still ? 1 : 1 - Math.exp(-dt * 9.2);
    stage.yaw += (this.look - stage.yaw) * f;
    stage.span += (this.zoomLevel - stage.span) * f;
    if (actor && this.following) {
      const pos = actor.position;
      this.aim(pos.x, pos.y + (actor.visible ? 1.2 : 2.8), pos.z - (actor.visible ? 0 : 2.7));
    } else if (this.place) {
      const s = sites[this.place];
      this.aim(s.x, walkY(s.x, s.z) + focusHeight[this.place], s.z);
    }
    stage.center.lerp(this.target, f);
    this.moving =
      Math.abs(this.zoomLevel - stage.span) > 0.001 ||
      Math.abs(this.look - stage.yaw) > 0.0002 ||
      stage.center.distanceToSquared(this.target) > 0.00001;
    stage.cameraUpdate();
    const on = !!actor?.visible;
    this.ring.visible = on;
    if (actor && on) {
      this.ring.position.copy(actor.position);
      this.ring.position.y += 0.056;
      this.subject.copy(actor.position);
      this.subject.y += 1;
      this.subject.applyMatrix4(stage.camera.matrixWorldInverse);
    } else this.subject.set(0, 0, 10000);
    this.route(c);
  }
  private route(c: Resident | null) {
    const dots = this.dots;
    dots.count = 0;
    if (!c || !c.walk.length || !this.following) return;
    let p = c.at;
    const m = new T.Matrix4();
    for (const next of c.walk) {
      const dx = next.x - p.x,
        dz = next.z - p.z,
        n = Math.ceil(Math.hypot(dx, dz) / 0.458);
      for (let j = 1; j <= n && dots.count < 128; j++) {
        const x = p.x + (dx * j) / n,
          z = p.z + (dz * j) / n;
        if (Math.hypot(x - c.at.x, z - c.at.z) < 0.83) continue;
        m.makeTranslation(x, walkY(x, z) + 0.087, z);
        dots.setMatrixAt(dots.count++, m);
      }
      p = next;
    }
    dots.instanceMatrix.needsUpdate = true;
  }
}
