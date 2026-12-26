import type { Character, Id } from '@metaville/shared';

export type Line = { who: Id; to?: Id; text: string; kind: 'speech' | 'thought'; tick: number };

const PER_SECOND = 40, WAITING = 3, STALE_TICKS = 100, HEARD = 20;
const stayOf = (l: Line): number => Math.min(9000, 2000 + 50 * l.text.length);

/** Whether their thoughts are fresh enough to show. On habit or in bed, the last one is long gone. */
export const aloud = (c: Pick<Character, 'driver' | 'status'>): boolean => c.driver === 'ai' && c.status === 'awake';

/** What is said and thought around the person on screen, one line at a time. Time is passed in. */
export class Dialogue {
  private person: Id | null = null;
  private waiting: Line[] = [];
  /** Lately said among others. If the camera goes there because of it, it can still be read. */
  private elsewhere: Line[] = [];
  private current: { line: Line; from: number; done: boolean } | null = null;

  /** `whole` shows each line at once instead of typing it. */
  constructor(public whole = false) {}

  say(l: Line): void {
    if (l.text.trim() === '') return;
    if (!this.concerns(l)) { this.elsewhere = [...this.elsewhere, l].slice(-HEARD); return; }
    if ([this.current?.line, ...this.waiting].some(x => x && x.who === l.who && x.kind === l.kind && x.text === l.text)) return;
    this.waiting = [...this.waiting, l].slice(-WAITING);
  }
  /** Turns to someone. Lines of others are dropped. */
  follow(id: Id | null): void {
    if (id === this.person) return;
    this.person = id;
    if (this.current && !this.concerns(this.current.line)) this.current = null;
    this.waiting = [...this.waiting, ...this.elsewhere].filter(l => this.concerns(l)).slice(-WAITING);
    this.elsewhere = [];
  }
  /** Forgets everything, for a new world. */
  clear(): void { this.current = null; this.waiting = []; this.elsewhere = []; }
  /** Drops what is not to be shown any more. */
  hide(who: Id, tick: number, kind: Line['kind']): void {
    const keep = (l: Line): boolean => l.who !== who || l.kind !== kind || (kind === 'speech' && l.tick !== tick);
    this.waiting = this.waiting.filter(keep); this.elsewhere = this.elsewhere.filter(keep);
    if (this.current && !keep(this.current.line)) this.current = null;
  }
  /** Finishes the line, or if it is finished, moves on. */
  tap(ms: number): void {
    const c = this.current;
    if (!c) return;
    if (this.whole || c.done || this.typed(c, ms) >= c.line.text.length) this.current = null; else c.done = true;
  }

  /** `near` tells who is still close by: the words of others end when they walk away. */
  now(ms: number, tick: number, near: (id: Id) => boolean = () => true): { line: Line; shown: number } | null {
    const here = (l: Line): boolean => l.who === this.person || near(l.who);
    if (this.current && (ms - this.current.from >= stayOf(this.current.line) || !here(this.current.line))) this.current = null;
    while (!this.current && this.waiting.length > 0) {
      const line = this.waiting.shift()!;
      if (Math.abs(tick - line.tick) <= STALE_TICKS && here(line)) this.current = { line, from: ms, done: false };
    }
    const c = this.current;
    if (!c) return null;
    let shown = this.whole || c.done ? c.line.text.length : this.typed(c, ms);
    // Not in the middle of a letter that takes two.
    if (/[\ud800-\udbff]/.test(c.line.text.charAt(shown - 1))) shown--;
    return { line: c.line, shown };
  }

  private typed(c: { line: Line; from: number }, ms: number): number { return Math.min(c.line.text.length, Math.floor((ms - c.from) / 1000 * PER_SECOND)); }
  private concerns(l: Line): boolean { return this.person !== null && (l.who === this.person || l.to === this.person); }
}
