import { own, type Action, type ActionError, type Character, type Id, type WorldEvent, type WorldState } from '@metaville/shared';
import { CATCH, actionError, applyTick, cloneState, countItem, createItem, feeFor, holderOf, interrupt, moveCoins } from '@metaville/sim';

/** How much of a plan is looked ahead at. They think again long before that. */
const AHEAD = 3000;
/** After that nobody can say what the town is like, but their own purse can still be followed: this many moments of walking, without the waiting and the work. */
const LATER = 9000;

/** A copy of the town in which a plan is tried out by the real rules: every fee, walk and material counts, as it will.
    Everybody else stands still, so nothing comes that somebody still has to agree to. The town itself is not touched. */
export class Rehearsal {
  s: WorldState;
  private left = AHEAD;
  private before: { s: WorldState; left: number; over: boolean } | null = null;
  /** From here on only the purse can be told: when things happen, and what others do by then, cannot. */
  over = false;
  /** Not even that. */
  lost = false;
  constructor(s: WorldState, private readonly id: Id) {
    this.s = cloneState(s);
    for (const c of Object.values(this.s.characters)) { c.driver = 'human'; c.plan = []; if (c.id !== id && c.status !== 'asleep') c.current = null; }
    // Whether a beast comes is a matter of luck, and no plan is judged by it.
    for (const id in this.s.creatures) this.s.creatures[id]!.calmUntil = Number.MAX_SAFE_INTEGER;
    this.me.driver = 'ai';
    // Work that cannot be broken off is finished first, and may use up what they meant to give away.
    if (this.me.status === 'awake') { interrupt(this.me); while (this.me.current && !this.over) this.next(); }
  }
  /** One moment on. */
  private next(plan?: Action[]): WorldEvent[] {
    if (this.left <= 0 && !this.over) { this.over = true; this.left = LATER; }
    if (this.left-- <= 0 || this.me.status !== 'awake') { this.over = this.lost = true; return []; }
    return applyTick(this.s, plan ? [{ kind: 'plan', characterId: this.id, actions: plan }] : []);
  }
  /** As if the last thing had never been tried: it is left out, so it takes no time and costs nothing. */
  undo(): void { if (this.before) { ({ s: this.s, left: this.left, over: this.over } = this.before); this.before = null; } }
  get me(): Character { return this.s.characters[this.id]!; }
  has(item: string): number { return countItem(this.s, holderOf(this.me), item); }

  /** Does this next. Says what stood in the way, if anything did. */
  do(a: Action): ActionError | null {
    if (this.lost) return null;
    this.before = { s: cloneState(this.s), left: this.left, over: this.over };
    // How long they sleep is not for them to say.
    if (a.type === 'sleep') {
      const no = actionError(this.s, this.id, a); if (no) return no;
      if (!this.over) { this.over = true; this.left = LATER; }
      // They really go to bed, and what comes next begins there. Only the night itself is passed over.
      this.me.lastError = null;
      for (let first = true; this.me.status === 'awake' && (first || this.me.current); first = false) { this.next(first ? [a] : undefined); if (this.lost) return null; if (this.me.lastError) return this.me.lastError; }
      const me = this.me; me.status = 'awake'; me.current = null; me.needs.energy = 100;
      // What a law asks for sleeping is due on waking. Who cannot pay it then does nothing more of what they planned.
      const fee = feeFor(this.s, this.id, a); if (me.coins < fee) return 'no_coins';
      moveCoins(this.s, holderOf(me), { kind: 'treasury' }, fee); return null;
    }
    const prey = a.type === 'hunt' ? own(this.s.rules.species, own(this.s.creatures, a.targetId)?.species) : undefined; let caught = false;
    this.me.lastError = null;
    for (let first = true; first || this.me.current || this.me.plan.length > 0; first = false) {
      const events = this.next(first ? [a] : undefined); if (this.lost) return null;
      if (this.me.lastError) return this.me.lastError;
      // Waiting and work are cut short, but end as they would have, with all that they use up and cost. Only the way there takes its time.
      if (this.over && this.me.current?.phase === 'doing') this.me.current.ticksLeft = 1;
      caught ||= events.some(e => e.type === 'hunted' && e.actorId === this.id);
    }
    // Whether a hunt goes well is a matter of luck. They may count on it.
    if (prey && !caught) createItem(this.s, holderOf(this.me), prey.drops, CATCH);
    return null;
  }
}
