import * as T from 'three';
import type { Actors } from './people.ts';
import type { Stage } from './stage.ts';

// Photograph the actual character models in a tiny portrait studio, once at startup.
export function portraits(stage: Stage, people: Actors) {
  const renderer = stage.renderer,
    studio = new T.Scene();
  const camera = new T.OrthographicCamera(-0.668, 0.668, 0.668, -0.668, 0.01, 12);
  const sun = new T.DirectionalLight(0xffedcc, 2.12);
  sun.position.set(-2, 3, 4);
  const rim = new T.DirectionalLight(0xffe69f, 2.32);
  rim.position.set(1, 2, -2);
  studio.add(new T.HemisphereLight(0xfff6e6, 0xffe1d1, 1.52), sun, rim);
  camera.position.set(0.83, 1.88, 4);
  camera.lookAt(0, 1.385, 0);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  renderer.setPixelRatio(1);
  renderer.setSize(160, 160, false);
  const images = people.actors.map(({ body, pole, sickle, face }, i) => {
    studio.background = new T.Color(['#77ba93', '#85b8d5', '#f8a567', '#e298ac', '#84c9c0'][i]);
    studio.attach(body);
    body.rotation.set(0, i % 2 ? -0.02 : 0.34, 0);
    body.position.set(0, i === 2 ? -0.075 : 0, 0);
    face.model.rotation.x = -0.103;
    pole.visible = sickle.visible = false;
    renderer.render(studio, camera);
    ctx.drawImage(renderer.domElement, 0, 0);
    people.actors[i].g.add(body);
    body.position.set(0, 0, 0);
    body.rotation.set(0, 0, 0);
    return canvas.toDataURL();
  });
  stage.resize();
  return images;
}
