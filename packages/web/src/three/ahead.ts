import * as T from 'three';

/** For how many frames a new town is left alone. */
const LATER = 30;
type Program = { program?: unknown; getUniforms(): unknown; isReady?(): boolean };

/** Shaders for what is not in the picture yet, as a tree that fades. Without this the first frame that needs one waits
 * for it. The driver works on them in the background, and each frame starts or takes over one of them at most. */
export class Ahead {
  private waiting: T.Mesh[] = [];
  private started: Program[] = [];
  private rest = 0;
  /** Just what shaders depend on: the lights, the fog and the sky, not the whole town. */
  private bench = new T.Scene();
  constructor(
    private scene: T.Scene,
    private target: T.WebGLRenderTarget,
    lights: T.Light[]
  ) {
    // They still belong to the town.
    this.bench.children = lights;
  }
  /** Nothing of this mesh is drawn or sent to the graphics card but the shader of its material. */
  add(mesh: T.Mesh) {
    this.waiting.push(mesh);
    this.rest = LATER;
  }
  /** It is not needed any more, as when another town is loaded. */
  drop(meshes: readonly T.Mesh[]) {
    this.waiting = this.waiting.filter((m) => !meshes.includes(m));
  }
  /** After a frame has been drawn, when everything else is known. */
  step(renderer: T.WebGLRenderer, camera: T.Camera) {
    if (!this.waiting.length && !this.started.length) return;
    if (this.rest-- > 0) return;
    // What has been thrown away meanwhile never gets ready.
    this.started = this.started.filter((p) => p.program);
    const ready = this.started.findIndex((p) => p.isReady?.() ?? true);
    if (ready >= 0) {
      this.started.splice(ready, 1)[0].getUniforms();
      return;
    }
    const mesh = this.waiting.shift();
    if (!mesh) return;
    const { bench, scene } = this,
      before = renderer.info.programs?.length ?? 0,
      last = renderer.getRenderTarget();
    bench.environment = scene.environment;
    bench.fog = scene.fog;
    // The same picture as the town is drawn to, or it would be another shader.
    renderer.setRenderTarget(this.target);
    try {
      renderer.compile(mesh, camera, bench);
    } finally {
      renderer.setRenderTarget(last);
    }
    this.started.push(...(renderer.info.programs ?? []).slice(before));
  }
}
