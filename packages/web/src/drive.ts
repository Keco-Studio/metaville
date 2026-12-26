import type { ClientMessage, Direction, Pos } from '@metaville/shared';

const keys = new Map<string, Direction>([
  ['ArrowUp', 'up'], ['KeyW', 'up'], ['ArrowDown', 'down'], ['KeyS', 'down'],
  ['ArrowLeft', 'left'], ['KeyA', 'left'], ['ArrowRight', 'right'], ['KeyD', 'right'],
]);

export class Drive {
  private readonly held = new Map<string, Direction>();
  private direction: Direction | null = null;

  constructor(private readonly send: (message: ClientMessage) => void) {}

  key(code: string, down: boolean): boolean {
    const dir = keys.get(code);
    if (!dir) return false;
    if (down && !this.held.has(code)) this.held.set(code, dir);
    if (!down) this.held.delete(code);
    this.sync();
    return true;
  }

  pad(dir: Direction | null): void {
    this.held.delete('pad');
    if (dir) this.held.set('pad', dir);
    this.sync();
  }

  private sync(): void {
    const dir = [...this.held.values()].at(-1) ?? null;
    if (dir === this.direction) return;
    this.direction = dir;
    this.send({ t: 'walk', dir });
  }

  heartbeat(): void {
    if (this.direction) this.send({ t: 'walk', dir: this.direction });
  }

  stop(): void { this.held.clear(); this.sync(); }
  tap(to: Pos): void {
    this.stop();
    this.send({ t: 'act', action: { type: 'move', to } });
  }
}
