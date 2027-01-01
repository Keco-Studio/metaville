import * as T from 'three';
import { seeded } from './space';

/** An oven and a campfire use the same turbulent fuel volume. The
 * kiln has a wide bed of coals, while the logs burn in a deeper pile.
 * The box only bounds the integration. No face of it is drawn. */
let fire: T.ShaderMaterial | undefined;
function firelight() {
  if (fire) return fire;
  const rand = seeded(452927),
    n = 32;
  const noise = new T.Data3DTexture(
    Uint8Array.from({ length: n * n * n * 4 }, () => 256 * rand()),
    n,
    n,
    n
  );
  noise.name = 'Hearth turbulence';
  noise.wrapS = noise.wrapT = noise.wrapR = T.RepeatWrapping;
  noise.magFilter = noise.minFilter = T.LinearFilter;
  noise.needsUpdate = true;
  fire = new T.ShaderMaterial({
    uniforms: { wind: { value: noise }, time: { value: 0 }, width: { value: 1 } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec3 entry,ray;
      void main(){
        vec4 here=modelViewMatrix*vec4(position,1.);
        entry=position+.5;
        // Transform the ray into units of the fire, including its depth.
        ray=inverse(mat3(modelViewMatrix))*(projectionMatrix[2][3]<-.5?here.xyz:vec3(0.,0.,-1.));
        gl_Position=projectionMatrix*here;
      }`,
    fragmentShader: `
      varying vec3 entry,ray;
      uniform highp sampler3D wind;
      uniform float time,width;
      void main(){
        vec3 d=normalize(ray);
        vec3 back=(step(vec3(0.),d)-entry)/mix(d,vec3(1.e-6),lessThan(abs(d),vec3(1.e-6)));
        float run=min(min(back.x,back.y),back.z);
        const int steps=22;
        float lengthStep=run/float(steps);
        vec3 p=entry+.5*d*lengthStep;
        float through=1.;
        vec3 light=vec3(0.);
        for(int i=0;i<steps;i++){
          float h=p.y;
          vec3 q=vec3(p.x*width,2.88*h-time*4.17,p.z*2.212);
          vec3 curl=texture(wind,q*vec3(.427,.669,.552)/32.).rgb-.5;
          q+=curl*(.963+2.18*h);
          q.x+=.298*sin(h*8.62-time*6.32+p.z*2.147)*h;
          vec3 n=texture(wind,q/32.).rgb;
          float fine=texture(wind,(q*2.37+vec3(.1,time*.784,.23))/32.).a;
          float field=.296*n.r+.345*curl.y+.147*n.g+.243*fine+.191*n.b;
          vec2 radial=p.xz-.5+curl.xz*vec2(.24,.37)*h;
          float rim=dot(radial*radial,vec2(1.53,1.84));
          float edge=min(min(p.x,1.-p.x),min(p.z,1.-p.z));
          float front=abs(n.b-.528+.269*curl.r);
          float fuel=field+.081-h*.764-rim+.169*exp(-front*front*83.);
          float density=smoothstep(.021,.137,fuel)*smoothstep(0.,.109,edge)*smoothstep(0.,.077,h)*(1.-smoothstep(.741,.998,h));
          float ember=smoothstep(.014,.522,fuel+.039*curl.x);
          vec3 red=vec3(1.,.051,.003),gold=vec3(2.36,.488,.025),white=vec3(3.594,2.832,.996);
          vec3 colour=mix(mix(red,gold,smoothstep(.08,.814,ember)),white,smoothstep(.716,1.,ember));
          // Accumulate emission front to back, leaving gaps for the
          // embers and the brickwork behind cooler wisps of flame.
          float alpha=1.-exp(-lengthStep*4.991*density*(.39+.923*ember));
          light+=colour*through*alpha;
          through*=1.-alpha;
          if(through<.017)break;
          p+=lengthStep*d;
        }
        if(through>.997)discard;
        gl_FragColor=vec4(light/(1.-through),1.-through);
        #include <colorspace_fragment>
      }`,
  });
  return fire;
}
export function flames(parent: T.Group, count: number, spread: number, depth: number) {
  const material = firelight();
  const flame = new T.Mesh(new T.BoxGeometry(), material);
  flame.scale.set(1.259 * spread, 1, 2.974 * depth);
  flame.name = 'Hearth';
  let now = 0;
  flame.onBeforeRender = () => {
    material.uniforms.time.value = now;
    material.uniforms.width.value = count;
    material.uniformsNeedUpdate = true;
  };
  parent.add(flame);
  return (time: number, height: number) => {
    now = time;
    flame.scale.y = 1.32 * height;
    flame.position.y = 0.533 * height;
  };
}
