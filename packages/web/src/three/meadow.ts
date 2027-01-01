import { material as natural, surface } from './surface';
import * as T from 'three';
import { setts } from './strata';
import { seeded } from './space';

/** Three monochrome paintings in one texture. The red channel holds grass
 * strokes, the green channel gravel and the blue channel broad washes.
 * The texture contains no lighting, so all the marks take the local tint. */
function groundSheet() {
  if (typeof document === 'undefined') return null;
  const side = 512,
    canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  const out = c.createImageData(side, side);
  const random = seeded(32445),
    tau = Math.PI * 2;
  for (let channel = 0; channel < 3; channel++) {
    c.fillStyle = '#808080';
    c.fillRect(0, 0, side, side);
    // Duplicate border strokes across the opposite edge before making mipmaps.
    const dot = (x: number, y: number, w: number, h: number, t: number) => {
      x = (x + side) % side;
      y = (y + side) % side;
      const radius = Math.max(w, h) + 1;
      const dx = x < radius ? side : x >= side - radius ? -side : 0;
      const dy = y < radius ? side : y >= side - radius ? -side : 0;
      const brush = (u: number, v: number) => {
        c.beginPath();
        c.ellipse(u, v, w, h, t, 0, tau);
        c.fill();
      };
      brush(x, y);
      if (dx) brush(x + dx, y);
      if (dy) brush(x, y + dy);
      if (dx && dy) brush(x + dx, y + dy);
    };
    const wash = channel === 2;
    for (let i = 0; i < (wash ? 345 : 1512); i++) {
      const angle = random() * tau,
        x = random() * side,
        y = random() * side;
      const length = (wash ? 14 : 4) + random() ** 2 * (wash ? 84 : 28);
      c.fillStyle = random() < 0.5 ? '#ffffff17' : '#00000017';
      for (let j = 0; j < 4; j++) {
        dot(x, y, length * (1 - 0.155 * j), length * (0.48 - 0.061 * j), angle);
      }
    }
    if (!wash)
      for (let i = 0; i < 2294; i++) {
        const x = random() * side,
          y = random() * side;
        if (channel === 0) {
          const base = 0.7 * Math.cos(x * 0.049 + y * 0.037) + random() * 1.23 - 0.61,
            n = (i % 4) + 1;
          const size = 2 + random() ** 2 * 5.79;
          for (let j = 0; j < n; j++) {
            const w = 0.52 + random() * 1.36,
              h = size * (0.59 + 0.41 * random()),
              t = base + (j - n * 0.5) * 0.422;
            const u = x + h * Math.sin(t),
              v = y - h * Math.cos(t);
            c.fillStyle = '#00000070';
            dot(u + 1, v + 1.6, w * 1.47, h, t);
            c.fillStyle = j % 2 ? '#ffffffa1' : '#ffffff76';
            dot(u, v, w, h, t);
          }
        } else {
          const size = 0.62 + random() ** 3 * 3.878,
            t = random() * tau;
          c.fillStyle = '#00000078';
          dot(x + 0.16 * size, y + 0.512 * size, size * 1.126, size * 0.69, t);
          c.fillStyle = i % 3 ? '#ffffff8f' : '#ffffff55';
          dot(x, y, size, size * 0.655, t);
        }
      }
    const data = c.getImageData(0, 0, side, side).data;
    for (let i = 0; i < data.length; i += 4) {
      out.data[i + channel] = data[i] + (random() - 0.5) * (wash ? 9 : 26);
      out.data[i + 3] = 255;
    }
  }
  c.putImageData(out, 0, 0);
  const map = new T.CanvasTexture(canvas);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}
const groundMap = groundSheet();

/** Position both passes in metres, outside the grid of plots and the camera.
 * The second pass is rotated and incommensurate with the first. */
export function groundGrain(shader: T.WebGLProgramParametersWithUniforms, rain = { value: 0 }) {
  shader.uniforms.paving = { value: setts() };
  shader.uniforms.soaked = rain;
  shader.uniforms.meadowGrain = { value: groundMap };
  shader.fragmentShader =
    `
    #define PAVEMENT
    uniform float soaked;
    uniform sampler2D meadowGrain,paving;
    float frontage=0.;
    vec3 pasture(vec3 base,vec2 p,float bare){
      frontage=smoothstep(.467,.972,bare);
      vec2 uv=p*.143;
      vec3 local=texture2D(meadowGrain,uv).rgb-.5;
      vec3 across=texture2D(meadowGrain,mat2(.574,.819,-.819,.574)*uv*1.643).rgb-.5;
      float tuft=.793*local.x+.362*across.x+.333*local.b+.109*across.b;
      float grit=.472*local.y+.227*across.y+.241*across.b+.068*local.b;
      float value=mix(tuft,grit,bare);
      return max(vec3(0.),base*(1.+value*mix(vec3(1.19,.904,.566),vec3(.823,.927,1.12),bare)));
    }
  ` + shader.fragmentShader;
}

export function valleyFloor() {
  const floor = natural('earth', { vertexColors: true });
  floor.onBeforeCompile = (shader) => {
    surface(shader, 'earth');
    const field = 'varying vec2 pastureXZ;\n';
    shader.vertexShader =
      field +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\npastureXZ=position.xz;');
    shader.fragmentShader =
      field +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      float path=smoothstep(-.042,.114,vColor.r-vColor.g);
      diffuseColor.rgb=pasture(diffuseColor.rgb,pastureXZ,path);
    `
      );
    groundGrain(shader);
  };
  return floor;
}
