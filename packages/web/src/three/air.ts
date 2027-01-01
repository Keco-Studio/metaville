import * as T from 'three';
import { seeded } from './space';

// The depth of the 3D scene is the end of the ray. Integrate only the
// lowest band of air. A roof or tree in the sun map blocks scattering
// behind it. Jitter the phase within the first step to avoid banding.
export const mist = `
 uniform int litCount;
 uniform vec4 lamplight[16];
 // The falloff of a suspended lantern is local. Integrate the length
 // of the viewing ray inside that volume, ending at the first surface.
 // Its own visible source can be behind a post or outside the picture.
 float lightInAir(vec3 point,vec3 towardsEye,float end){
   float sum=0.;
   for(int i=0;i<16;i++){
     if(i>=litCount)break;
     vec4 lamp=lamplight[i];
     vec3 delta=lamp.xyz-point;
     float reach=dot(delta,towardsEye);
     float space=max(0.,dot(delta,delta)-reach*reach);
     float radius2=.935+lamp.w*3.63;
     float inside=radius2-max(0.,space);
     if(inside<=0.)continue;
     float halfChord=sqrt(inside);
     float lengthInAir=max(0.,min(reach+halfChord,end)-max(0.,reach-halfChord));
     float attenuate=1./(1.+space*3.75);
     float energy=lamp.w*(.165+.835*attenuate);
     sum+=energy*lengthInAir*inside/(radius2*sqrt(radius2));
   }
   if(sum<=0.)return 0.;
   float breeze=sin(.8*point.x-.917*point.z+.593*lightTime);
   return min(1.,sum*(.773+.052*breeze));
 }
#ifdef VALLEY
 uniform highp sampler2DShadow sunMap;
 uniform mat4 shadowUV;
 float volume(vec3 point,float jitter,vec3 towardsEye,float end) {
  float high=clamp((13.-point.y)/max(.132,towardsEye.y),0.,48.);
  if(lensNear>0.){
    // The eye can be under the canopy. The sky and far hills lie
    // beyond our volume, so start within range of the subject.
    high=min(48.,end);
    point+=towardsEye*(end-high);
  }
  if(high<.001)return 0.;
  vec3 ds=towardsEye*high/15.;
  vec3 pos=point+ds*jitter;
  vec3 uv=(shadowUV*vec4(pos,1.)).xyz;
  vec3 stepUV=mat3(shadowUV)*ds;
  float scatter=0.;
  float energy=1.;
  for(int j=0;j<15;j++){
    float shade=texture(sunMap,vec3(uv.xy,uv.z-.0001));
    vec2 edge=abs(uv.xy-.5);
    shade=mix(shade,1.,smoothstep(.466,.493,max(edge.x,edge.y)));
    float density=clamp(1.-.078*pos.y,0.,1.);
    float drift=sin(dot(pos.xz,vec2(.43,.257))-lightTime*.157+.446*sin(.76*pos.x));
    density*=.776+.296*drift;
    scatter+=density*shade*energy;
    energy*=1.-density*.021;
    pos+=ds;
    uv+=stepUV;
  }
  return clamp(scatter*high/265.,0.,1.);
 }
#endif
`;
/** Motes of pollen stay fixed in world coordinates. The volume wraps
 * only outside the camera and stops moving when the game is paused. */
export class Pollen {
  private u = {
    fieldCentre: { value: new T.Vector3() },
    seasonLight: { value: new T.Vector4() },
    pointScale: { value: 1 },
  };
  readonly points: T.Points;
  constructor(scene: T.Scene) {
    const r = seeded(6157644),
      g = new T.BufferGeometry();
    const count = 1334,
      p = new Float32Array(3 * count);
    for (let i = 0; i < count; i++) {
      p[3 * i] = r() * 52;
      p[3 * i + 1] = r() * 7;
      p[3 * i + 2] = r() * 52;
    }
    g.setAttribute('position', new T.BufferAttribute(p, 3));
    const material = new T.ShaderMaterial({
      uniforms: this.u,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      vertexShader: `
      uniform vec4 seasonLight;
      uniform vec3 fieldCentre;
      uniform float pointScale;
      varying float power;
      void main(){
        float seed=position.x*21.733+position.y*3.664;
        float t=seasonLight.x;
        vec3 v=position;
        v.x+=.116*t+.638*sin(t*.715+seed)+.357*sin(v.z*.45+t*.497);
        v.y=.495+position.y+.486*sin(seed+t*.822);
        v.z+=.512*cos(seed*.31+t*.543)-.052*t;
        vec2 off=mod(v.xz-fieldCentre.xz+26.,52.)-26.;
        v.xz=off+fieldCentre.xz;
        gl_Position=projectionMatrix*viewMatrix*vec4(v,1.);
        float mote=.48+.51*fract(seed);
        float scale=projectionMatrix[2][3]<-.5?pointScale/max(gl_Position.w,.1):pointScale;
        gl_PointSize=clamp(mote*scale*.014,1.,6.);
        float edge=smoothstep(0.,6.,26.-max(abs(off.x),abs(off.y)));
        float flare=.358+.642*pow(max(0.,sin(seed+t*1.331)),3.);
        power=edge*flare*seasonLight.w*(1.-.981*seasonLight.y)*(.181+.35*seasonLight.z);
        power*=smoothstep(.0,28.,scale);
      }
    `,
      fragmentShader: `
     varying float power;
     void main(){
       vec2 d=gl_PointCoord*2.-1.;
       float core=max(0.,1.-dot(d,d));
       gl_FragColor=vec4(1.74,1.41,.889,core*power);
       #include <colorspace_fragment>
     }
    `,
    });
    this.points = new T.Points(g, material);
    this.points.frustumCulled = false;
    this.points.name = 'Windborne pollen';
    this.points.renderOrder = 7;
    scene.add(this.points);
  }
  update(centre: T.Vector3, scale: number, time: number, night: number, dusk: number, sun: number, still: boolean) {
    this.points.visible = !still && scale > 10 && night < 0.964 && sun > 0.04;
    this.u.pointScale.value = scale;
    this.u.fieldCentre.value.copy(centre);
    this.u.seasonLight.value.set(time, night, dusk, sun);
  }
}

// The same seamless height fields used on walls make wisps inside the
// chimney plumes. Advect one layer through the other as each puff rises.
export const wisp = `
 uniform sampler2D drift;
 float plume(vec2 co,vec3 origin) {
   vec2 uv=co*vec2(.257,.203)+origin.y*.061+origin.xz*vec2(.073,.107);
   vec2 warp=texture2D(drift,uv).ra-.5;
   float fold=texture2D(drift,co*.207+warp*.19-origin.xy*.084).r;
   vec2 p=co*(.969+.31*warp.y)+warp*.362;
   float edge=1.-smoothstep(.073,.963,length(p)+.14*(.6-fold));
   return max(0.,(.501+.63*warp.y+.587*fold+.431*warp.x)*edge);
 }`;
