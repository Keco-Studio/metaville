import { AREA_NAMES, TICKS_PER_DAY, own, sizeOf, type Id, type Input, type Law, type RuleChange, type RuleSet, type WorldEvent, type WorldState } from '@metaville/shared';
import { settle } from './plan';
import { settleRoad } from './roads';
import { applyChanges, entryOf, isMajor, same, within } from './changes';
import { checkRulesAgainstWorld, note } from './effects';
import { newId } from './inventory';
import type { ActionKind } from './kinds';
import { releaseDisabled } from './market';
import { unnatural } from './principles';
import { place } from './regions';

export const NOTICE = { small: TICKS_PER_DAY, major: 6 * TICKS_PER_DAY };
export const LAW_DELAY = 300;
const MAX_SMALL = 3;

type LawInput = Extract<Input, { kind: `${string}_law` }>;

/** The rules as a law would leave them, or why it cannot be. */
export function lawful(s: WorldState, changes: RuleChange[]): { ok: true; rules: RuleSet } | { ok: false; reason: string } {
  const parsed = applyChanges(s.rules, changes), errors: string[] = parsed.ok ? checkRulesAgainstWorld(s, parsed.rules) : parsed.errors;
  if (parsed.ok && errors.length === 0) errors.push(...unnatural(s, s.rules, parsed.rules));
  return parsed.ok && errors.length === 0 ? { ok: true, rules: parsed.rules } : { ok: false, reason: errors.slice(0, 5).join('; ').slice(0, 300) };
}

/** Puts other rules in force. What stands keeps the size it was built with: nobody has worked on it, and it would grow over what is round it. */
export function takeRules(s: WorldState, rules: RuleSet): void {
  for (const b of Object.values(s.buildings)) { const was = sizeOf(s.rules.buildings, b), now = sizeOf(rules.buildings, { kind: b.kind }); if (was.w === now.w && was.h === now.h) delete b.size; else b.size = was; }
  // Whoever is still on the way to mark one out was going to the edge of the old size. They look again from where they are.
  for (const c of Object.values(s.characters)) { const a = c.current?.phase === 'walking' ? c.current.action : undefined; if (a?.type !== 'build' || !('kind' in a)) continue; const was = sizeOf(s.rules.buildings, a), now = sizeOf(rules.buildings, a); if (was.w !== now.w || was.h !== now.h) c.current!.path = []; }
  s.rules = rules; s.ruleVersion++;
  releaseDisabled(s);
}

/** Why a law may not be announced now, or null. */
export function lawRefusal(s: WorldState, changes: RuleChange[]): string | null {
  const next = lawful(s, changes), pending = Object.values(s.laws);
  if (!next.ok) return next.reason;
  const taken = pending.flatMap(l => l.changes.map(c => [entryOf(c), l.title] as const)).find(([e]) => changes.some(c => entryOf(c) === e));
  if (taken) return `"${taken[1]}" already changes ${taken[0]} and has not taken effect yet`;
  if (same(next.rules, s.rules)) return 'it changes nothing';
  if (isMajor(s.rules, next.rules)) return pending.some(l => l.major) ? 'another major law is waiting; one at a time' : null;
  return pending.filter(l => !l.major).length >= MAX_SMALL ? 'three small laws are waiting already' : null;
}

/** Puts some of every plant and creature that is new since `old` into the world. */
export function bringIn(s: WorldState, old: RuleSet, changes: RuleChange[], count: number, tell: (type: string, data: WorldEvent['data']) => void = () => {}): void {
  for (const c of changes) {
    if ((c.in !== 'nodes' && c.in !== 'species') || c.to === null || own<unknown>(old[c.in], c.key)) continue;
    const got = place(s, c.in === 'nodes' ? { node: c.key } : { species: c.key }, count);
    if (typeof got === 'string') tell('nature_refused', { what: 'place', reason: got }); else tell('placed', { what: c.key, count: got });
  }
}

export function applyLaw(s: WorldState, events: WorldEvent[], input: LawInput): void {
  const tell = (type: string, data: WorldEvent['data']): void => { events.push({ tick: s.tick, type, data }); };
  if (input.kind === 'announce_law') {
    const { title, reason, prediction, changes, place: put } = input, no = lawRefusal(s, changes);
    if (no) return tell('law_refused', { title, reason: no });
    const next = lawful(s, changes) as { rules: RuleSet }, major = isMajor(s.rules, next.rules), id = newId(s, 'l');
    s.laws[id] = {
      id, title, reason, prediction, changes: structuredClone(changes), announced: structuredClone(changes), major,
      announcedTick: s.tick, effectTick: s.tick + (major ? NOTICE.major : NOTICE.small), petitions: [], delayed: false, ...(put ? { place: put } : {}),
    };
    return tell('law_announced', { law: id, title, reason, days: major ? 6 : 1 });
  }
  if (input.kind === 'repeal_law') {
    const about = { law: input.lawId, title: input.title }, next = lawful(s, input.changes);
    if (!next.ok) return tell('law_refused', { ...about, reason: next.reason });
    takeRules(s, next.rules);
    tell('law_repealed', about);
    return tell('rules_changed', { version: s.ruleVersion });
  }
  const l = own(s.laws, input.lawId);
  if (!l) return;
  const about = { law: l.id, title: l.title };
  const withdraw = (reason: string): void => { delete s.laws[l.id]; tell('law_withdrawn', { ...about, reason }); };
  switch (input.kind) {
    case 'withdraw_law': return withdraw(input.reason);
    case 'delay_law':
      if (l.delayed) return;
      l.delayed = true; l.effectTick += LAW_DELAY;
      return tell('law_delayed', about);
    case 'amend_law': {
      const next = lawful(s, input.changes);
      const no = !within(s.rules, l.announced, input.changes) ? 'it goes further than what was announced' : !next.ok ? next.reason
        : isMajor(s.rules, next.rules) && !l.major ? 'it would become a major law' : null;
      if (no) return tell('law_refused', { ...about, reason: no });
      l.changes = structuredClone(input.changes);
      return tell('law_amended', { ...about, reason: input.reason });
    }
    case 'enact_law': {
      if (s.tick < l.effectTick) return;
      const next = lawful(s, l.changes);
      if (!next.ok) return withdraw(next.reason);
      // It may have become major through a law that came between. Nobody was given notice of that.
      if (!l.major && isMajor(s.rules, next.rules)) return withdraw('it has become a major law since it was announced');
      delete s.laws[l.id];
      const old = s.rules;
      takeRules(s, next.rules);
      tell('law_enacted', about);
      tell('rules_changed', { version: s.ruleVersion });
      if (l.place) bringIn(s, old, l.changes, l.place.count, tell);
      return;
    }
  }
}

export const petition: ActionKind<'petition'> = {
  check: (s, ch, a) => {
    if ('lawId' in a) return own(s.laws, a.lawId) ? null : 'bad_target';
    if ('area' in a) { const x = s.plan?.areas[a.area]; return !x ? 'bad_target' : x.against.includes(ch.id) === (a.stance === 'against') ? 'invalid' : null; }
    if ('road' in a) { const g = s.roads?.going; return !g ? 'bad_target' : g.against.includes(ch.id) === (a.stance === 'against') ? 'invalid' : null; }
    const r = own(s.rules.offices, a.officeId), whom = own(s.characters, a.choiceId);
    return !r || r.chosenBy !== 'vote' || !own(s.offices, a.officeId) || !whom || whom.lodged ? 'bad_target' : whom === ch ? 'invalid' : null;
  },
  finish: (c, ch, a) => {
    if ('area' in a) {
      const x = c.state.plan!.areas[a.area]!;
      x.against = [...x.against.filter(id => id !== ch.id), ...(a.stance === 'against' ? [ch.id] : [])];
      note(c, 'petitioned', { area: a.area, title: `the ground for ${AREA_NAMES[a.area]}`, stance: a.stance, text: a.text });
      return settle(c.state, a.area, (type, data) => note(c, type, data), ch.id);
    }
    if ('road' in a) {
      const g = c.state.roads!.going!; g.against = [...g.against.filter(id => id !== ch.id), ...(a.stance === 'against' ? [ch.id] : [])];
      note(c, 'petitioned', { road: g.to, title: 'the road being laid', stance: a.stance, text: a.text });
      return settleRoad(c.state, (type, data) => note(c, type, data), ch.id);
    }
    if (!('lawId' in a)) {
      c.state.offices![a.officeId]!.votes[ch.id] = a.choiceId;
      return note({ ...c, targetId: a.choiceId }, 'petitioned', { office: a.officeId, title: `${c.state.characters[a.choiceId]!.name} as ${c.state.rules.offices![a.officeId]!.name}`, stance: 'for', text: a.text });
    }
    const l: Law = c.state.laws[a.lawId]!, by: Id = ch.id;
    l.petitions = [...l.petitions.filter(p => p.by !== by), { by, stance: a.stance, text: a.text, tick: c.state.tick }];
    note(c, 'petitioned', { law: l.id, title: l.title, stance: a.stance, text: a.text });
  },
};
