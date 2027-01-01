import { portraitLights, framePortrait, PortraitBuffer } from '../three/portraitStudio';
import * as T from 'three';
import type { Actors } from './people';
import type { Stage } from './stage';

// Photograph the actual character models in a tiny portrait studio, once at startup.
export function portraits(stage: Stage, people: Actors) {
  const renderer = stage.renderer,
    studio = new T.Scene();
  const camera = new T.OrthographicCamera(-0.668, 0.668, 0.668, -0.668, 0.01, 12);
  portraitLights(studio);
  const buffer = new PortraitBuffer(renderer, 160);
  try {
    return people.actors.map(({ g, body, pole, face }, i) => {
      const position = body.position.clone(),
        rotation = body.quaternion.clone(),
        tilt = face.model.quaternion.clone(),
        fishing = pole.visible;
      try {
        studio.add(body);
        framePortrait(studio, camera, i, body, face.model);
        pole.visible = false;
        return buffer.read(studio, camera);
      } finally {
        g.add(body);
        body.position.copy(position);
        body.quaternion.copy(rotation);
        face.model.quaternion.copy(tilt);
        pole.visible = fishing;
      }
    });
  } finally {
    buffer.dispose();
  }
}
