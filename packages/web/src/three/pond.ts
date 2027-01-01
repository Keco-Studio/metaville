import { trout } from './provisions';
import { sin, cos } from './sculpt';
import { paddler } from './waterbirds';
import * as T from 'three';
import { Art, group, pi, tau, between, type Vec, type Tint } from './art';

/** Shallow, notched pads and a second whorl of petals inside the first.
 * One mesh with the rest of the riverbank. */
export function lily(a: Art, x: number, y: number, z: number, r: number, leaf: Tint, flower = false) {
  const angle = x * 7.3 + z,
    yellow = between(leaf, '#c6dd6c', 0.295);
  const pad = (u: number, v: number, dy = 0): Vec => {
    const t = angle + u * (tau - 0.405),
      k = sin(t * 4 + angle);
    const d = r * v * (0.987 + 0.028 * sin(6 * t) + 0.031 * k - 0.153 * (Math.abs(u - 0.5) * 2) ** 17);
    return [
      x + d * sin(t),
      y + r * (0.025 + v * v * (0.059 * k + 0.04) + 0.035 * sin(2 * t) * v) + dy,
      z + d * cos(t),
    ];
  };
  // A cupped edge with a radial opening and lighter ribs.
  a.grid(
    24,
    4,
    (u, v, i, j) => [
      ...pad(u, 1 - v),
      j === 0 || i % 4 === 0 ? yellow : leaf,
      0.86 - 0.192 * v + 0.097 * cos(tau * u * 3),
    ],
    false
  );
  a.grid(24, 1, (u, v) => [...pad(u, 1, (v - 1) * 0.01), leaf, 0.44 + 0.331 * v], false);
  for (let j = 1; j <= 5; j++) {
    const u = j / 6;
    a.tri(
      pad(u - 0.012, 0.113, 0.002),
      pad(u, 0.89, 0.003),
      pad(u + 0.017, 0.114, 0.002),
      yellow,
      yellow,
      leaf,
      [0, 1, 0]
    );
  }
  if (!flower) return;
  const size = Math.min(0.166, 0.052 + r * 0.605);
  const pink = '#e55984',
    shell = '#fff3e1';
  for (let k = 0; k < 14; k++) {
    const t = (tau * (k % 7)) / 7 + (k > 6 ? 0.46 : 0) + angle,
      inner = k > 6;
    const light = between(pink, shell, inner ? 0.739 : 0.362);
    a.grid(
      4,
      5,
      (u, v) => {
        const p = u * 2 - 1,
          shape = Math.sin(v * pi) ** 0.611;
        const d = 0.074 + v * (inner ? 0.575 : 1.017) * (1 + 0.091 * cos(k * 4.161)),
          w = p * shape * (inner ? 0.229 : 0.358);
        const h = v * (inner ? 0.682 : 0.182) + v * v * 0.492 + shape * p * p * 0.129;
        return [
          x + size * (d * sin(t) + w * cos(t)),
          y + size * (0.05 + h),
          z + size * (d * cos(t) - w * sin(t)),
          v >= 0.8 ? shell : v > 0.2 ? light : pink,
          0.638 + 0.294 * v + 0.24 * p * p,
        ];
      },
      false
    );
  }
  a.grid(11, 4, (u, v) => {
    const d = 0.256 * size * cos((v * pi) / 2);
    return [
      x + d * sin(u * tau),
      y + size * (0.257 + 0.444 * sin((v * pi) / 2)),
      z + d * cos(u * tau),
      v > 0.49 ? '#ffd340' : '#ff912c',
    ];
  });
  for (let j = 0; j < 7; j++) {
    const t = (j * tau) / 7;
    a.beam(
      '#ffb828',
      [x, y + 0.419 * size, z],
      [x + 0.221 * size * sin(t), y + 0.774 * size, z + 0.221 * size * cos(t)],
      0.013,
      0.005,
      5
    );
  }
}

// Preserve the slope stored in the water alpha channel for Finish. A
// normal transparent blend punches holes in the reflection at the wake.
const throughWater = {
  blending: T.CustomBlending,
  blendSrc: T.SrcAlphaFactor,
  blendDst: T.OneMinusSrcAlphaFactor,
  blendSrcAlpha: T.ZeroFactor,
  blendDstAlpha: T.OneFactor,
  transparent: true,
  depthWrite: false,
  vertexColors: true,
} as const;
const crest = new T.MeshBasicMaterial({
  ...throughWater,
  opacity: 0.286,
  side: T.DoubleSide,
});
/** Two ribbon arcs break at the tail as the wake spreads. */
function bowWave(parent: T.Group) {
  const a = new Art();
  for (const sign of [-1, 1]) {
    function p(t: number, side: number): Vec {
      const width = (0.003 + 0.005 * Math.sin(t * pi) + 0.002 * sin(31 * t)) * side * (1 - t * t);
      const d = t * 2.812;
      return [
        sign * ((0.172 + width) * Math.sin(d) + 0.304 * t * t),
        0.017,
        (0.271 + width) * Math.cos(d) - t * 0.321,
      ];
    }
    for (let i = 0; i < 21; i++) {
      if (i === 14 || i === 17) continue;
      const l = i / 21,
        h = l + 1 / 21;
      a.quad(i < 8 ? '#c7cdc4' : '#8ea99f', p(l, -1), p(h, -1), p(h, 1), p(l, 1));
    }
  }
  const wave = a.mesh(parent, crest, false, false);
  return wave;
}

export function duck(parent: T.Group, index: number) {
  const root = group(parent),
    model = group(root),
    head = group(model, 0, 0.292, 0.191);
  const mother = index === 0;
  paddler(model, head, mother);
  const wake = bowWave(root);
  root.scale.setScalar(mother ? 1.037 : 0.617);
  return {
    root,
    swim(time: number, night: number) {
      const t = time + index * 1.545;
      const bob = Math.sin(t * 3.21);
      const dip = Math.pow(Math.max(0, Math.sin(0.657 * t - 1.845)), 10);
      model.position.y = 0.009 * bob - 0.023 * dip;
      model.rotation.set(0.053 * Math.sin(t * 2.1) + dip * 0.235, 0, 0.042 * bob);
      head.rotation.set(dip * 0.866 + 0.091 * Math.cos(t * 2), Math.sin(t * 0.89) * 0.439, 0.08 * Math.sin(t * 1.53));
      wake.scale.set(1 + 0.058 * bob, 1, 1 + 0.068 * Math.cos(t * 3.21));
      wake.visible = night < 0.962;
    },
  };
}

// Project the trout to the point where an underwater ray reaches the
// surface. The real thickness, travelling bend and spots remain visible
// through the planar reflection. In a photo each ray has its own angle.
export function shoal() {
  const clock = { value: 0 };
  const material = new T.MeshStandardMaterial({
    ...throughWater,
    opacity: 0.682,
    roughness: 0.54,
    metalness: 0.051,
    side: T.FrontSide,
  });
  material.onBeforeCompile = (s) => {
    s.uniforms.waterTime = clock;
    s.vertexShader =
      'uniform float waterTime; varying float lightNet;\n' +
      s.vertexShader.replace(
        '#include <project_vertex>',
        `
      // The head steers, the tail sweeps through a wider arc.
      float phase=waterTime*9.+modelMatrix[3].x*.613+modelMatrix[3].z*.237;
      float bend=smoothstep(-.114,.388,-position.z);
      transformed.x+=sin(phase+position.z*7.86)*(.005+.081*bend);
      vec3 swum=(modelMatrix*vec4(transformed,1.)).xyz;
      vec3 towardEye=projectionMatrix[2][3]<-.5 ? normalize(cameraPosition-swum)
        :vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z);
      vec2 net=swum.xz*vec2(22.,25.)+vec2(-waterTime,1.48*waterTime);
      vec2 waves=sin(net+1.31*sin(net.yx*.773));
      vec3 ray=refract(-towardEye,normalize(vec3(.042*waves.x,1.,.042*waves.y)),.75019);
      float waterLine=modelMatrix[3].y;
      float path=max(.045,.223-(swum.y-waterLine))/max(.51,-ray.y);
      swum.xz-=path*ray.xz;
      swum.y=waterLine+.012*(swum.y-waterLine);
      lightNet=.24*pow(1.-min(abs(waves.x),abs(waves.y)),4.)+.736-.348*path;
      vec4 mvPosition=viewMatrix*vec4(swum,1.);
      // The mirrored camera sees no underside of a submerged fish.
      if(towardEye.y<0.)mvPosition.z=1.;
      gl_Position=projectionMatrix*mvPosition;
    `
      );
    s.fragmentShader =
      'varying float lightNet;\n' +
      s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      outgoingLight=outgoingLight*vec3(.53,.928,.957)*lightNet+vec3(.003,.016,.022);
      #include <opaque_fragment>
    `
      );
  };
  return { material, clock };
}

const stream = shoal();
export function minnow(parent: T.Group, k: number) {
  const a = new Art();
  trout(a, 0, 0, 0, 1);
  const root = a.mesh(parent, stream.material, false, true);
  root.geometry.rotateX(pi / 2).rotateY(-pi / 2);
  root.scale.setScalar(0.79 + (k % 3) * 0.139);
  return (t: number, x: number, y: number, z: number, yaw: number) => {
    root.position.set(x, y, z);
    root.rotation.y = yaw + 0.054 * sin(t * 9 + k * 2.19);
    stream.clock.value = t;
  };
}
