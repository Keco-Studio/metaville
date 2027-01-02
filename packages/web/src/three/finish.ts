import { Shutter, motionFilter, sceneDepth } from './shutter';
import { photoFov, frameDistance } from './space';
import { disabledEffects, enabled, inShader } from './graphics';
import { gazeTime } from './surface';
import { mist, Pollen } from './air';
import { Mirror } from './mirror';
import * as T from 'three';
import { radiance, setSky, orientSky, skyUniforms } from './daylight';

// A small, fixed spiral in world units shades
// creases where objects meet, independent of the camera's zoom or rotation.
const vertex = `
  varying vec2 coord;
  void main(){
    coord=uv;
    gl_Position=vec4(position.xy,0.,1.);
  }
`;
const common = `
  uniform int disabledEffects;
  varying vec2 coord;
  uniform sampler2D image;
  uniform highp sampler2D depth;
  uniform vec2 resolution;
  uniform float span;
  uniform float night;
  ${sceneDepth}
  uniform vec3 towardsEye;
  uniform vec3 eye;
  uniform float focus;
  uniform float wide;
  float z(vec2 p){return linearZ(texture2D(depth,p).x);}
  uniform sampler2D shade;
  uniform sampler2D halo;
  uniform mat4 viewToWorld;
  float widthAt(float here){
    return lensNear>0.?span*(here+lensNear)/(focus+lensNear):span;
  }
  // Recover clip w from linear depth so the inverse projection yields
  // world positions directly, including for oblique perspective rays.
  vec3 surfaceAt(vec2 p,float here){
    float w=lensNear>0.?here+lensNear:1.;
    float farZ=lensNear>0.?rangeZ+lensNear:1.;
    return (viewToWorld*vec4((2.*p-1.)*w,2.*here*farZ/rangeZ-w,w)).xyz;
  }
  uniform float lightTime;
  uniform float sun;
  uniform float dusk;
`;
const ambient =
  common +
  mist +
  `
  void main(){
    float here=z(coord);
    float unit=widthAt(here)/resolution.y;
    vec2 pixel=1./resolution;
    vec2 forward=vec2(z(coord+vec2(pixel.x,0.)),z(coord+vec2(0.,pixel.y)))-here;
    vec2 back=here-vec2(z(coord-vec2(pixel.x,0.)),z(coord-vec2(0.,pixel.y)));
    vec3 normal=normalize(vec3(mix(back,forward,step(abs(forward),abs(back))),unit));
    if(normal.z<.13)normal=vec3(0.,0.,1.);
    float spin=6.283*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
    vec2 dir=vec2(cos(spin),sin(spin));
    float occ=0.;
    if(${inShader('occlusion')})for(int i=0;i<14;i++) {
      float r=(.5+float(i))/14.;
      float len=unit+.54*r*r;
      vec2 delta=dir*len;
      float dz=here-z(coord+delta/unit*pixel);
      vec3 adjacent=vec3(delta,dz);
      float d=length(adjacent);
      float weight=1.-smoothstep(.16,.95,d);
      occ+=max(0.,dot(normal,adjacent)-.011-unit*.32)/max(.0001,d)*weight;
      dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
    }
    // Project broad patches of moving sunlight into the landscape. Both
    // sides of a road keep the same light while following a villager.
    vec3 at=surfaceAt(coord,here);
    vec2 p=at.xz+at.y*vec2(.51,-.23)+lightTime*vec2(-.341,.097);
    float cloud=sin(p.y*.46+sin(p.x*.32))+.87*sin(.65+p.x*.397+p.y*.177)
               +.28*cos(p.y*1.16-.36*p.x)+.12*sin(p.x*2.1+p.y*1.44);
    float openSky=smoothstep(-1.38,.57,cloud);
    float travel=lensNear>0.?length(eye-at):rangeZ;
    vec3 ray=lensNear>0.?(eye-at)/travel:towardsEye;
    float lanterns=${inShader('volume')}?lightInAir(at,ray,travel):0.;
    float shaft=0.;
    #ifdef VALLEY
      if(${inShader('volume')})shaft=volume(at,spin*.15915494,ray,travel);
    #endif
    gl_FragColor=vec4(min(.684,occ*.191),openSky,lanterns,shaft);
  }
`;
// Filter the brightest strokes at a quarter of the screen dimensions.
// Lights stay warm at night without softening the ink on the models.
const highlights =
  common +
  `
  void main(){
    vec3 light=vec3(0.);
    for(int j=0;j<4;j++){
      for(int i=0;i<4;i++){
        vec2 p=coord+(vec2(float(i),float(j))-1.5)*1.525/resolution;
        vec3 tap=min(vec3(1.31),texture2D(image,p).rgb);
        float intensity=max(tap.r,max(tap.g,tap.b));
        light+=tap*smoothstep(mix(.665,.386,night),mix(.99,.806,night),intensity);
      }
    }
    gl_FragColor=vec4(light/16.,1.);
  }
`;
// Resolve at full resolution. Filter the contact shadows separately to avoid
// blurring painted textures and the fine lines on the villagers' faces.
const fragment =
  common +
  motionFilter +
  `
  vec3 diffusion(vec3 skin,float here,vec2 pixel){
    float radius=min(12.,.034*resolution.y/widthAt(here));
    if(radius<.84)return skin;
    vec3 sum=skin,weight=vec3(1.);
    vec2 v=vec2(.397,.917);
    for(int k=0;k<12;k++){
      float r=(float(k)+.39)/12.;
      vec2 q=coord+v*radius*r*pixel;
      vec4 neighbour=textureLod(image,q,0.);
      float accept=(1.-smoothstep(.032,.106,abs(here-z(q))))*(1.-smoothstep(.039,.093,abs(neighbour.a-.694)));
      vec3 w=accept*exp(-r*r*vec3(2.46,7.82,19.6));
      sum+=neighbour.rgb*w;
      weight+=w;
      v=mat2(-.73737,.67549,-.67549,-.73737)*v;
    }
    return mix(skin,sum/weight,vec3(.773,.562,.443));
  }
  vec3 grade(vec3 inputLight){
    vec3 light=max(vec3(0.),inputLight);
    float luma=dot(light,vec3(.23,.683,.087));
    float warm=smoothstep(.052,.571,luma);
    float day=1.-night;
    // A cool toe, warm middle values and a neutral rolloff for bright skies.
    vec3 lows=mix(vec3(.39,.67,.86),vec3(.596,.813,1.08),night);
    vec3 highs=vec3(1.025,.999,.962)+dusk*vec3(.109,-.014,-.075);
    light*=mix(mix(lows,vec3(.973,1.,1.08),.596),highs,warm);
    vec3 muted=mix(vec3(luma),light,.894+.052*dusk);
    vec3 x=muted*(.948+.069*night);
    vec3 lifted=x*(x*1.883+.184)/(x*(x*1.859+.559)+.1298);
    vec3 tone=mix(x,lifted,.56);
    vec3 shoulder=max(vec3(.0),tone-.579);
    tone=clamp(tone,.0,.579)+.421*(1.-exp(-shoulder/.421));
    vec2 p=coord-.5;
    tone*=1.-.329*dot(p,p);
    return tone+vec3(.002,.003,.0046)*(.53+.47*day);
  }
  uniform vec4 mirrorCrop;
  uniform sampler2D reflection;
  uniform float elevation;
  vec3 reflectWater(vec3 base,vec3 world,float ripple){
    vec2 q=world.xz;
    float t=lightTime*.815;
    vec2 slope=vec2(sin(q.x*7.32+t*.91+cos(7.*q.y-t)),cos(13.72*q.y-1.43*t+1.13*sin(q.x*5.95+.834*t)));
    slope=.19*slope+vec2(.74,1.03)*ripple+.11*sin(q.yx*vec2(29.,42.)+t);
    vec2 uv=vec2(coord.x,1.-coord.y)+slope*vec2(resolution.y/resolution.x,1.)*.115/max(span,3.);
    vec2 lookup=(uv-mirrorCrop.xy)*mirrorCrop.zw;
    vec3 reflected=texture2D(reflection,clamp(lookup,.001,.999)).rgb;
    float angle=lensNear>0.?normalize(eye-world).y:elevation;
    float grazing=pow(1.-clamp(angle-.134*slope.y,0.,1.),3.);
    float fresnel=mix(.198,.851,grazing);
    fresnel+=.129*ripple+.176*night*max(reflected.r-.13,0.);
    vec3 mirror=reflected*vec3(.766,.853,.844)+vec3(.002,.012,.011)*(1.-night);
    return mix(base,mirror,clamp(fresnel,0.,.937));
  }
  void main(){
    float here=z(coord);
    vec2 pixel=1./resolution;
    vec4 lighting=texture2D(shade,coord);
    vec4 filtered=lighting*.442;
    float w=.442;
    for(int i=0;i<4;i++){
      vec2 off=vec2(mod(float(i),2.),floor(float(i)/2.))*2.-1.;
      vec2 q=coord+off*pixel*1.38;
      float tap=.14*(1.-smoothstep(.064,.24,abs(z(q)-here)));
      filtered+=tap*texture2D(shade,q);
      w+=tap;
    }
    lighting=filtered/w;
    float shadeHere=lighting.r;
    vec4 sampleHere=texture2D(image,coord);
    vec3 src=sampleHere.rgb;
    if(${inShader('scatter')}&&abs(sampleHere.a-.694)<.046)src=diffusion(src,here,pixel);
    vec3 world=surfaceAt(coord,here);
    if(sampleHere.a<.51 && mirrorCrop.z>0.) src=reflectWater(src,world,(sampleHere.a-.234)/.18);
    src=motionBlur(src,world,here);
    float defocus=smoothstep(5.4,14.,abs(here-focus)) * (1.-wide*smoothstep(25.,52.,span));
    vec3 blur=vec3(0.);
    vec3 haloLight=texture2D(halo,coord).rgb*.18;
    vec2 spread=pixel*clamp(1.52*resolution.y/span,26.,125.)*.1;
    for(int i=0;i<7;i++){
      vec2 v=vec2(cos(.89759*float(i)),sin(.89759*float(i)));
      haloLight+=.117*texture2D(halo,coord+spread*v).rgb;
      blur+=texture2D(image,coord+pixel*v*(.7+1.12*defocus)*min(1.6,resolution.y/870.)).rgb;
    }
    blur*=1./7.;
    vec3 color=mix(src,blur,.58*defocus);
    color*=1.-vec3(1.02,.981,.945)*shadeHere*(1.-.816*smoothstep(.38,.93,src.r));
    float dazzle=lighting.g;
    if(lensNear>0.&&here>=rangeZ-.012)dazzle=.687;
    color*=mix(vec3(1.),mix(vec3(.691,.752,.914),vec3(1.158,1.109,1.),dazzle),sun);
    float haze=smoothstep(.8,13.,here-focus);
    float density=lighting.a;
    vec3 fog=mix(vec3(.481,.56,.575),vec3(.038,.073,.121),night);
    float beam=(.061+.23*dusk)*sun+.013*night;
    float falloff=mix(.228,1.,haze);
    vec3 tint=mix(vec3(1.,.922,.711),vec3(1.,.527,.192),dusk);
    color=mix(color,fog,(.039+.059*(1.-sun))*haze);
    color+=tint*density*beam*falloff;
    color+=lighting.b*(.059+.126*night+.047*dusk)*vec3(1.,.46,.13);
    color+=haloLight*(.074+.297*night+.078*dusk)*vec3(1.,.876,.664);
    gl_FragColor=vec4(${inShader('grade')}?grade(color):color,1.);
    #include <colorspace_fragment>
  }
`;
// At portrait distance an entire village used to be as sharp as the
// nearest face. Resolve light, reflection and shadow together before
// defocusing. Reject foreground taps so a bright hat never grows a halo.
const portrait =
  common +
  `
  uniform sampler2D resolved;
  void main() {
    float here=z(coord);
    float inFocus=max(1.084,.297*span);
    float distanceFromSubject=max(0.,abs(here-focus)-inFocus);
    float aperture=1.-smoothstep(3.2,7.4,span);
    float radius=aperture*min(1.,.254*distanceFromSubject)*resolution.y*.0116;
    vec3 subject=textureLod(resolved,coord,0.).rgb;
    if(radius>.43) {
      float mip=log2(max(1.,radius*.287));
      float weight=mix(1.,.14,smoothstep(1.,5.,radius));
      vec3 light=subject*weight;
      float spread=clamp(here-focus-inFocus,0.,1./.254);
      vec2 v=vec2(.985,.172);
      for(int i=0;i<18;i++){
        float r=sqrt((float(i)+.94)/18.);
        vec2 q=coord+v*r*radius/resolution;
        // A nearer branch can cover a distant patch of sky when its blur
        // disc reaches this pixel. Keep the in-focus silhouette protected.
        float limit=min(here,focus+inFocus+r*spread);
        float difference=limit-z(q);
        float w=1.-smoothstep(.21,.80,difference);
        // Guard the whole mip footprint. A single high-contrast
        // foreground pixel would otherwise bleed through at the edge.
        vec2 edge=vec2(exp2(mip)*.762)/resolution;
        float nearest=min(min(z(q+edge),z(q-edge)),min(z(q+vec2(-edge.x,edge.y)),z(q+vec2(edge.x,-edge.y))));
        float level=mip*(1.-smoothstep(.2,.65,limit-nearest));
        light+=textureLod(resolved,q,level).rgb*w;
        weight+=w;
        v=mat2(-.73737,.67549,-.67549,-.73737)*v;
      }
      subject=mix(subject,light/weight,smoothstep(.43,1.98,radius));
    }
    gl_FragColor=vec4(subject,1.);
    #include <colorspace_fragment>
  }
`;
export class Finish {
  sun?: T.DirectionalLight;
  dome?: T.Object3D;
  readonly mirror = new Mirror();
  perspective = false;
  private readonly street = new T.PerspectiveCamera(photoFov, 1, 0.07, 155);
  still = false;
  private dust?: Pollen;
  private shadows: T.ShaderMaterial;
  private camera = new T.Camera();
  private scene = new T.Scene();
  private aoScene = new T.Scene();
  private focusScene = new T.Scene();
  private lit = new T.WebGLRenderTarget(1, 1, {
    depthBuffer: false,
    colorSpace: T.SRGBColorSpace,
    minFilter: T.LinearMipmapLinearFilter,
    generateMipmaps: true,
  });
  private lightScene = new T.Scene();
  private glow = new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
  private shade = new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
  private size = new T.Vector2();
  private prepared = false;
  /** What the town is drawn to. */
  readonly target = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
    colorSpace: T.SRGBColorSpace,
    samples: 4,
  });
  private shutter = new Shutter();
  private opts = {
    disabledEffects,
    ...this.shutter.inputs,
    sunMap: { value: null as T.DepthTexture | null },
    shadowUV: { value: new T.Matrix4() },
    towardsEye: { value: new T.Vector3() },
    eye: { value: new T.Vector3() },
    lensNear: { value: 0 },
    litCount: { value: 0 },
    lamplight: { value: new Float32Array(16 * 4) },
    resolution: { value: this.size },
    span: { value: 1 },
    night: { value: 0 },
    rangeZ: { value: 1 },
    mirrorCrop: { value: this.mirror.crop },
    reflection: { value: this.mirror.target.texture },
    elevation: { value: 0 },
    focus: { value: 0 },
    wide: { value: 0 },
    image: { value: this.target.texture },
    resolved: { value: this.lit.texture },
    depth: { value: this.target.depthTexture },
    shade: { value: this.shade.texture },
    halo: { value: this.glow.texture },
    viewToWorld: { value: new T.Matrix4() },
    lightTime: { value: 0 },
    sun: { value: 1 },
    dusk: { value: 0 },
  };
  constructor(
    private distance: number,
    softenOverview = false
  ) {
    // A full town can zoom much further out than the village diorama.
    this.opts.wide.value = softenOverview ? 1 : 0;
    const screen = new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        uniforms: this.opts,
        depthTest: false,
        depthWrite: false,
      })
    );
    screen.frustumCulled = false;
    this.scene.add(screen);
    const lens = new T.Mesh(
      screen.geometry,
      new T.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: portrait,
        uniforms: this.opts,
        depthTest: false,
        depthWrite: false,
      })
    );
    lens.frustumCulled = false;
    this.focusScene.add(lens);
    const shadows = new T.Mesh(
      screen.geometry,
      new T.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: ambient,
        uniforms: this.opts,
        depthTest: false,
        depthWrite: false,
      })
    );
    this.shadows = shadows.material;
    shadows.frustumCulled = false;
    this.aoScene.add(shadows);
    const bright = new T.Mesh(
      screen.geometry,
      new T.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: highlights,
        uniforms: this.opts,
        depthTest: false,
        depthWrite: false,
      })
    );
    bright.frustumCulled = false;
    this.lightScene.add(bright);
  }
  private gather = (source: T.Object3D) => {
    if (!(source instanceof T.PointLight) || source.userData.concealed || source.intensity < 0.061) return;
    const { litCount, lamplight } = this.opts;
    const k = litCount.value * 4;
    if (k >= lamplight.value.length) return;
    const p = source.matrixWorld.elements;
    lamplight.value[k] = p[12];
    lamplight.value[k + 1] = p[13];
    lamplight.value[k + 2] = p[14];
    lamplight.value[k + 3] = Math.min(1.0, source.intensity * 0.144);
    litCount.value++;
  };
  draw(
    renderer: T.WebGLRenderer,
    scene: T.Scene,
    camera: T.OrthographicCamera,
    night: number,
    time = 0,
    dusk = 0,
    cloud = 1
  ) {
    const span = camera.top - camera.bottom;
    if (!this.perspective) {
      this.render(renderer, scene, camera, night, time, dusk, cloud, span, this.distance);
      return;
    }
    // Match the existing frame exactly on the focal plane. Dollying
    // along the same axis preserves the point chosen by drag and zoom.
    const lens = this.street;
    lens.aspect = (camera.right - camera.left) / span;
    const distance = frameDistance(span);
    lens.near = Math.max(0.07, 0.0021 * distance, camera.near > 1 ? distance + camera.near - this.distance : 0);
    lens.far = distance + 96;
    lens.position
      .setFromMatrixColumn(camera.matrixWorld, 2)
      .multiplyScalar(distance - this.distance)
      .add(camera.position);
    lens.quaternion.copy(camera.quaternion);
    lens.updateProjectionMatrix();
    lens.updateMatrixWorld();
    const fog = scene.fog instanceof T.Fog ? scene.fog : undefined;
    const near = fog?.near ?? 0,
      far = fog?.far ?? 0;
    if (fog) {
      fog.near = near + distance - this.distance;
      fog.far = far + distance - this.distance;
    }
    try {
      this.render(renderer, scene, lens, night, time, dusk, cloud, span, distance);
    } finally {
      if (fog) {
        fog.near = near;
        fog.far = far;
      }
    }
  }
  private render(
    renderer: T.WebGLRenderer,
    scene: T.Scene,
    camera: T.OrthographicCamera | T.PerspectiveCamera,
    night: number,
    time: number,
    dusk: number,
    cloud: number,
    span: number,
    distance: number
  ) {
    if (!this.prepared) {
      this.prepared = true;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (renderer.extensions.has('EXT_color_buffer_float')) {
        this.target.texture.type = T.HalfFloatType;
        this.target.texture.colorSpace = T.LinearSRGBColorSpace;
        // Preserve the HDR values in the lamps and sky even if the device
        // cannot multisample floating-point colour attachments.
        const counts: Int32Array | null = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES);
        if (!counts?.includes(4)) this.target.samples = 0;
      }
    }
    gazeTime.value = this.still ? -1 : time;
    const sky = enabled('sky');
    if (this.dome) this.dome.visible = sky;
    setSky(night, dusk, cloud, time, this.sun);
    if (renderer.extensions.has('EXT_color_buffer_float')) {
      scene.environment = radiance();
      scene.environmentIntensity = sky ? (0.319 + 0.17 * (1 - cloud) + 0.083 * night) * (1 - 0.845 * night) : 0;
      if (this.sun) orientSky(scene.environmentRotation, skyUniforms.sunward.value);
    }
    renderer.getDrawingBufferSize(this.size);
    this.target.setSize(this.size.x, this.size.y);
    this.shade.setSize(Math.ceil(this.size.x * 0.53), Math.ceil(this.size.y * 0.53));
    this.glow.setSize(Math.ceil(this.size.x / 4), Math.ceil(this.size.y / 4));
    this.opts.viewToWorld.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    this.opts.lightTime.value = time;
    this.opts.sun.value = cloud * (1 - night);
    this.opts.dusk.value = dusk;
    this.opts.span.value = span;
    this.opts.eye.value.copy(camera.position);
    this.opts.lensNear.value = this.perspective ? camera.near : 0;
    this.opts.elevation.value = camera.matrixWorld.elements[9];
    this.opts.night.value = night;
    this.opts.rangeZ.value = camera.far - camera.near;
    this.opts.focus.value = distance - camera.near;
    if (this.sun) {
      this.dust ??= new Pollen(scene);
      this.dust.update(
        this.sun.target.position,
        ((this.perspective ? distance : 1) * this.size.y) / span,
        time,
        night,
        dusk,
        cloud,
        this.still || !enabled('particles')
      );
    }
    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);
    this.opts.towardsEye.value.setFromMatrixColumn(camera.matrixWorld, 2);
    // Only active, visible emitters reach the volumetric pass. Re-use
    // their world transforms once the renderer has updated the scene.
    this.opts.litCount.value = 0;
    if (enabled('volume')) scene.traverseVisible(this.gather);
    const depth = this.sun?.shadow.map?.depthTexture;
    const depthReady = !!depth?.compareFunction;
    if (Boolean(this.shadows.defines.VALLEY) !== depthReady) {
      if (depthReady) this.shadows.defines.VALLEY = 1;
      else delete this.shadows.defines.VALLEY;
      this.shadows.needsUpdate = true;
    }
    if (depthReady && this.sun) {
      this.opts.shadowUV.value.copy(this.sun.shadow.matrix);
      this.opts.sunMap.value = depth;
    }
    if (enabled('mirror')) this.mirror.draw(renderer, scene, camera, this.size);
    else this.mirror.crop.z = 0;
    this.shutter.draw(
      renderer,
      scene,
      camera,
      this.target.depthTexture!,
      this.size,
      time,
      this.still || !enabled('motion'),
      (2 * this.opts.focus.value * (this.perspective ? camera.far / distance : 1)) / this.opts.rangeZ.value - 1,
      span
    );
    renderer.setRenderTarget(this.shade);
    renderer.render(this.aoScene, this.camera);
    renderer.setRenderTarget(this.glow);
    renderer.render(this.lightScene, this.camera);
    const near = this.opts.span.value < 7.4;
    if (near) this.lit.setSize(this.size.x, this.size.y);
    renderer.setRenderTarget(near ? this.lit : null);
    renderer.render(this.scene, this.camera);
    if (near) {
      renderer.setRenderTarget(null);
      renderer.render(this.focusScene, this.camera);
    }
  }
}
