import { portraitLights, framePortrait, PortraitBuffer } from './portraitStudio';
import { Sculpt } from './sculpt';
import * as T from 'three';
import { appearance, figure, willowPortrait, type Model } from './figure';
import { group, release } from './art';
import { good } from './goods';

const side = 144;
/** Photograph just the head and shoulders using the same models, lights
 * independent of time of day. No extra WebGL context or canvas resize. */
export class Portraits {
  private images = new Map<string, string>();
  private studio = new T.Scene();
  private stand = new T.Group();
  private camera = new T.OrthographicCamera(-0.705, 0.705, 0.705, -0.705, 0.01, 14);
  private buffer: PortraitBuffer;
  constructor(renderer: T.WebGLRenderer) {
    this.studio.add(this.stand);
    portraitLights(this.studio);
    this.buffer = new PortraitBuffer(renderer, side);
  }
  photo(c: Model) {
    const key = appearance(c),
      last = this.images.get(key);
    if (last) return last;
    const { stand, studio, camera } = this;
    const index = willowPortrait(c),
      model = figure(stand, c);
    const shade = index === -1 ? [...c.name].reduce((n, k) => n + k.charCodeAt(0), 0) : index;
    framePortrait(studio, camera, shade, model.body, model.head);
    return this.snap(key, model.root);
  }
  product(item: string) {
    const key = 'item/' + item;
    const last = this.images.get(key);
    if (last) return last;
    const { stand, studio, camera } = this;
    const model = group(stand),
      a = new Sculpt();
    good(a, item, 0, 0, 0);
    a.mesh(model);
    const box = new T.Box3().setFromObject(model);
    const c = box.getCenter(new T.Vector3()),
      span = box.getSize(new T.Vector3());
    model.scale.setScalar(1.14 / Math.max(span.x, span.y, span.z));
    model.position.copy(c).multiplyScalar(-model.scale.x);
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    camera.position.set(1.49, 2.86, 4);
    camera.lookAt(0, 0, 0);
    studio.background = new T.Color('#ffe4ac');
    return this.snap(key, model);
  }
  private snap(key: string, model: T.Object3D) {
    let src: string;
    try {
      src = this.buffer.read(this.studio, this.camera);
    } finally {
      release(model);
    }
    if (this.images.size >= 120) this.images.delete(this.images.keys().next().value!);
    this.images.set(key, src);
    return src;
  }
}

// The join and account pages have no town scene. Use a single small,
// offscreen renderer there, and load it only if a portrait is requested.
let guestBook: Portraits | undefined;
export function preview(c: Model) {
  if (!guestBook) {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2', { alpha: true });
    if (!context) throw Error('WebGL 2 is unavailable');
    guestBook = new Portraits(new T.WebGLRenderer({ canvas, context }));
  }
  return guestBook.photo(c);
}
