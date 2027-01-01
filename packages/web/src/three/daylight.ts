import * as T from 'three';
import { fractal, noise, smoothBand } from './strata';

/** The environment is an equirectangular, scene-linear HDR panorama. Clouds,
 * two ridges and the solar aureole live in the same image that illuminates
 * surfaces and appears in glass and water. Generated once, entirely offline. */
const solarAltitude = 0.726;
let panorama: T.DataTexture | undefined;
export function radiance() {
  if (panorama) return panorama;
  const w = 1024,
    h = 512,
    pi = Math.PI;
  const pixels = new Uint16Array(w * h * 4);
  const store = T.DataUtils.toHalfFloat;
  const dir = solarAltitude,
    sy = Math.sin(dir),
    sz = Math.cos(dir);
  for (let i = 0; i < w; i++) {
    const az = ((i + 0.5) / w - 0.5) * 2 * pi,
      dx = Math.cos(az),
      dz = Math.sin(az);
    const distant = 0.017 + 0.237 * fractal(dx * 4.75 + 7, dz * 4.75 + 9);
    const hills = 0.005 + 0.094 * fractal(dx * 8 - 5, dz * 8 + 18) + 0.012 * noise(dx * 181, dz * 181);
    for (let j = 0; j < h; j++) {
      const el = ((j + 0.5) / h - 0.5) * pi,
        x = dx * Math.cos(el),
        y = Math.sin(el),
        z = dz * Math.cos(el);
      const dot = sy * y + sz * z;
      const haze = Math.pow(1 - Math.max(0, y), 4.35);
      let transmission = smoothBand(-0.012, 0.003, y - Math.max(hills, distant));
      const nearSun = Math.max(0, dot);
      let r = 0.132 + 1.052 * haze + 0.42 * nearSun ** 6,
        g = 0.342 + 0.863 * haze + 0.335 * nearSun ** 6,
        b = 0.724 + 0.491 * haze + 0.221 * nearSun ** 6;
      if (y > distant - 0.018) {
        const a = 2.77 / (0.08 + y),
          u = x * a + 33.9,
          v = z * a - 2.71;
        const density = fractal(u, v) + 0.14 * (fractal(3 * u, 3 * v) - 0.54);
        const cloud = smoothBand(0.429, 0.685, density) * smoothBand(0.013, 0.359, y);
        transmission *= 1 - 0.867 * cloud;
        const rim = fractal(u + 0.16, v + 0.101) - density;
        const shadow = 0.89 + Math.max(-0.45, Math.min(0.65, rim * 2.48)) + 0.367 * nearSun ** 11;
        const warmEdge = smoothBand(0.421, 0.544, density) * (1 - smoothBand(0.558, 0.597, density)) * 0.376;
        const lobe = nearSun ** 145;
        const light = (lobe * 3.1 + nearSun ** 780 * 6.54 + nearSun ** 12300 * 216) * (1 - 0.78 * cloud);
        r += (shadow + warmEdge - r) * cloud + light;
        g += (0.957 * shadow + 0.099 + 0.883 * warmEdge - g) * cloud + 0.893 * light;
        b += (0.91 * shadow + 0.196 + 0.71 * warmEdge - b) * cloud + 0.677 * light;
      }
      if (y < distant) {
        const distance = smoothBand(-0.019, 0.003, y - distant);
        const mist = 0.131 + 0.242 * smoothBand(-0.081, 0.018, y) + 0.252 * fractal(dx * 7, dz * 7 + y * 10);
        r += (mist * 0.675 - r) * (1 - distance);
        g += (mist * 0.852 - g) * (1 - distance);
        b += (mist - b) * (1 - distance);
      }
      if (y < hills) {
        const distance = smoothBand(-0.007, 0.002, y - hills);
        const fall = 0.039 + 0.131 * fractal(11 * dx + 5 * y, 11 * dz - y * 4) + 0.17 * smoothBand(-0.12, 0.06, y);
        r += (fall * 0.834 - r) * (1 - distance);
        g += (fall * 0.873 - g) * (1 - distance);
        b += (fall * 0.708 - b) * (1 - distance);
      }
      const k = (j * w + i) * 4;
      pixels[k] = store(r);
      pixels[k + 1] = store(g);
      pixels[k + 2] = store(b);
      // The PMREM uses RGB. In the visible sky alpha masks out the
      // stars, lunar disk and sun behind cloud banks and ridgelines.
      pixels[k + 3] = store(transmission);
    }
  }
  const t = new T.DataTexture(pixels, w, h, T.RGBAFormat, T.HalfFloatType);
  t.name = 'Upper valley • HDRI';
  t.mapping = T.EquirectangularReflectionMapping;
  t.wrapS = T.RepeatWrapping;
  t.colorSpace = T.LinearSRGBColorSpace;
  // The sky samples level zero. PMREM builds its own prefiltered levels.
  // Generating mipmaps on half-float images requires color-buffer support
  // even on devices that can sample the panorama with linear filtering.
  t.minFilter = t.magFilter = T.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return (panorama = t);
}

const light = new T.Vector3(),
  origin = new T.Vector3();
export const skyUniforms = {
  atmosphere: { value: new T.Vector4(0, 0, 1, 0) },
  sunward: { value: new T.Vector3(-0.546, 0.731, 0.411).normalize() },
  domeMap: { value: null as T.DataTexture | null },
};
export function setSky(night: number, dusk: number, clear: number, time: number, sun?: T.DirectionalLight) {
  skyUniforms.domeMap.value = radiance();
  skyUniforms.atmosphere.value.set(night, dusk, clear, time);
  if (sun)
    skyUniforms.sunward.value
      .subVectors(sun.getWorldPosition(light), sun.target.getWorldPosition(origin))
      .normalize();
}
// PMREM stores the solar lobe at a known altitude. Rotate the
// environment so a highlight on a wet roof follows the shadow caster.
export function orientSky(rotation: T.Euler, sun: T.Vector3) {
  const elevation = Math.atan2(sun.y, Math.hypot(sun.x, sun.z));
  return rotation.set(solarAltitude - elevation, Math.atan2(sun.x, sun.z), 0, 'YXZ');
}
export const skyCode = `
uniform sampler2D domeMap;
uniform vec3 sunward;
uniform vec4 atmosphere;
float starfield(vec2 uv){
 vec2 grid=uv*vec2(502.,251.);
 vec2 cell=floor(grid);
 vec3 seed=fract(cell.xyx*vec3(.1031,.11369,.13787));
 seed+=dot(seed,seed.yzx+19.19);
 vec3 hash=fract((seed.xxy+seed.yzz)*seed.zyx);
 float radius=length(fract(grid)-(.13+.74*hash.xy));
 return smoothstep(.885,.992,hash.z)*exp(-radius*radius*(178.-116.*hash.x));
}
vec3 mountainSky(vec3 dir){
 float dark=atmosphere.x,evening=atmosphere.y,clear=atmosphere.z;
 float altitude=max(.0,dir.y);
 // Fixed ridges and stars. Wind moves the upper clouds slowly.
 vec2 uv=vec2(atan(dir.z,dir.x)*.159154943,asin(clamp(dir.y,-1.,1.))*.318309886)+.5;
 vec2 drift=uv+vec2(.000293*atmosphere.w*smoothstep(.144,.54,altitude),0.);
 vec4 sky=textureLod(domeMap,drift,0.);
 float open=sky.a;
 float horizon=pow(1.-altitude,3.19);
 float distanceToSun=length(dir-sunward);
 float forward=clamp(dot(dir,sunward),.0,1.);
 // Retain the HDR clouds but move the solar core out of the source
 // panorama. The luminous disk is drawn below at full device resolution.
 vec3 background=mix(vec3(.119,.324,.754),vec3(1.132,1.183,1.126),horizon);
 vec3 layer=mix(vec3(.797,.921,.979),background,clamp(open*1.1,0.,1.));
 float oldSun=sin((drift.x-.5)*6.283185)*sqrt(max(0.,1.-dir.y*dir.y))*.747833+dir.y*.663879;
 vec3 daylight=mix(sky.rgb,layer,smoothstep(.928,.972,oldSun));
 vec3 cool=vec3(.71,.798,.88)*(.127+.575*smoothstep(-.45,.38,dir.y));
 daylight=mix(cool,daylight,clear);
 // The twilight band and cloud edges scatter the warmest light
 // towards the setting sun, cooling as the eye climbs to the zenith.
 vec3 blush=mix(vec3(.732,.396,.48),vec3(1.623,.541,.138),forward*forward);
 vec3 late=mix(vec3(.112,.137,.293),blush,pow(1.-altitude,2.47));
 late*=daylight*(.679+.853*(1.-open))+vec3(.171,.131,.123);
 vec3 night=daylight*mix(vec3(.039,.072,.169),vec3(.098,.147,.269),horizon);
 vec3 result=mix(mix(daylight,late,evening),night,smoothstep(.44,1.,dark));
 float sunset=(1.-smoothstep(.493,.702,dark))*clear;
 vec3 sunlight=mix(vec3(1.0,.921,.796),vec3(1.,.44,.129),evening);
 float solar=1.-smoothstep(.013,.015,distanceToSun);
 float aureole=pow(forward,24.)*.296+pow(forward,253.)*1.812+pow(forward,1941.)*3.415;
 result+=sunlight*(solar*16.8*open+aureole*(.175+.825*open))*sunset;
 float midnight=smoothstep(.794,.993,dark)*clear;
 if(midnight>.001){
   float moon=1.-smoothstep(.0161,.0178,distanceToSun);
   float halo=exp(-13.6*distanceToSun);
   float stars=starfield(uv)*smoothstep(.068,.38,altitude);
   result+=vec3(.61,.793,1.)*midnight*open*(1.61*moon+.327*halo+.72*stars);
 }
 return result;
}
`;
/** The town view extends the sky around its viewing direction. Photo
 * mode can also select a lens whose screen coordinates give exact rays. */
export function skyDome(scene: T.Scene) {
  const backdrop = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      depthTest: true,
      depthWrite: false,
      fog: false,
      uniforms: skyUniforms,
      vertexShader: `varying vec2 angular;
   void main(){
     // Undo the reflection camera's crop before sampling the dome. A
     // change in the visible stretch of river must not stretch the clouds.
     vec2 scale=vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
     if(projectionMatrix[2][3]<-.5)angular=36.*(position.xy+projectionMatrix[2].xy)/scale;
     else angular=(position.xy-projectionMatrix[3].xy)/scale;
     gl_Position=vec4(position.xy,1.,1.);
   }`,
      fragmentShader:
        skyCode +
        `
   varying vec2 angular;
   void main(){
    vec3 beam=normalize(vec3(angular,-36.));
    vec3 d=beam*mat3(viewMatrix);
    gl_FragColor=vec4(mountainSky(d),1.);
    #include <colorspace_fragment>
   }`,
    })
  );
  backdrop.name = 'Valley sky';
  backdrop.frustumCulled = false;
  backdrop.renderOrder = 39;
  scene.add(backdrop);
  return backdrop;
}

/** Translate eye and target together, parallel to the light's image
 * plane. A pan then shifts the whole shadow texture by integer texels. */
const offset = new T.Vector3();
export function snapShadows(sun: T.DirectionalLight) {
  const shadow = sun.shadow,
    reach = shadow.camera.right;
  sun.target.updateMatrixWorld();
  sun.updateMatrixWorld();
  shadow.updateMatrices(sun);
  const m = shadow.camera.matrixWorldInverse.elements,
    unit = (reach * 2) / shadow.mapSize.x;
  for (const axis of [0, 1]) {
    const delta = m[12 + axis] - Math.round(m[12 + axis] / unit) * unit;
    const adjust = offset.setFromMatrixColumn(shadow.camera.matrixWorld, axis).multiplyScalar(delta);
    sun.position.add(adjust);
    sun.target.position.add(adjust);
  }
}
