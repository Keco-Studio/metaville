import type { Pilings } from './pilings';
import { surface } from './surface';
import type * as T from 'three';

/** Both waterways share the same wave train. Keep the ripples in world
 * space so orbiting the camera never drags the current along with it. */
export function current(shader: T.WebGLProgramParametersWithUniforms, coords: string, bank: string, posts: Pilings) {
  surface(shader, 'stream');
  shader.uniforms.pileMap = { value: posts.lookup };
  shader.uniforms.pileGrid = { value: posts.grid };
  shader.fragmentShader =
    `
    uniform highp sampler2D pileMap;
    uniform vec3 pileGrid;
    float ruffle=0.;
    // Incoming water splits around the timber. A glint hugs the wet
    // edge and little broken arcs travel downstream in its lee.
    float eddy(vec2 p, float t, float wave, float chop) {
      ivec2 at=ivec2(floor((p-pileGrid.xy)*pileGrid.z));
      float pixel=max(length(dFdx(p)),length(dFdy(p)));
      if(any(lessThan(at,ivec2(0)))||any(greaterThanEqual(at,textureSize(pileMap,0)))) return 0.;
      vec4 pile=texelFetch(pileMap,at,0);
      if(pile.z<=0.)return 0.;
      vec2 q=p-pile.xy;
      if(dot(q,q)>1.4)return 0.;
      vec2 sides=abs(q);
      float d=length(q);
      float edge=(pile.w<0.?max(sides.x,sides.y):d)-pile.z;
      float distanceOut=d-pile.z;
      float lee=smoothstep(-.06,.43,q.y);
      float heave=chop*.008+.013*sin(14.*q.x+17.3*q.y+3.7*t);
      float foam=1.-smoothstep(.009,.024+pixel*.57,abs(edge-.018+heave*.59));
      float angle=atan(q.y,q.x+.00001);
      float bead=.571+.429*sin(15.*angle+7.6*wave+t*1.51);
      float line=(distanceOut-.31*q.y+heave)*43.-t*5.8;
      float crests=sin(line+sin(6.*angle-1.72*t)*.61);
      float run=1.-smoothstep(0.,.342+.597*lee,distanceOut);
      run*=smoothstep(.009,.087,edge)*(1.-smoothstep(.385,.56,sides.x));
      float incoming=smoothstep(-.28,.034,-q.y)*smoothstep(.097,.322,distanceOut);
      float phase=.535+.465*sin(5.*angle+chop+wave+t*2.);
      float ripple=smoothstep(.712,1.,crests)*run;
      float clear=1.-smoothstep(.033,.143,pixel);
      ruffle=clamp(ruffle+clear*(run*.44*crests+.257*foam),-1.,1.);
      return clear*(foam*(.287+.493*bead)+ripple*phase*(.201+.12*incoming));
    }
    vec3 brook(vec3 water, vec2 p, float t, float bank) {
      vec2 q=p+vec2(.16*sin(2.3*p.y-t*.43)+.04*sin(7.2*p.x+t),-.27*t);
      float a=sin(8.73*q.y+2.6*sin(q.x*1.5+t*.37)+.53*cos(5.4*q.y+2.1*q.x));
      float b=cos(16.6*q.y+sin(6.74*q.x+.19*t)+1.2*sin(3.12*q.y-t*1.53));
      float c=sin(3.76*q.x+4.59*q.y+.81*cos(5.13*q.y-t*.66));
      ruffle=.51*a+.29*b+.2*c;
      float eddies=eddy(p,t,a,b);
      float edge=smoothstep(.3,.82,bank);
      water=mix(vec3(.009,.047,.051),vec3(.061,.171,.138),smoothstep(.059,.609,water.g));
      water*=1.+.074*ruffle+.09*c;
      vec2 s=mat2(.79,-.61,.61,.79)*q;
      vec3 nets=vec3(s.x*9.21,s.y*11.82,(s.y-s.x)*8.83)+vec3(t*.89,t*1.27,t*.46);
      nets+=sin(nets.yzx*1.21)*.71+.29*sin(nets.zxy*1.64);
      vec3 cell=abs(sin(nets*.5));
      float glimmer=pow(1.-max(.0,min(cell.x,min(cell.y,cell.z))),7.);
      // More floor light and a fine broken seam of foam at the shallows.
      float caustic=(.105+edge*.2)*glimmer*(.71+.29*a);
      float lip=1.-smoothstep(.004,.044,abs(bank-.85+b*.019+c*.028));
      float foam=lip*(.62+.38*c);
      float glint=smoothstep(.902,1.,a*b)*smoothstep(.06,.88,c);
      float flash=smoothstep(.72,.91,ruffle)*smoothstep(.26,.92,sin(5.04*p.x-3.3*p.y-t*.24));
      return water + vec3(.154,.225,.141)*caustic+vec3(.84,.897,.789)*(.32*foam+.443*glint+.27*flash+eddies);
    }
  ` +
    shader.fragmentShader
      .replace(
        '#include <alphatest_fragment>',
        `
      diffuseColor.rgb=brook(diffuseColor.rgb,${coords},.86*waveTime,${bank});
      #include <alphatest_fragment>
    `
      )
      // This frame buffer is private to Finish. Its unused alpha channel
      // identifies water and the moving wave slope, with no mask pass.
      .replace(
        '#include <dithering_fragment>',
        `
      #include <dithering_fragment>
      gl_FragColor.a=.234+.18*ruffle;
    `
      );
}
