import type { Cast } from './cast';
import type { Effects } from './effects';
import { clamp, type Position } from './space';
import type { Stage } from './stage';

/** How long it takes to part the leaves, and how long they stay so between two things they do together, in seconds. */
const PART = 0.22,
  LINGER = 0.4;

/** With whom the followed person is busy just now. The leaves part before both of them, or they would seem to
 * hand something to a tree. Only one at a time, and never anybody further off. */
export class Together {
  private followed: string | null = null;
  private id?: string;
  private open = 0;
  private rest = 0;
  constructor(private stage: Stage) {}
  update(dt: number, people: Cast, effects: Effects, followed: string | null, focus?: Position) {
    const { partner, still } = this.stage;
    if (!focus || followed !== this.followed) {
      this.id = undefined;
      this.open = this.rest = 0;
    }
    this.followed = followed;
    const now = focus && followed ? (effects.partner(followed) ?? people.companion(followed, this.id)) : undefined;
    if (now && (now === this.id || !this.open)) {
      this.id = now;
      this.rest = LINGER;
    } else this.rest = now ? 0 : Math.max(0, this.rest - dt);
    const a = this.id ? people.beside(followed!, this.id) : undefined,
      way = a && this.rest ? 1 : -1;
    this.open = still ? Math.max(0, way) : clamp(this.open + (way * dt) / PART, 0, 1);
    if (a) partner.set(a.x, a.y + 0.91, a.z, 0);
    partner.w = this.open ** 2 * (3 - 2 * this.open);
    if (!this.open) this.id = undefined;
  }
}
