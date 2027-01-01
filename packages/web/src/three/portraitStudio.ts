import * as T from 'three';
import { eyeLine } from './anatomy';

const backdrops = ['#565c4b', '#505956', '#655844', '#6d6855', '#525d5b', '#504f4a'];

/** Keep the Willowbrook roster, the guest book and Riverside portraits
 * at the same focal distance, including while daylight changes outside. */
export function portraitLights(room: T.Scene) {
  const window = new T.DirectionalLight(0xffebcf, 2.064),
    rim = new T.DirectionalLight(0xffdda9, 2.92);
  window.position.set(-3, 3.6, 5);
  rim.position.set(2, 1, -3);
  room.add(new T.HemisphereLight(0xe2ecff, 0xffd3b6, 1.122), window, rim);
}
export function framePortrait(
  room: T.Scene,
  camera: T.OrthographicCamera,
  index: number,
  body: T.Group,
  head: T.Group
) {
  camera.position.set(0.94, 2.149, 4);
  camera.lookAt(0, eyeLine - 0.036, 0);
  camera.zoom = (camera.top - camera.bottom) / 0.514;
  camera.updateProjectionMatrix();
  room.background = new T.Color(backdrops[index % backdrops.length]);
  body.position.set(0, 0, 0);
  body.rotation.set(0, index % 2 ? -0.259 : 0.722, 0);
  head.rotation.set(-0.077, index % 2 ? 0.186 : -0.137, 0);
}

/** Render heads and products with their own depth buffer. No resize or
 * readback of the fullscreen canvas, which only receives a composite. */
export class PortraitBuffer {
  private target: T.WebGLRenderTarget;
  private pixels: Uint8Array;
  private frame = document.createElement('canvas');
  constructor(
    private renderer: T.WebGLRenderer,
    private side: number
  ) {
    this.target = new T.WebGLRenderTarget(side, side, { samples: 4, colorSpace: T.SRGBColorSpace });
    this.pixels = new Uint8Array(side * side * 4);
    this.frame.width = this.frame.height = side;
  }
  dispose() {
    this.target.dispose();
  }
  read(studio: T.Scene, camera: T.Camera) {
    const { renderer, target, frame, pixels, side } = this;
    const prev = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(target);
      renderer.render(studio, camera);
      renderer.readRenderTargetPixels(target, 0, 0, side, side, pixels);
    } finally {
      renderer.setRenderTarget(prev);
    }
    const ctx = frame.getContext('2d')!,
      image = ctx.createImageData(side, side);
    const stride = side * 4;
    for (let row = 0; row < side; row++)
      image.data.set(pixels.subarray(row * stride, (row + 1) * stride), (side - row - 1) * stride);
    ctx.putImageData(image, 0, 0);
    return frame.toDataURL();
  }
}
