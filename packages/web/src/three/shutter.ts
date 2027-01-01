import * as T from 'three';

// Depth relative to the near plane, shared by the composite and
// velocity passes. A zero lensNear denotes the orthographic game view.
export const sceneDepth = `
 uniform float lensNear;
 uniform float rangeZ;
 float linearZ(float z){
   if(lensNear==0.)return z*rangeZ;
   return lensNear*z*rangeZ/(lensNear+(1.-z)*rangeZ);
 }
`;

// Camera motion is reconstructed from the main depth buffer. Rigid
// moving parts need their own previous transform, including the joints
// of an arm, the tool in its hand and individual sails of a windmill.
export const motionFilter = `
 uniform sampler2D motionField;
 uniform mat4 priorCamera;
 uniform vec2 exposure;
 vec3 motionBlur(vec3 src,vec3 point,float here){
  if(exposure.x<.001)return src;
  vec4 oldClip=priorCamera*vec4(point,1.);
  if(oldClip.w<=0.)return src;
  vec2 old=oldClip.xy/oldClip.w;
  vec2 velocity=(coord-.5-.5*old)*resolution;
  if(exposure.y>.5){
   vec3 pose=texture2D(motionField,coord).rgb;
   if(pose.b>.52)velocity=(pose.rg/pose.b-.5)*56.;
  }
  float speed=length(velocity)*exposure.x;
  if(speed<.662)return src;
  vec2 lengthUV=velocity*exposure.x*min(1.,min(15.,.0116*resolution.y)/speed)/resolution;
  vec3 sum=2.*src;
  float weight=2.;
  for(int i=0;i<10;i++){
    float t=(float(i)-4.51)*.111;
    vec2 q=coord+t*lengthUV;
    float w=(1.-smoothstep(.048,.427,abs(z(q)-here)))*(1.-.91*abs(t));
    sum+=w*textureLod(image,q,0.).rgb;
    weight+=w;
  }
  return mix(src,sum/weight,smoothstep(.623,1.85,speed));
 }
`;

const vertex = `
 uniform mat4 prior;
 uniform vec2 size;
 varying vec2 motion;
 #include <morphtarget_pars_vertex>
 void main(){
   #include <begin_vertex>
   #include <morphtarget_vertex>
   vec4 p=vec4(transformed,1.);
   vec4 here=projectionMatrix*modelViewMatrix*p;
   vec4 then=prior*p;
   motion=(here.xy/max(here.w,.00001)-then.xy/max(then.w,.00001))*.5*size;
   gl_Position=here;
 }
`;
const fragment = `
 varying vec2 motion;
 uniform highp sampler2D front;
 ${sceneDepth}
 uniform vec2 buffer;
 void main(){
   float distanceZ=texture2D(front,gl_FragCoord.xy/buffer).x;
   if(abs(linearZ(distanceZ)-linearZ(gl_FragCoord.z))>.093)discard;
   gl_FragColor=vec4(.5+motion/max(56.,length(motion)*2.),1.,1.);
 }
`;

type RecordFrame = { world: T.Matrix4; index: number };
export class Shutter {
  private readonly target = new T.WebGLRenderTarget(1, 1);
  private readonly camera = new T.Matrix4();
  private readonly cache = new WeakMap<T.Mesh, RecordFrame>();
  private readonly volume = new T.Frustum();
  private readonly scene = new T.Scene();
  private readonly previous: T.Matrix4[] = [];
  private readonly pool: T.Mesh[] = [];
  private readonly material = new T.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    side: T.DoubleSide,
    uniforms: {
      size: { value: new T.Vector2() },
      buffer: { value: new T.Vector2() },
      rangeZ: { value: 1 },
      lensNear: { value: 0 },
      front: { value: null },
      prior: { value: new T.Matrix4() },
    },
  });
  private readonly clear = new T.Color();
  private lastCamera?: T.Camera;
  private clock = 0;
  private index = 0;
  private taken = 0;
  private dt = 0;
  private last = 0;
  private used = 0;
  private metresPerTrail = 0;
  // Test the motion of the entire bounding sphere, including rotation.
  // A moving object with no appreciable screen travel needs no velocity pass.
  private travels(mesh: T.Mesh, p: number[], q: number[]) {
    const sphere = mesh.geometry.boundingSphere!;
    const { x, y, z } = sphere.center;
    let sum = 0,
      tilting = 0;
    for (let axis = 0; axis < 3; axis++) {
      const xx = p[axis] - q[axis],
        yy = p[4 + axis] - q[4 + axis],
        zz = p[8 + axis] - q[8 + axis];
      const shift = x * xx + y * yy + z * zz + p[12 + axis] - q[12 + axis];
      tilting += xx * xx + yy * yy + zz * zz;
      sum += shift * shift;
    }
    return Math.sqrt(sum) + sphere.radius * Math.sqrt(tilting) > this.metresPerTrail;
  }
  private lens = new T.Matrix4();
  readonly inputs = {
    priorCamera: { value: new T.Matrix4() },
    motionField: { value: this.target.texture },
    exposure: { value: new T.Vector2() },
  };
  private batch(mesh: T.Mesh) {
    const world = mesh.matrixWorld;
    const record = this.cache.get(mesh);
    if (!record) {
      this.cache.set(mesh, { world: world.clone(), index: this.index });
      return;
    }
    if (
      this.used < 416 &&
      this.inputs.exposure.value.x > 0 &&
      record.index === this.index - 1 &&
      !world.equals(record.world)
    ) {
      const p = world.elements,
        q = record.world.elements;
      // An instant relocation (teleport, room change or a cut) has no shutter trail.
      if (
        Math.hypot(p[12] - q[12], p[13] - q[13], p[14] - q[14]) < 1.645 &&
        this.volume.intersectsObject(mesh) &&
        this.travels(mesh, p, q)
      ) {
        const i = this.used++;
        let proxy = this.pool[i];
        if (!proxy) {
          proxy = this.pool[i] = new T.Mesh(mesh.geometry, this.material);
          proxy.frustumCulled = false;
          proxy.matrixAutoUpdate = false;
          this.previous.push(new T.Matrix4());
          proxy.onBeforeRender = () => {
            this.material.uniforms.prior.value = this.previous[i];
            this.material.uniformsNeedUpdate = true;
          };
          this.scene.add(proxy);
        }
        proxy.visible = true;
        proxy.geometry = mesh.geometry;
        // A pool slot can hold a solid tool one frame, a bending rod,
        // folded wing or arched back the next. Match the live silhouette.
        proxy.morphTargetInfluences = mesh.morphTargetInfluences;
        proxy.matrix.copy(world);
        proxy.matrixWorldNeedsUpdate = true;
        this.previous[i].multiplyMatrices(this.camera, record.world);
      }
    }
    record.index = this.index;
    record.world.copy(world);
  }
  private collect(node: T.Object3D, animate = false) {
    if (!node.visible) return;
    const info = node.userData;
    animate = animate || info.resident !== undefined || info.animal !== undefined || !!info.moving;
    if (animate && node instanceof T.Mesh && !node.material.transparent) this.batch(node);
    for (const child of node.children) this.collect(child, animate);
  }
  draw(
    renderer: T.WebGLRenderer,
    scene: T.Scene,
    cam: T.OrthographicCamera | T.PerspectiveCamera,
    depth: T.DepthTexture,
    size: T.Vector2,
    now: number,
    stop: boolean,
    focus: number,
    span = cam instanceof T.OrthographicCamera ? cam.top - cam.bottom : 0
  ) {
    const v = this.inputs.exposure.value;
    v.set(0, 0);
    this.index++;
    const time = performance.now() * 0.001;
    this.dt = time - this.clock;
    this.clock = time;
    const delta = now - this.last;
    this.last = now;
    this.lens.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    if (
      !stop &&
      cam === this.lastCamera &&
      this.dt > 0 &&
      this.dt < 0.208 &&
      delta > 0 &&
      delta < 0.617 &&
      this.taken === size.x * size.y
    ) {
      const uv = this.inputs.priorCamera.value
        .copy(this.camera)
        .multiply(cam.matrixWorld)
        .multiply(cam.projectionMatrixInverse).elements;

      const w = uv[15] + uv[11] * focus;
      if (
        w > 0.001 &&
        Math.hypot(uv[12] + uv[8] * focus, uv[13] + uv[9] * focus) < 0.246 * w &&
        Math.abs(uv[0] / w - 1) < 0.144 &&
        Math.abs(uv[1] / w) < 0.211
      )
        v.x = T.MathUtils.clamp(0.00838 / this.dt, 0.155, 0.795);
    }
    this.lastCamera = cam;
    this.taken = size.x * size.y;
    this.inputs.priorCamera.value.copy(this.camera);
    this.used = 0;
    if (!stop && span < 32) {
      this.metresPerTrail = (0.658 * span) / (size.y * v.x);
      this.volume.setFromProjectionMatrix(this.lens);
      this.collect(scene);
    }
    this.camera.copy(this.lens);
    if (!this.used) return;
    for (let i = this.used; i < this.pool.length; i++) this.pool[i].visible = false;
    const factor = Math.min(0.762, Math.sqrt(818000 / (size.x * size.y)));
    this.target.setSize(Math.ceil(size.x * factor), Math.ceil(size.y * factor));
    const u = this.material.uniforms;
    u.size.value.copy(size);
    u.buffer.value.set(this.target.width, this.target.height);
    u.front.value = depth;
    u.rangeZ.value = cam.far - cam.near;
    u.lensNear.value = cam instanceof T.PerspectiveCamera ? cam.near : 0;
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clear);
    try {
      renderer.setRenderTarget(this.target);
      renderer.setClearColor(0, 0);
      renderer.render(this.scene, cam);
      v.y = 1;
    } finally {
      renderer.setClearColor(this.clear, alpha);
    }
  }
}
