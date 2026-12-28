import { own, type Action, type ActionError, type Character, type Id, type WorldState } from '@metaville/shared';
import { CATCH, actionError, applyTick, cloneState, countItem, createItem, holderOf } from '@metaville/sim';

/** How much of a plan is looked ahead at. They think again long before that. */
const AHEAD = 3000;

/** A copy of the town in which a plan is tried out by the real rules: every fee, walk and material counts, as it will.
    Everybody else stands still, so nothing comes that somebody still has to agree to. The town itself is not touched. */
export class Rehearsal {
  readonly s: WorldState;
  private left = AHEAD;
  /** Beyond this nothing can be told any more. */
  over = false;
  constructor(s: WorldState, private readonly id: Id) {
    this.s = cloneState(s);
    for (const c of Object.values(this.s.characters)) { c.driver = 'human'; c.plan = []; if (c.status !== 'asleep') c.current = null; }
    this.me.driver = 'ai';
  }
  get me(): Character { return this.s.characters[this.id]!; }
  has(item: string): number { return countItem(this.s, holderOf(this.me), item); }

  /** Does this next. Says what stood in the way, if anything did. */
  do(a: Action): ActionError | null {
    if (this.over) return null;
    // How long they sleep, and whether somebody has work for them, is not for them to say.
    if (a.type === 'sleep' || (a.type === 'work_for' && a.employerId !== 'treasury')) { const no = actionError(this.s, this.id, a); this.over = no === null; return no; }
    const prey = a.type === 'hunt' ? own(this.s.rules.species, own(this.s.creatures, a.targetId)?.species) : undefined; let caught = false;
    this.me.lastError = null;
    for (let first = true; first || this.me.current || this.me.plan.length > 0; first = false) {
      if (this.left-- <= 0 || this.me.status !== 'awake') { this.over = true; return null; }
      const events = applyTick(this.s, first ? [{ kind: 'plan', characterId: this.id, actions: [a] }] : []);
      if (this.me.lastError) return this.me.lastError;
      caught ||= events.some(e => e.type === 'hunted' && e.actorId === this.id);
    }
    // Whether a hunt goes well is a matter of luck. They may count on it.
    if (prey && !caught) createItem(this.s, holderOf(this.me), prey.drops, CATCH);
    return null;
  }
}

/** Whether all of it can be done, one after the other, as things are. */
export function goesWell(s: WorldState, id: Id, plan: readonly Action[]): boolean {
  const r = new Rehearsal(s, id);
  return plan.every(a => r.do(a) === null) && !r.over;
}
