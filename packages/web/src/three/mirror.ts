import * as T from 'three';
/** Rectangles over the actual river, as x,z,halfWidth,halfDepth. They
 * bound the second camera and let inland views skip a full scene draw. */
export class Mirror {
  readonly target = new T.WebGLRenderTarget(1, 1, { colorSpace: T.SRGBColorSpace });
  readonly camera = new T.OrthographicCamera();
  readonly lens = new T.PerspectiveCamera();
  private frustum = new T.Frustum();
  private patch = new T.Box3();
  readonly crop = new T.Vector4(0, 0, 0, 0);
  private view = new T.Matrix4();
  private shape = new T.Matrix4();
  private point = new T.Vector3();
  private radius = new T.Vector3();
  private leftEdge = new Float32Array(32);
  private rightEdge = new Float32Array(32);
  private skipped: T.Mesh[] = [];
  readonly water: number[] = [];
  height = 0;
  constructor() {
    this.target.texture.name = 'River reflection';
  }
  add(x: number, z: number, w: number, d: number) {
    this.water.push(x, z, w, d);
  }
  /** A right-handed camera below the mirror uses a reflected up vector
   * and a vertical flip. Use the river itself as its oblique near plane.
   * In this orthographic projection, world height increases linearly along
   * every reflected ray, so it is a valid, monotonic depth coordinate. */
  project(main: T.OrthographicCamera) {
    const e = this.view.multiplyMatrices(main.projectionMatrix, main.matrixWorldInverse).elements;
    const a = this.water;
    let left = 1,
      right = 0,
      top = 0,
      bottom = 1;
    this.leftEdge.fill(2);
    this.rightEdge.fill(-1);
    // Include ripples and maximum wind displacement, even in a close view.
    const dx = 0.003 + 0.284 / (main.right - main.left),
      dy = 0.003 + 0.284 / (main.top - main.bottom);
    for (let i = 0; i < a.length; i += 4) {
      const u = 0.5 + 0.5 * (e[0] * a[i] + e[4] * this.height + e[8] * a[i + 1] + e[12]);
      const v = 0.5 - 0.5 * (e[1] * a[i] + e[5] * this.height + e[9] * a[i + 1] + e[13]);
      const w = 0.5 * (Math.abs(e[0]) * a[i + 2] + Math.abs(e[8]) * a[i + 3]) + dx;
      const d = 0.5 * (Math.abs(e[1]) * a[i + 2] + Math.abs(e[9]) * a[i + 3]) + dy;
      if (u + w < 0 || u - w > 1 || v + d < 0 || v - d > 1) continue;
      for (let j = Math.max(0, Math.floor(32 * (v - d))); j < 32 && j <= 32 * (v + d); j++) {
        this.leftEdge[j] = Math.min(this.leftEdge[j], u - w);
        this.rightEdge[j] = Math.max(this.rightEdge[j], u + w);
      }
      left = Math.min(left, u - w);
      right = Math.max(right, u + w);
      bottom = Math.min(bottom, v - d);
      top = Math.max(top, v + d);
    }
    if (right <= left || top <= bottom) {
      this.crop.set(0, 0, 0, 0);
      return false;
    }
    left = Math.max(0, Math.floor(left * 12) / 12);
    bottom = Math.max(0, Math.floor(bottom * 12) / 12);
    const w = Math.min(1, Math.ceil(right * 12) / 12) - left,
      d = Math.min(1, Math.ceil(top * 12) / 12) - bottom;
    if (w <= 0 || d <= 0) {
      this.crop.set(0, 0, 0, 0);
      return false;
    }
    this.crop.set(left, bottom, 1 / w, 1 / d);
    const camera = this.camera;
    camera.position.copy(main.position);
    camera.position.y = 2 * this.height - camera.position.y;
    const q = main.quaternion;
    camera.quaternion.set(-q.x, q.y, -q.z, q.w);
    camera.updateMatrixWorld();
    const p = camera.projectionMatrix.copy(main.projectionMatrix).elements;
    p[0] /= w;
    p[5] /= d;
    p[12] = (p[12] + 1 - 2 * left) / w - 1;
    p[13] = (-p[13] + 1 - 2 * bottom) / d - 1;
    const m = camera.matrixWorld.elements;
    const k = 2 / 62;
    p[2] = k * m[1];
    p[6] = k * m[5];
    p[10] = k * m[9];
    p[14] = k * (m[13] - this.height - 0.006) - 1;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    // Keep the full-screen projection of the virtual image. The intervals
    // above follow the river, which can bend across the whole viewport.
    e[12] += 2 * this.height * e[4];
    e[13] += 2 * this.height * e[5];
    e[4] = -e[4];
    e[5] = -e[5];
    return true;
  }
  /** At street level the projected horizon can cross a single water
   * patch. Test the patch in world space and keep the uncropped image.
   * Replace the near clip condition z + w >= 0 with y >= river level.
   * The furthest frustum corner above the river maps to z = w. */
  projectLens(main: T.PerspectiveCamera) {
    this.crop.set(0, 0, 0, 0);
    if (main.position.y <= this.height) return false;
    this.frustum.setFromProjectionMatrix(this.view.multiplyMatrices(main.projectionMatrix, main.matrixWorldInverse));
    const a = this.water;
    for (let i = 0; i < a.length; i += 4) {
      this.patch.min.set(a[i] - a[i + 2], this.height - 0.08, a[i + 1] - a[i + 3]);
      this.patch.max.set(a[i] + a[i + 2], this.height + 0.08, a[i + 1] + a[i + 3]);
      if (!this.frustum.intersectsBox(this.patch)) continue;
      const camera = this.lens;
      camera.position.copy(main.position);
      camera.position.y = 2 * this.height - main.position.y;
      const q = main.quaternion;
      camera.quaternion.set(-q.x, q.y, -q.z, q.w);
      camera.updateMatrixWorld();
      const p = camera.projectionMatrix.copy(main.projectionMatrix).elements;
      const m = camera.matrixWorld.elements;
      const offset = m[13] - this.height - 0.006;
      const top = Math.abs(m[1]) / p[0] + Math.abs(m[5]) / p[5] - m[9] + offset / main.far;
      if (top <= 0.0001) return false;
      const k = 2 / top;
      p[2] = k * m[1];
      p[6] = k * m[5];
      p[10] = k * m[9] + 1;
      p[14] = k * offset;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      this.crop.set(0, 0, 1, 1);
      return true;
    }
    return false;
  }
  private cull = (node: T.Object3D) => {
    if (
      !(node instanceof T.Mesh) ||
      !node.frustumCulled ||
      node.children.length ||
      node instanceof T.InstancedMesh ||
      node instanceof T.SkinnedMesh
    )
      return;
    const geometry = node.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    const c = box.getCenter(this.point),
      r = box.getSize(this.radius);
    const m = this.shape.multiplyMatrices(this.view, node.matrixWorld).elements;
    const u = 0.5 + 0.5 * (m[0] * c.x + m[4] * c.y + m[8] * c.z + m[12]);
    const v = 0.5 - 0.5 * (m[1] * c.x + m[5] * c.y + m[9] * c.z + m[13]);
    const w = 0.25 * (Math.abs(m[0]) * r.x + Math.abs(m[4]) * r.y + Math.abs(m[8]) * r.z);
    const d = 0.25 * (Math.abs(m[1]) * r.x + Math.abs(m[5]) * r.y + Math.abs(m[9]) * r.z);
    for (let j = Math.max(0, Math.floor(32 * (v - d))); j < 32 && j <= 32 * (v + d); j++) {
      if (u + w >= this.leftEdge[j] && u - w <= this.rightEdge[j]) return;
    }
    this.skipped.push(node);
    node.visible = false;
  };
  draw(renderer: T.WebGLRenderer, scene: T.Scene, main: T.OrthographicCamera | T.PerspectiveCamera, size: T.Vector2) {
    const perspective = main instanceof T.PerspectiveCamera;
    if (!(perspective ? this.projectLens(main) : this.project(main))) return;
    const scale = Math.min(0.581, Math.sqrt(445000 / (size.x * size.y)));
    const t = this.target;
    t.setSize(Math.ceil(scale * size.x), Math.ceil(scale * size.y));
    const auto = renderer.shadowMap.autoUpdate;
    const update = scene.matrixWorldAutoUpdate;
    try {
      // Both cameras see exactly the same animated pose and the same sun map.
      renderer.shadowMap.autoUpdate = false;
      scene.matrixWorldAutoUpdate = false;
      if (!perspective) scene.traverseVisible(this.cull);
      renderer.setRenderTarget(t);
      renderer.render(scene, perspective ? this.lens : this.camera);
    } finally {
      for (const mesh of this.skipped) mesh.visible = true;
      this.skipped.length = 0;
      scene.matrixWorldAutoUpdate = update;
      renderer.shadowMap.autoUpdate = auto;
    }
  }
}
