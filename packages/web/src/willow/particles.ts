import { wisp } from '../three/air';
import { maps } from '../three/strata';
import * as T from 'three';
import { enabled } from '../three/graphics';

/** One batch of soft quads per effect. Size is in world units so a mote
 * stays the same size beside a villager at any zoom or pixel density. */
export function particles(parent: T.Object3D, count: number, kind: 'smoke' | 'firefly' | 'spray' | 'spark') {
  const data = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(T.DynamicDrawUsage);
  const density = new T.InstancedBufferAttribute(new Float32Array(count), 1).setUsage(T.DynamicDrawUsage);
  const geometry = new T.InstancedBufferGeometry(),
    plane = new T.PlaneGeometry(1, 1);
  geometry.setAttribute('position', plane.getAttribute('position'));
  geometry.setIndex(plane.getIndex());
  geometry.setAttribute('mote', data);
  geometry.setAttribute('density', density);
  geometry.instanceCount = count;
  const material = new T.ShaderMaterial({
    uniforms: kind === 'smoke' ? { drift: { value: maps('soil').roughness } } : {},
    transparent: true,
    depthWrite: false,
    blending: kind === 'smoke' ? T.NormalBlending : T.AdditiveBlending,
    vertexShader: `
      attribute vec4 mote;
      attribute float density;
      varying vec2 vPoint;
      varying float vAlpha; varying vec3 origin;
      void main(){
        vec4 view=modelViewMatrix*vec4(mote.xyz,1.);
        view.xy+=position.xy*mote.w;
        vPoint=position.xy*2.;
        vAlpha=density;origin=mote.xyz;
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader:
      (kind === 'smoke' ? wisp : '') +
      `
      varying vec2 vPoint;
      varying float vAlpha; varying vec3 origin;
      void main(){
        float d=length(vPoint);
        if(d>=1.)discard;
        float fade=max(0.,1.-d);
        ${
          kind === 'smoke'
            ? `
          gl_FragColor=vec4(vec3(.721,.713,.681),vAlpha*plume(vPoint,origin));
        `
            : kind === 'spray'
              ? `
          gl_FragColor=vec4(vec3(.53,1.,.93),smoothstep(.02,.32,fade)*vAlpha);
        `
              : `
          ${
            kind === 'spark'
              ? `
          vec3 tint=vec3(1.27,.286,.031);
          // A hot grain leaves a short tail in the rising air.
          vec2 q=vec2(vPoint.x+.27*sin(origin.x*29.+origin.y*5.)*vPoint.y,vPoint.y*.329);
          float core=1.-smoothstep(.012,.068,length(q));
          `
              : `
          vec3 tint=vec3(1.,.672,.091);
          float core=1.-smoothstep(.042,.103,d);
          `
          }
          gl_FragColor=vec4(tint+vec3(1.,1.,.69)*core,(pow(fade,2.4)*.53+.47*core)*vAlpha);
        `
        }
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = kind;
  mesh.raycast = () => {};
  mesh.frustumCulled = false;
  parent.add(mesh);
  return {
    set(i: number, x: number, y: number, z: number, w: number, alpha: number) {
      data.setXYZW(i, x, y, z, w);
      density.setX(i, alpha);
    },
    draw(visible = true) {
      mesh.visible = visible && enabled('particles');
      if (mesh.visible) data.needsUpdate = density.needsUpdate = true;
    },
  };
}
