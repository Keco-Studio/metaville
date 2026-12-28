import { TICKS_PER_DAY, TICKS_PER_HOUR, hourOf, type Id, type RuleChange, type WorldState } from '@metaville/shared';
import { audit } from './audit';
import { bringIn, lawful, takeRules } from './laws';
import { measure, type Measures } from './measure';
import { cloneState } from './snapshot';
import { applyTick } from './step';

/** One day of a trial: how it ended, and the worst of what happened in between. */
export type TrialDay = Measures & {
  peakCollapsed: number; peakTick: number;
  /** Ticks spent collapsed, added up over everyone. */
  collapsedCharacterTicks: number;
  collapses: number;
  /** By people who had already collapsed during the trial. */
  repeatCollapses: number;
  eligiblePopulation: number;
  /** How much of the day people had empty stomachs, from 0 to 1. */
  starving: number;
};
export type TrialResult =
  | { ok: true; without: TrialDay[]; with: TrialDay[]; /** It may go through, but at a price. */ warning?: string }
  | { ok: false; reason: string; without: TrialDay[]; with: TrialDay[] };
/** `problem` says why the world could not go on. */
export type Lived = { days: TrialDay[]; problem: string | null };

const DAWN = 5, LOOK_EVERY = 300, TOO_LONG = 0.5;

/** Lets a copy of the town live by habit for some days. `stopAt` can end it after any day. */
export function liveDays(from: WorldState, count: number, prepare: (s: WorldState) => void = () => {}, stopAt: (days: TrialDay[]) => boolean = () => false): Lived {
  const days: TrialDay[] = [];
  try {
    const s = cloneState(from), down = new Set<Id>(), before = new Set<Id>();
    // Work under way goes on; what someone meant to do next is habit's to decide.
    for (const c of Object.values(s.characters)) { c.driver = 'routine'; c.plan = []; if (c.status === 'collapsed') down.add(c.id); }
    prepare(s);
    const check = (): void => { const wrong = audit(s); if (wrong.length > 0) throw new Error(wrong.slice(0, 3).join('; ')); };
    check();
    while (days.length < count) {
      let peakCollapsed = down.size, peakTick = s.tick, collapsedCharacterTicks = 0, collapses = 0, repeatCollapses = 0, looked = 0, empty = 0;
      for (let i = 0; i < TICKS_PER_DAY; i++) {
        for (const e of applyTick(s, [])) {
          if (e.type === 'recovered' && e.actorId) down.delete(e.actorId);
          if (e.type !== 'character_collapsed' || !e.actorId) continue;
          collapses++;
          if (before.has(e.actorId)) repeatCollapses++;
          before.add(e.actorId); down.add(e.actorId);
          if (down.size > peakCollapsed) { peakCollapsed = down.size; peakTick = s.tick; }
        }
        collapsedCharacterTicks += down.size;
        if (s.tick % LOOK_EVERY === 0) for (const c of Object.values(s.characters)) if (!c.lodged) { looked++; if (c.needs.fed <= 0) empty++; }
        if (s.tick % TICKS_PER_HOUR === 0 && hourOf(s.tick) === DAWN) check();
      }
      days.push({ ...measure(s), peakCollapsed, peakTick, collapsedCharacterTicks, collapses, repeatCollapses, eligiblePopulation: Object.values(s.characters).filter(c => !c.lodged).length, starving: looked > 0 ? empty / looked : 0 });
      if (stopAt(days)) break;
    }
    check();
    return { days, problem: null };
  } catch (e) { return { days, problem: `the world stopped working: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300) }; }
}

/** Why the changed town fared too badly, or null. Hardship is allowed; most of the town lying down at once, starving for most of a day, or losing nearly all its coins, is not. */
export const judge = (without: TrialDay[], changed: TrialDay[]): string | null => fallen(without, changed) ?? starved(without, changed) ?? drained(without, changed);

/** Coins for each person below which a town had hardly anything to lose. */
const LITTLE = 10;
/** What people and the treasury had at the end, without and with the change. Null where there was hardly anything to lose. */
function purses(without: TrialDay[], changed: TrialDay[]): { day: number; had: number; left: number; before: number; after: number } | null {
  const day = Math.min(without.length, changed.length), b = without[day - 1], w = changed[day - 1]; if (!b || !w) return null;
  const had = b.coins - b.treasury; return had < LITTLE * b.people ? null : { day, had, left: w.coins - w.treasury, before: b.treasury, after: w.treasury };
}
/** Taxes may weigh on people. A law that leaves them less than a tenth of what they would have had ends all trade. */
function drained(without: TrialDay[], changed: TrialDay[]): string | null {
  const p = purses(without, changed); return p && p.left < p.had / 10 ? `on day ${p.day}, people had ${p.left} coins left between them; without the change it was ${p.had}` : null;
}
/** What whoever decides on a law ought to know, though it may go through: that it takes more than half of what people have. */
export function strain(without: TrialDay[], changed: TrialDay[]): string | null {
  const p = purses(without, changed); return p && p.left < p.had / 2 ? `after ${p.day} days people had ${p.left} coins left between them, and ${p.had} without it; the treasury held ${p.after}, and ${p.before} without it` : null;
}
function starved(without: TrialDay[], changed: TrialDay[]): string | null {
  for (const [i, w] of changed.entries()) {
    const b = without[i];
    if (b && w.starving > TOO_LONG && w.starving > b.starving) return `on day ${i + 1}, people were starving for ${Math.round(w.starving * 100)}% of the time; without the change it was ${Math.round(b.starving * 100)}%`;
  }
  return null;
}
function fallen(without: TrialDay[], changed: TrialDay[]): string | null {
  for (const [i, w] of changed.entries()) {
    const b = without[i], most = w.eligiblePopulation / 2;
    if (!b || w.peakCollapsed <= most) continue;
    const said = `on day ${i + 1}, ${w.peakCollapsed} of ${w.eligiblePopulation} people had collapsed at once (tick ${w.peakTick}); without the change it was ${b.peakCollapsed}`;
    if (w.peakCollapsed > b.peakCollapsed) return said;
    if (w.peakCollapsed < b.peakCollapsed) continue;
    if (w.collapsedCharacterTicks > b.collapsedCharacterTicks) return `${said}, and they stayed down longer`;
    if (w.repeatCollapses > b.repeatCollapses) return `${said}, and more of them collapsed again`;
  }
  return null;
}

/** Lives through some days with and without the changes. The world given is left alone. */
export function tryLaw(s: WorldState, changes: RuleChange[], count = 6, baseline?: Lived, put?: { count: number }): TrialResult {
  const next = lawful(s, changes);
  if (!next.ok) return { ok: false, reason: next.reason, without: [], with: [] };
  const without = baseline ?? liveDays(s, count);
  const changed = liveDays(s, count, t => { takeRules(t, structuredClone(next.rules)); if (put) bringIn(t, s.rules, changes, put.count); }, days => fallen(without.days, days) !== null);
  const reason = changed.problem ?? judge(without.days, changed.days) ?? (without.problem && `it could not be compared: ${without.problem}`);
  const days = { without: without.days, with: changed.days };
  if (reason) return { ok: false, reason, ...days };
  const warning = strain(without.days, changed.days); return { ok: true, ...days, ...(warning ? { warning } : {}) };
}
