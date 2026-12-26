import { TICKS_PER_DAY, TICKS_PER_HOUR, hourOf, type Id, type RuleChange, type WorldState } from '@metaville/shared';
import { audit } from './audit';
import { bringIn, lawful } from './laws';
import { releaseDisabled } from './market';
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
  | { ok: true; without: TrialDay[]; with: TrialDay[] }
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

/** Why the changed town fared too badly, or null. Hardship is allowed; most of the town lying down at once, or starving for most of a day, is not. */
export const judge = (without: TrialDay[], changed: TrialDay[]): string | null => fallen(without, changed) ?? starved(without, changed);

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
  const changed = liveDays(s, count, t => { t.rules = structuredClone(next.rules); t.ruleVersion++; releaseDisabled(t); if (put) bringIn(t, s.rules, changes, put.count); }, days => fallen(without.days, days) !== null);
  const reason = changed.problem ?? judge(without.days, changed.days) ?? (without.problem && `it could not be compared: ${without.problem}`);
  const days = { without: without.days, with: changed.days };
  return reason ? { ok: false, reason, ...days } : { ok: true, ...days };
}
