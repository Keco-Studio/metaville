import * as T from 'three';

// Orthographic depth is linear. A small, fixed spiral in world units shades
// creases where objects meet, independent of the camera's zoom or rotation.
const vertex = `
  varying vec2 coord;
  void main(){
    coord=uv;
    gl_Position=vec4(position.xy,0.,1.);
  }
`;
const common = `
  varying vec2 coord;
  uniform sampler2D image;
  uniform sampler2D depth;
  uniform vec2 resolution;
  uniform float span;
  uniform float night;
  uniform float rangeZ;
  uniform float focus;
  float z(vec2 p){return texture2D(depth,p).x*rangeZ;}
  uniform sampler2D shade;
`;
const ambient =
  common +
  `
  void main(){
    float here=z(coord);
    float unit=span/resolution.y;
    vec2 pixel=1./resolution;
    vec2 forward=vec2(z(coord+vec2(pixel.x,0.)),z(coord+vec2(0.,pixel.y)))-here;
    vec2 back=here-vec2(z(coord-vec2(pixel.x,0.)),z(coord-vec2(0.,pixel.y)));
    vec3 normal=normalize(vec3(mix(back,forward,step(abs(forward),abs(back))),unit));
    if(normal.z<.13)normal=vec3(0.,0.,1.);
    float spin=6.283*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
    vec2 dir=vec2(cos(spin),sin(spin));
    float occ=0.;
    for(int i=0;i<14;i++) {
      float r=(.5+float(i))/14.;
      float len=unit+.54*r*r;
      vec2 delta=dir*len;
      float dz=here-z(coord+delta/unit*pixel);
      vec3 adjacent=vec3(delta,dz);
      float d=length(adjacent);
      float weight=1.-smoothstep(.16,.95,d);
      occ+=max(0.,dot(normal,adjacent)-.013-unit*.36)/d*weight;
      dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
    }
    gl_FragColor=vec4(min(.52,occ*.113),0.,0.,1.);
  }
`;
// Resolve at full resolution. Filter the contact shadows separately to avoid
// blurring painted textures and the fine lines on the villagers' faces.
const fragment =
  common +
  `
  void main(){
    float here=z(coord);
    vec2 pixel=1./resolution;
    float shadeHere=texture2D(shade,coord).r;
    vec3 src=texture2D(image,coord).rgb;
    float defocus=smoothstep(5.4,14.,abs(here-focus));
    vec3 blur=vec3(0.);
    for(int i=0;i<7;i++){
      vec2 v=vec2(cos(.89759*float(i)),sin(.89759*float(i)));
      blur+=texture2D(image,coord+pixel*v*(.7+1.12*defocus)*min(1.6,resolution.y/870.)).rgb;
    }
    blur*=1./7.;
    vec3 color=mix(src,blur,.58*defocus);
    color*=1.-vec3(.952,1.01,1.08)*shadeHere*(1.-.75*smoothstep(.61,.96,src.r));
    color+=max(vec3(0.),blur-.57)*.11;
    color=mix(color,color*vec3(1.,1.01,1.09)+vec3(.001,.002,.007),night);
    gl_FragColor=vec4(color,1.);
    #include <colorspace_fragment>
  }
`;
export class Finish {
  private camera = new T.Camera();
  private scene = new T.Scene();
  private aoScene = new T.Scene();
  private shade = new T.WebGLRenderTarget(1, 1, { format: T.RedFormat, depthBuffer: false });
  private size = new T.Vector2();
  private target = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
    colorSpace: T.SRGBColorSpace,
    samples: devicePixelRatio > 1.4 ? 0 : 4,
  });
  private opts = {
    resolution: { value: this.size },
    span: { value: 1 },
    night: { value: 0 },
    rangeZ: { value: 1 },
    focus: { value: 52 },
    image: { value: this.target.texture },
    depth: { value: this.target.depthTexture },
    shade: { value: this.shade.texture },
  };
  constructor() {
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
    shadows.frustumCulled = false;
    this.aoScene.add(shadows);
  }
  draw(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.OrthographicCamera, night: number) {
    renderer.getDrawingBufferSize(this.size);
    this.target.setSize(this.size.x, this.size.y);
    this.shade.setSize(Math.ceil(this.size.x * 0.53), Math.ceil(this.size.y * 0.53));
    this.opts.span.value = camera.top - camera.bottom;
    this.opts.night.value = night;
    this.opts.rangeZ.value = camera.far - camera.near;
    this.opts.focus.value = 52 - camera.near;
    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(this.shade);
    renderer.render(this.aoScene, this.camera);
    renderer.setRenderTarget(null);
    renderer.render(this.scene, this.camera);
  }
}
