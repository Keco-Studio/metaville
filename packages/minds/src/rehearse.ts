import { own, type Action, type ActionError, type Character, type Id, type WorldEvent, type WorldState } from '@metaville/shared';
import { CATCH, actionError, applyTick, cloneState, countItem, createItem, holderOf, interrupt } from '@metaville/sim';

/** How much of a plan is looked ahead at. They think again long before that. */
const AHEAD = 3000;

/** A copy of the town in which a plan is tried out by the real rules: every fee, walk and material counts, as it will.
    Everybody else stands still, so nothing comes that somebody still has to agree to. The town itself is not touched. */
export class Rehearsal {
  s: WorldState;
  private left = AHEAD;
  private before: { s: WorldState; left: number } | null = null;
  /** Beyond this nothing can be told any more. */
  over = false;
  constructor(s: WorldState, private readonly id: Id) {
    this.s = cloneState(s);
    for (const c of Object.values(this.s.characters)) { c.driver = 'human'; c.plan = []; if (c.id !== id && c.status !== 'asleep') c.current = null; }
    this.me.driver = 'ai';
    // Work that cannot be broken off is finished first, and may use up what they meant to give away.
    if (this.me.status === 'awake') { interrupt(this.me); while (this.me.current && !this.over) this.next(); }
  }
  /** One moment on. */
  private next(plan?: Action[]): WorldEvent[] {
    if (this.left-- <= 0 || this.me.status !== 'awake') { this.over = true; return []; }
    return applyTick(this.s, plan ? [{ kind: 'plan', characterId: this.id, actions: plan }] : []);
  }
  /** As if the last thing had never been tried: it is left out, so it takes no time and costs nothing. */
  undo(): void { if (this.before) { ({ s: this.s, left: this.left } = this.before); this.before = null; } }
  get me(): Character { return this.s.characters[this.id]!; }
  has(item: string): number { return countItem(this.s, holderOf(this.me), item); }

  /** Does this next. Says what stood in the way, if anything did. */
  do(a: Action): ActionError | null {
    if (this.over) return null;
    this.before = { s: cloneState(this.s), left: this.left };
    // How long they sleep, and whether somebody has work for them, is not for them to say.
    if (a.type === 'sleep' || (a.type === 'work_for' && a.employerId !== 'treasury')) { const no = actionError(this.s, this.id, a); this.over = no === null; return no; }
    const prey = a.type === 'hunt' ? own(this.s.rules.species, own(this.s.creatures, a.targetId)?.species) : undefined; let caught = false;
    this.me.lastError = null;
    for (let first = true; first || this.me.current || this.me.plan.length > 0; first = false) {
      const events = this.next(first ? [a] : undefined); if (this.over) return null;
      if (this.me.lastError) return this.me.lastError;
      caught ||= events.some(e => e.type === 'hunted' && e.actorId === this.id);
    }
    // Whether a hunt goes well is a matter of luck. They may count on it.
    if (prey && !caught) createItem(this.s, holderOf(this.me), prey.drops, CATCH);
    return null;
  }
}
