import { TICKS_PER_DAY, own, type Building, type Character, type Id, type OfficePower, type OfficeState, type WorldEvent, type WorldState } from '@metaville/shared';
import { note } from './effects';
import { RULE_WORK } from './expr';
import { pick } from './rng';

// Who decides for the town. Whether anybody does, what they are called, how they are chosen, for how long and what they
// may do is written in the rules, and the rules are the world mind's. Here is only how such an office is filled.

/** A traveller passing through is not part of the electorate. */
export const elector = (c: Character | undefined): boolean => c?.lodged === false && !c.visit;
const people = (s: WorldState): Character[] => Object.values(s.characters).filter(elector);
/** Whether the people are being asked now. In between they can only put somebody else in that place, all but half of them together. */
export const choosing = (s: WorldState, o: OfficeState): boolean => o.until - s.tick <= TICKS_PER_DAY;
/** The office somebody holds that lets them do this. */
export function officeWith(s: WorldState, id: Id, power: OfficePower): Id | undefined {
  for (const k in s.offices) if (s.offices[k]!.holders.includes(id) && own(s.rules.offices, k)?.powers.includes(power)) return k;
  return undefined;
}
/** What is being built for everyone at an office's word. */
export const townSite = (s: WorldState): Building | undefined => { for (const id in s.buildings) { const b = s.buildings[id]!; if (b.forTown && b.site) return b; } return undefined; };

/** How many want each person, the most wanted first. Whoever rests at the inn for good neither votes nor is chosen. */
export function tally(s: WorldState, o: OfficeState): [Id, number][] {
  const n = new Map<Id, number>();
  const here = (id: Id): boolean => elector(own(s.characters, id));
  for (const [by, whom] of Object.entries(o.votes)) if (here(by) && here(whom)) n.set(whom, (n.get(whom) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]);
}

/** Once an hour: offices open and close with the law, terms end, votes are counted. */
export function runOffices(s: WorldState, events: WorldEvent[]): void {
  if (!s.rules.offices && !s.offices) return;
  const tell = (type: string, data: WorldEvent['data'], actorId?: Id): void => note({ state: s, events, ...(actorId ? { actorId } : {}), args: {}, work: { left: RULE_WORK }, depth: 0 }, type, data);
  const all = (s.offices ??= {});
  for (const k of Object.keys(all)) if (!own(s.rules.offices, k)) { delete all[k]; tell('office_closed', { office: k.replaceAll('_', ' ') }); }
  for (const [k, r] of Object.entries(s.rules.offices ?? {})) {
    const lot = r.chosenBy === 'lot';
    if (!own(all, k)) { all[k] = { holders: [], votes: {}, until: s.tick + (lot ? 0 : TICKS_PER_DAY) }; tell('office_open', { office: r.name, by: r.chosenBy }); }
    const o = all[k]!, here = people(s), votes = tally(s, o);
    o.holders = o.holders.filter(id => own(s.characters, id));
    if (o.holders.length === 0) o.until = Math.min(o.until, s.tick + TICKS_PER_DAY);
    const wanted = votes[0];
    // Between two choices, more than half of everybody can put someone else there.
    const sooner = !lot && r.seats === 1 && !choosing(s, o) && wanted !== undefined && wanted[1] * 2 > here.length && !o.holders.includes(wanted[0]);
    if (s.tick < o.until && !sooner) continue;
    let chosen: [Id, number][];
    if (lot) { const left = here.map(c => c.id); chosen = []; while (chosen.length < r.seats && left.length > 0) { const id = pick(s.rng, left); left.splice(left.indexOf(id), 1); chosen.push([id, 0]); } }
    else {
      chosen = votes.slice(0, r.seats);
      // Between those with equally many for the last seat, the lot decides.
      const least = chosen.at(-1)?.[1], tied = votes.filter(v => v[1] === least);
      if (least !== undefined && votes.length > r.seats) { chosen = votes.filter(v => v[1] > least); while (chosen.length < r.seats) { const v = pick(s.rng, tied); tied.splice(tied.indexOf(v), 1); chosen.push(v); } }
    }
    o.votes = {};
    if (chosen.length === 0) { o.holders = []; o.until = s.tick + TICKS_PER_DAY; tell('nobody_chosen', { office: r.name }); continue; }
    o.holders = chosen.map(v => v[0]); o.until = s.tick + r.days * TICKS_PER_DAY;
    for (const [id, n] of chosen) tell('elected', { office: r.name, votes: n, days: r.days }, id);
  }
  if (Object.keys(all).length === 0) delete s.offices;
}
