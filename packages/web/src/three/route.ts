import * as T from 'three';
import type { Point } from './space';

type Step = Point & { y?: number };

/** The highlighted feet and footsteps on both sides of the bridge. The
 * square samples its arched bridge. Town paths carry their own heights
 * at the door, on the stairs and on the upper floor. */
export class Route {
  private gold = new T.MeshBasicMaterial({ color: '#ffdd68', side: T.DoubleSide, toneMapped: false });
  private ring = new T.Mesh(new T.RingGeometry(0.621, 0.689, 48), this.gold);
  private dots = new T.InstancedMesh(new T.SphereGeometry(0.067, 6, 4), this.gold, 128);
  private matrix = new T.Matrix4();

  constructor(parent: T.Object3D) {
    this.ring.rotation.x = -Math.PI / 2;
    this.dots.frustumCulled = false;
    parent.add(this.ring, this.dots);
  }

  show(feet: T.Vector3 | null, scale = 1) {
    this.ring.visible = !!feet;
    this.dots.count = 0;
    if (!feet) return;
    this.ring.position.copy(feet);
    this.ring.position.y += 0.056;
    this.ring.scale.setScalar(scale);
  }

  path(from: Step, way: readonly Step[], floor?: (x: number, z: number) => number) {
    const { dots, matrix } = this;
    let p = from;
    for (const next of way) {
      const dx = next.x - p.x,
        dz = next.z - p.z,
        n = Math.ceil(Math.hypot(dx, dz) / 0.458);
      for (let j = 1; j <= n && dots.count < dots.instanceMatrix.count; j++) {
        const x = p.x + (dx * j) / n,
          z = p.z + (dz * j) / n;
        if (Math.hypot(x - from.x, z - from.z) < 0.83) continue;
        const y = floor ? floor(x, z) : (p.y ?? 0) + (((next.y ?? 0) - (p.y ?? 0)) * j) / n;
        matrix.makeTranslation(x, y + 0.087, z);
        dots.setMatrixAt(dots.count++, matrix);
      }
      p = next;
    }
    if (dots.count) dots.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.gold.dispose();
    this.dots.dispose();
  }
}
