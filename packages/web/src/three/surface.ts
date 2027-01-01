import * as T from 'three';
import { disabledEffects, inShader } from './graphics';
import { maps, type Relief } from './strata';

type Medium = 'building' | 'leaf' | 'earth' | 'figure' | 'stream';
const kinds: Record<Medium, Relief> = {
  building: 'shale',
  leaf: 'weave',
  earth: 'soil',
  figure: 'weave',
  stream: 'water',
};

export function material(kind: Medium, parameters: T.MeshStandardMaterialParameters = {}) {
  const relief = maps(kinds[kind]);
  const m = new T.MeshStandardMaterial({
    normalMap: relief.normal,
    roughnessMap: relief.roughness,
    ...parameters,
  });
  m.onBeforeCompile = (shader) => surface(shader, kind);
  m.customProgramCacheKey = () => kind + ' ' + m.onBeforeCompile.toString();
  return m;
}

// Shared by both villages. A negative value keeps the gaze neutral
// for reduced motion, the roster portraits and still photographs.
export const gazeTime = { value: -1 };
const local = `
varying vec3 materialPoint;
#ifdef HUMAN
 varying vec4 finishData;
#endif
`;
// A single building draw can contain painted lime, metal fittings, glass
// and timber. The atlas reserves cell zero for material without a UV chart.
const grain = `
 vec2 chart=vec2(materialPoint.x+.47*materialPoint.z, materialPoint.y-.73*materialPoint.z);
 float reliefStrength=.76;
 float cloth=0., warmSkin=0.;
 #ifdef HUMAN
   cloth=clamp(finishData.z,0.,1.);
   warmSkin=smoothstep(.45,.89,finishData.a);
   float fur=1.-smoothstep(.013,.045,abs(finishData.a-.212));
   float straw=1.-smoothstep(.005,.03,abs(finishData.a-.09));
   float crust=1.-smoothstep(.007,.026,abs(finishData.a-.349));
   float linen=1.-smoothstep(.005,.03,abs(finishData.z-.74));
   vec2 clothUV=chart*vec2(6.677,7.763);
   clothUV=mat2(.802,.597,-.597,.802)*clothUV;
   chart=mix(chart*4.38,mix(clothUV,chart*vec2(4.01,9.815),straw),cloth);
   chart+=linen*.021*vec2(sin(chart.y*4.5),cos(chart.x*5.1));
   vec2 nap=vec2(.387*materialPoint.x+materialPoint.z,.893*materialPoint.y+.267*materialPoint.x);
   nap.y+=.014*sin(nap.x*15.+nap.y*27.);
   chart=mix(chart,nap*vec2(11.16,37.61),fur);
   chart=mix(chart,1.124*chart+vec2(.021*sin(chart.y*14.),.033*sin(chart.x*23.)),crust);
   reliefStrength=.187+.34*cloth-.094*warmSkin+.174*fur+.069*straw;
 #endif
 #ifdef EARTH
   chart=materialPoint.xz*.289;
   reliefStrength=.893;
 #endif
 #ifdef LEAF
   chart*=.93;
   reliefStrength=.391;
 #endif
 #ifdef STREAM
   chart=materialPoint.xz*.351+vec2(.007,-.031)*waveTime;
 #endif
 float woodMix=0.,pane=0.,stone=0.,slate=0.,plaster=0.;
 #ifdef BUILDING
  #ifdef USE_MAP
    vec2 uvCell=floor(vMapUv*5.);
    float id=uvCell.x+uvCell.y*4.;
    // Use the painted grain direction for planks and for sculpted shingles.
    woodMix=step(.5,id)*(1.-step(4.5,id));
    pane=step(13.5,id)*(1.-step(15.5,id));
    slate=step(4.5,id)*(1.-step(8.5,id));
    stone=step(8.5,id)*(1.-step(11.5,id));
    plaster=step(11.5,id)*(1.-step(12.5,id));
    // Keep the scale of grit constant across arches, bevels and sills.
    if(id>.5) chart=mix(vMapUv*vec2(5.,3.06),chart*2.944,stone);
  #endif
 #endif
 vec4 weathering=texture2D(roughnessMap,chart);
 vec3 grainNormal=texture2D(normalMap,chart).rgb*2.-1.;
 #ifdef HUMAN
   vec4 plain=texture2D(poreRoughness,chart);
   weathering=mix(plain,weathering,cloth);
   grainNormal=mix(texture2D(poreNormal,chart).rgb*2.-1.,grainNormal,cloth);
 #endif
 #ifdef BUILDING
   vec2 boardUV=chart*vec2(1.31,1.776);
   vec4 seasoning=texture2D(boardRoughness,boardUV);
   weathering=mix(weathering,seasoning,woodMix);
   grainNormal=mix(grainNormal,texture2D(boardNormal,boardUV).rgb*2.-1.,woodMix);
   reliefStrength=mix(.617+.136*stone+.118*woodMix,.055,pane);
 #endif
 if(!${inShader('grain')})weathering.ra=vec2(.5);
 float roughnessFactor=weathering.g;
 float metalnessFactor=0.;
 vec3 pigment=max(diffuseColor.rgb,vec3(0.));
 float lum=dot(pigment,vec3(.236,.664,.100));
 #ifdef BUILDING
  roughnessFactor=mix(roughnessFactor,.16+weathering.g*.09,pane);
  float patina=smoothstep(.52,.82,pigment.r)*(1.-smoothstep(.13,.28,pigment.b))*
               (1.-smoothstep(.23,.53,abs(pigment.g-.412)))*(1.-woodMix);
  metalnessFactor=.256*patina+.13*pane;
  float moss=smoothstep(.036,.18,pigment.g-max(pigment.r*.83,pigment.b));
  pigment=mix(pigment,vec3(lum)*vec3(.61,.83,.62),moss*.43);
  pigment*=.621+.387*weathering.r+.204*weathering.a;
  #ifdef USE_MAP
    // Projection in object space crosses the joins. Lichen forms patches
    // spanning several stones instead of repeating in each tile.
    vec2 exposureUV=mat2(.74,.672,-.672,.74)*vec2(materialPoint.x+.38*materialPoint.y, materialPoint.z+.53*materialPoint.y);
    vec4 rain=texture2D(roughnessMap,exposureUV*.132);
    float exposed=${inShader('grain')}?rain.r-.527+.563*(weathering.r-.496):0.;
    pigment*=1.+stone*(.254*(weathering.r-.472)+.077*(weathering.a-.51));
    float aged=slate+.576*stone+.38*plaster+.223*woodMix;
    pigment*=1.+(.462*aged)*exposed;
    float lichen=smoothstep(.066,.36,exposed)*aged;
    vec3 mossColour=vec3(.144,.152,.076)*(.616+.858*weathering.r);
    pigment=mix(pigment,mossColour,.572*lichen);
    roughnessFactor=clamp(roughnessFactor+slate*(.159*rain.g-.268)+.069*lichen,.128,.986);
  #endif
 #endif
 #ifdef EARTH
   float scrub=smoothstep(-.023,.08,pigment.g-pigment.r*.89);
   pigment=mix(pigment,vec3(lum)*vec3(.742,.792,.487),scrub*.395);
   pigment*=vec3(.882,.816,.758)*(.637+.536*weathering.r+.127*weathering.a);
   roughnessFactor=clamp(.23+weathering.g*.865,.52,.992);
   #ifdef PAVEMENT
    // Let grit partly bury the stones. The local tint crosses the joints
    // in wet patches and dies away around the grass at the edge.
    vec2 laneUV=materialPoint.xz*vec2(.206,.271);
    vec4 block=texture2D(paving,laneUV+.063*vec2(sin(laneUV.y*2.1),.634*sin(laneUV.x*3.2)));
    vec4 dirt=texture2D(roughnessMap,materialPoint.zx*.097);
    float wear=.62*dirt.r+.23*weathering.r+.15*block.a;
    float patches=frontage*smoothstep(.364,.622,wear);
    float face=block.b;
    vec3 oldStone=mix(vec3(.091,.086,.071),vec3(.384,.324,.229),block.a);
    vec3 joint=pigment*.476+vec3(.022,.011,.001);
    vec3 pavingColour=mix(joint,oldStone*(.693+.538*weathering.r+.187*face),face);
    pigment=mix(pigment,pavingColour,.871*patches);
    grainNormal.xy=grainNormal.xy*(1.-.421*patches)+(block.xy-.5)*1.917*patches;
    float smoothFace=face*patches;
    roughnessFactor=mix(roughnessFactor,.51+.267*weathering.g,smoothFace);
    float rain=soaked*(.491+.509*smoothstep(.34,.582,dirt.r))*(.596+.404*frontage);
    roughnessFactor=mix(roughnessFactor,.177+.201*weathering.g,rain);
    pigment*=1.-.337*rain;
   #endif
 #endif
 #ifdef LEAF
   pigment=mix(pigment,vec3(lum)*vec3(.693,.849,.545),.281);
   pigment*=.518+.328*weathering.r;
   roughnessFactor=clamp(.173+.634*weathering.g,.4,.94);
 #endif
 #ifdef HUMAN
  float polished=clamp(finishData.y,0.,1.);
  roughnessFactor=clamp(.75-.667*polished+.429*(weathering.g-.71)+cloth*.144,.135,.99);
  roughnessFactor=mix(roughnessFactor,.536+.40*(weathering.g-.803),warmSkin);
  metalnessFactor=smoothstep(.45,.82,finishData.x);
  reliefStrength*=1.-.811*polished;
  pigment*=1.+(.171+.131*cloth+.098*warmSkin+.447*fur)*(weathering.r-.5);
  // A baked crust is porous, flecked with flour and almost completely matte.
  roughnessFactor=mix(roughnessFactor,.902+.083*weathering.g,crust);
  reliefStrength+=.14*crust;
  pigment=mix(pigment,pigment*(.492+.884*weathering.r)+vec3(.22,.137,.069)*smoothstep(.69,.90,weathering.r),crust);
  // The convex shell itself gives the eye a moving reflection from
  // the sky. Pigment and radial fibres are under the cornea.
  if(finishData.x>.99){
    vec2 eye=materialPoint.xy*1000.;
    float side=sign(eye.x);
    eye.x-=side*(24.+25.*finishData.y);
    // The inner corners and the upper lid shade the sclera. These
    // stay put when the gaze turns under the eyelid.
    float corner=smoothstep(7.98,15.812,abs(eye.x));
    float foldShade=1.-.51*smoothstep(-1.8,4.9,eye.y)-.27*corner;
    float duct=smoothstep(9.71,15.2,-eye.x*side);
    // Brief changes of fixation have a quick onset and longer hold.
    // The eyelids and the corneal highlight stay on the curved shell.
    if(gazeTime>=0.){
      float clock=gazeTime+finishData.y*93.;
      float left=smoothstep(.05,.141,mod(clock,6.89))-smoothstep(.829,.97,mod(clock,6.89));
      float down=smoothstep(1.49,1.61,mod(clock,4.56))-smoothstep(2.068,2.183,mod(clock,4.56));
      eye+=vec2(1.362*left-.91*down+.236*sin(clock*2.3),1.159*down+.146*cos(clock*3.2));
    }
    vec2 p=(eye+vec2(.717*side+.163,-.225))/6.455;
    float r=length(p),angle=atan(p.y,p.x+.00001);
    float thread=sin(41.*angle+2.*sin(13.*angle)+3.1*r);
    float strand=sin(67.*angle+2.*thread-r*.71);
    float b=.429+.024*sin(angle*9.);
    vec3 ring=mix(pigment*vec3(1.25,.907,.688),pigment,smoothstep(.49,.714,r));
    ring*=.963-.444*p.y+.237*thread+.168*strand+.183*sin(18.*r+.714*thread);
    ring*=1.-.73*smoothstep(.756,.965,r);
    ring=mix(vec3(.003,.002,.002),ring,smoothstep(b-.054,b+.033,r));
    vec3 sclera=mix(vec3(.667,.615,.534),vec3(.45,.241,.195),corner);
    sclera=mix(sclera,vec3(.413,.172,.134),duct);
    pigment=mix(ring,sclera,smoothstep(.941,1.068,r))*max(.18,foldShade);
    metalnessFactor=0.;
    roughnessFactor=.155;
    reliefStrength=0.;
  }
 #endif
 #ifdef STREAM
   vec2 otherCoord=mat2(.83,.558,-.558,.83)*chart*1.671+vec2(.03,.061)*waveTime;
   grainNormal+=texture2D(normalMap,otherCoord).rgb*2.-1.;
   roughnessFactor=.096+weathering.g*.58;
   reliefStrength=.376;
 #endif
 if(!${inShader('roughness')})roughnessFactor=.747;
 float cavity=${inShader('occlusion')}?mix(1.,weathering.b,.788-.587*warmSkin):1.;
 diffuseColor.rgb=max(vec3(0.),pigment*cavity);
`;
const normals = `
 mat3 tangentSpace=getTangentFrame(-vViewPosition,normal,chart);
 #ifdef DOUBLE_SIDED
   tangentSpace[0]*=faceDirection;
   tangentSpace[1]*=faceDirection;
 #endif
 if(!${inShader('normals')})grainNormal=vec3(0.,0.,1.);
 grainNormal.xy*=normalScale*reliefStrength;
 vec3 bumped=tangentSpace*grainNormal;
 normal=dot(bumped,bumped)>.00001?normalize(bumped):vec3(0.,0.,1.);
`;

// A thin, backlit leaf transmits light in the direction of the source.
// Skin also has a broad forward-scattered lobe. A second screen-space
// diffusion pass resolves colour bleeding inside the skin silhouette.
const scattering = `
 #if defined(HUMAN) || defined(LEAF)
 if(${inShader('scatter')}){
   vec3 transmit=-normalize(directLight.direction+.421*geometryNormal);
   float forward=pow(max(0.,dot(transmit,geometryViewDir)),3.);
   float nl=dot(geometryNormal,directLight.direction);
   float wrap=max(0.,.407-abs(nl)*.55);
   vec3 irradiant=directLight.color*material.diffuseColor*RECIPROCAL_PI;
   #ifdef HUMAN
     vec3 scatter=vec3(.956,.457,.263)*warmSkin;
     float depth=.877+weathering.r*.281;
     reflectedLight.directDiffuse+=irradiant*scatter*depth*(.718*wrap+.443*forward);
   #else
     float transmission=(.413+.401*weathering.r)*(.166*wrap+.84*forward+.186*max(0.,-nl));
     reflectedLight.directDiffuse+=irradiant*vec3(1.24,1.,.66)*transmission;
   #endif
 }
 #endif
`;
const lights = T.ShaderChunk.lights_fragment_begin.replace(
  /RE_Direct\( directLight,[^;]+;/g,
  (s) => `if(directLight.visible){ ${s} ${scattering} }`
);

export function surface(shader: T.WebGLProgramParametersWithUniforms, kind: Medium = 'building') {
  const flag =
    '#define ' +
    { building: 'BUILDING', earth: 'EARTH', leaf: 'LEAF', figure: 'HUMAN', stream: 'STREAM' }[kind] +
    '\n';
  if (kind === 'figure') {
    const pores = maps('skin');
    shader.uniforms.gazeTime = gazeTime;
    shader.uniforms.poreNormal = { value: pores.normal };
    shader.uniforms.poreRoughness = { value: pores.roughness };
  }
  if (kind === 'building') {
    const wood = maps('timber');
    shader.uniforms.boardNormal = { value: wood.normal };
    shader.uniforms.boardRoughness = { value: wood.roughness };
  }
  shader.vertexShader =
    flag +
    local +
    (kind === 'figure' ? 'attribute vec4 finish;\n' : '') +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
   #include <begin_vertex>
   materialPoint=position;
   #ifdef HUMAN
    finishData=finish;
   #endif`
    );
  shader.uniforms.disabledEffects = disabledEffects;
  shader.fragmentShader =
    'uniform int disabledEffects;\n' +
    flag +
    local +
    (kind === 'figure' ? 'uniform float gazeTime; uniform sampler2D poreNormal,poreRoughness;\n' : '') +
    (kind === 'building' ? 'uniform sampler2D boardNormal,boardRoughness;\n' : '') +
    shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', grain)
      .replace('#include <metalnessmap_fragment>', '')
      .replace('#include <normal_fragment_maps>', normals)
      .replace('#include <lights_fragment_begin>', lights)
      .replace(
        '#include <dithering_fragment>',
        `
        #include <dithering_fragment>
        #if defined(HUMAN) && defined(OPAQUE)
        if(warmSkin>.17)gl_FragColor.a=.694;
        #endif`
      );
}
