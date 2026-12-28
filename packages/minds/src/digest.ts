import { AREA_NAMES, TICKS_PER_DAY, TICKS_PER_HOUR, dayOf, hourOf, own, type Law, type RuleChange, type WorldState } from '@metaville/shared';
import { RESERVE, againstRoad, areasOf, opposed, doses, has, lacks, townSite, unwell, type Measures } from '@metaville/sim';
import { kindName, oneLine, quoted } from './observe';

export type PastLaw = {
  law: Law; outcome: 'enacted' | 'withdrawn' | 'refused' | 'failed' | 'repealed'; tick: number;
  /** Puts the rules back. */
  undo: RuleChange[];
  before: Measures | null; after: { day1: Measures | null; day3: Measures | null };
};
export type Digest = {
  now: Measures; dayAgo: Measures | null; threeDaysAgo: Measures | null;
  events: string[]; pending: Law[]; past: PastLaw[]; lastReviews: string[];
  /** How long the town has been left alone, and with what. Only for reviews. */
  rhythm: string;
};

/** Letters for each part. Together with the titles they stay under 40,000. */
const ROOM = { deciding: 1200, rules: 14_000, numbers: 3000, people: 7000, land: 2000, pending: 5000, past: 3500, events: 2500, reviews: 1000 };

/** As many lines as there is room for, from the top, and how many were left out. */
function part(title: string, lines: string[], room: number, none = 'None.'): string {
  let used = 0, n = 0;
  while (n < lines.length && used + lines[n]!.length + 1 <= room) used += lines[n++]!.length + 1;
  return [`## ${title}`, ...(lines.length > 0 ? lines.slice(0, n) : [none]), ...(n < lines.length ? [`(and ${lines.length - n} more)`] : [])].join('\n');
}
const latest = <T>(xs: T[]): T[] => [...xs].reverse();
const span = (ticks: number): string => (ticks >= TICKS_PER_DAY ? `${Math.round(ticks / TICKS_PER_DAY)} days` : `${Math.max(1, Math.round(ticks / TICKS_PER_HOUR))} hours`);

/** From this share of all coins on, what lies in the town's purse is worth a word. */
const HOARD = 0.15;
/** Coins that the town takes in and does not spend. What to do about it, if anything, is for the world mind to think of. */
function hoard(s: WorldState, { now, threeDaysAgo: was }: Digest): string[] {
  if (!was || now.treasury <= was.treasury || now.treasury < now.coins * HOARD) return [];
  const { 'tax.sale_percent': tax, 'town.spend_percent': spends } = s.rules.values, known = [...(typeof tax === 'number' ? [`The tax on sales is ${tax}%`] : []), ...(typeof spends === 'number' ? [`each morning it spends up to ${spends}% of what it has over ${RESERVE}, if there is a need`] : [])].join('; ');
  return [`The town holds ${now.treasury} of all ${now.coins} coins, ${now.treasury - was.treasury} more than three days ago, and nobody can use those while it does.${known ? ` ${known[0]!.toUpperCase()}${known.slice(1)}.` : ''}`];
}
function numbers(s: WorldState, d: Digest): string[] {
  const { now, dayAgo, threeDaysAgo } = d;
  const line = (what: string, of: (m: Measures) => number | undefined): string => {
    const was = [[dayAgo, 'a day ago'], [threeDaysAgo, 'three days ago']].flatMap(([m, when]) => { const n = m && of(m as Measures); return typeof n === 'number' ? [`${when as string} ${n}`] : []; });
    return `${what}${of(now) ?? 'none'}${was.length > 0 ? ` (${was.join(', ')})` : ''}`;
  };
  const table = (of: (m: Measures) => Record<string, number>): string => Object.keys(of(now)).map(k => line(`${k} `, m => own(of(m), k))).join('; ') || 'none';
  return [
    line('people: ', m => m.people), line('collapsed now: ', m => m.collapsed), line('ill or wounded now: ', m => m.unwell),
    line('average food, of 100: ', m => m.fed), line('average energy: ', m => m.energy), line('average health: ', m => m.health),
    line('all coins: ', m => m.coins), line('coins in the treasury: ', m => m.treasury), ...hoard(s, d), line('inequality of coins, 0 to 1: ', m => m.gini),
    line('sales in the last day: ', m => m.sales), `prices: ${table(m => m.prices)}`.slice(0, 1050), `owned by people: ${table(m => m.stocks)}`.slice(0, 1050),
  ];
}

const FOLLOWED = ['collapsed', 'unwell', 'fed', 'health', 'sales', 'gini', 'treasury'] as const;
function pastLine({ law, outcome, tick, before, after }: PastLaw): string {
  const change = (m: Measures): string => FOLLOWED.filter(k => before![k] !== undefined && m[k] !== undefined).map(k => `${k} ${before![k]} → ${m[k]}`).join(', ');
  const seen = before ? ([['After a day', after.day1], ['After three days', after.day3]] as const).flatMap(([when, m]) => (m ? [` ${when}: ${change(m)}.`] : [])).join('') : '';
  return `- "${quoted(law.title, 60)}", ${outcome} on day ${dayOf(tick)}. You promised: "${quoted(law.prediction)}"${seen}`;
}

function land(s: WorldState): string[] {
  const count = <T>(xs: T[], kind: (x: T) => string, more: (group: T[]) => string): string => {
    const groups = new Map<string, T[]>();
    for (const x of xs) groups.set(kind(x), [...(groups.get(kind(x)) ?? []), x]);
    return [...groups].map(([k, g]) => `${g.length} ${k}${more(g)}`).join('; ') || 'none';
  };
  const mean = (xs: number[]): number => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);
  return [
    `The map is ${s.width} by ${s.height}. It can grow to 192 by 192.`,
    `Growing: ${count(Object.values(s.nodes), n => n.kind, g => `, ${mean(g.map(n => n.amount))} left each`)}`.slice(0, 600),
    `Buildings: ${count(Object.values(s.buildings), b => b.kind, g => `, condition ${mean(g.map(b => b.condition))}`)}`.slice(0, 600),
    `Creatures: ${count(Object.values(s.creatures), a => a.species, g => `, ${g.filter(a => a.ownerId).length} tame`)}`.slice(0, 600),
  ];
}

/** One line for each entry of the rules, so that any of them can be named and rewritten. */
function rules(s: WorldState): string[] {
  const { triggers, actions, values, ...things } = s.rules;
  const lines = (section: string, entries: [string, unknown][]): string[] => entries.map(([k, v]) => {
    const text = `${section}.${k}: ${JSON.stringify(v)}`;
    return text.length > 700 ? `${text.slice(0, 700)}… (cut)` : text;
  });
  // What laws are mostly about comes first, in case there is no room for all.
  return [...lines('values', Object.entries(values)), ...lines('triggers', triggers.map(t => [t.id, t])), ...lines('actions', Object.entries(actions)), ...Object.entries(things).flatMap(([k, v]) => lines(k, Object.entries(v)))];
}

/** A coming law and what people say of it, in at most about `room` letters. */
export function lawLines(s: WorldState, l: Law, room: number): string[] {
  const count = (stance: string): number => l.petitions.filter(p => p.stance === stance).length;
  const lines = [
    `"${quoted(l.title, 60)}" (${l.id}), ${l.major ? 'major' : 'small'}, takes effect in ${span(l.effectTick - s.tick)}. Because: "${quoted(l.reason, room < 2000 ? 150 : 300)}" You promised: "${quoted(l.prediction, room < 2000 ? 100 : 200)}"`,
    `  changes: ${JSON.stringify(l.changes).slice(0, Math.min(1200, room / 4))}`,
    ...(l.petitions.length > 0 ? [`  in all ${count('for')} for and ${count('against')} against`] : []),
  ];
  let used = lines.reduce((n, x) => n + x.length + 1, 0);
  // Everyone has one say, the latest first.
  for (const p of latest(l.petitions.slice(-8))) {
    const line = `- ${quoted(own(s.characters, p.by)?.name ?? 'someone who left', 30)} (${p.by}) is ${p.stance} it: "${quoted(p.text)}"`;
    if ((used += line.length + 1) > room) break;
    lines.push(line);
  }
  return lines;
}
/** No single law may crowd out the others. */
const pendingLines = (s: WorldState, laws: Law[]): string[] => laws.flatMap(l => lawLines(s, l, Math.floor(ROOM.pending / laws.length)));

/** What it can do, and how its own notes about that begin. Laws and new things are known from the laws themselves. */
const KINDS: [string, RegExp | null][] = [
  ['weather', /^Sent /], ['the season', /^Turned the season /], ['a disaster', /^Announced an? [a-z]/], ['a new region', /^Opened /], ['more plants or creatures', /^Placed /], ['a law', null], ['new things to find, make or build', null],
];
const QUIET = TICKS_PER_DAY, LATELY = 8 * TICKS_PER_DAY;
/** `laws` are those that were really announced. */
export function rhythm(s: WorldState, reviews: { tick: number; text: string }[], laws: Law[]): string {
  const isLaw = (l: Law): boolean => l.changes.some(c => c.in === 'values' || c.in === 'actions' || c.in === 'triggers');
  const done = [
    ...reviews.flatMap(r => { const k = KINDS.find(([, begins]) => begins?.test(r.text)); return k ? [{ kind: k[0], tick: r.tick }] : []; }),
    ...laws.map(l => ({ kind: KINDS[isLaw(l) ? 5 : 6]![0], tick: l.announcedTick })),
  ];
  const last = Math.max(-1, ...done.map(x => x.tick)), ago = s.tick - last, untried = KINDS.map(([k]) => k).filter(k => !done.some(x => x.kind === k && s.tick - x.tick < LATELY));
  return [
    last < 0 ? 'You have not changed anything yet.' : `Your last change was ${span(ago)} ago.`,
    last < 0 || ago >= QUIET ? 'The town has been left alone for long enough: it is time for something new, unless many are in trouble.' : 'Give it time to show what it does, unless something calls for you.',
    ...(untried.length > 0 ? [`Not tried lately: ${untried.join('; ')}.`] : []),
  ].join(' ');
}

/** How many are ill or hurt, and what help there is. A town where ten of eleven were wounded was called healthy, for only single wounds were told of. */
function care(s: WorldState): string[] {
  const all = Object.values(s.characters).filter(c => !c.lodged), n = all.filter(unwell).length; if (n === 0) return [];
  const begun = Object.values(s.buildings).find(b => b.kind === 'healer' && b.site);
  return [`${n * 2 >= all.length ? 'Many are in trouble: ' : ''}${n} of ${all.length} people ${n === 1 ? 'is' : 'are'} ill or wounded. There is ${doses(s) || 'no'} medicine in town, and ${has(s, 'healer') ? 'a healing house to make more' : 'no healing house stands'}.${begun ? ` The healing house is only begun: ${begun.site!.step} of 5 steps done.` : ''}`];
}

function deciding(s: WorldState): string[] {
  const held = Object.entries(s.offices ?? {}).map(([k, o]) => `${quoted(own(s.rules.offices, k)?.name ?? k, 40)}: ${o.holders.map(id => quoted(own(s.characters, id)?.name ?? 'someone', 30)).join(', ') || 'nobody yet'}, until ${span(Math.max(0, o.until - s.tick))} from now; ${Object.keys(o.votes).length} have said whom they want.`), site = townSite(s);
  return [...care(s), ...(held.length > 0 ? held : ['Nobody decides for the town. What everyone would use is only built when one person wants it for themselves.']),
    ...areasOf(s).map(([use, a]) => `Ground for ${AREA_NAMES[use]}: ${a.w} by ${a.h} tiles, set aside because ${a.why}; ${opposed(s, a).length} speak against it.`),
    ...(s.roads ? [`Roads: ${s.roads.laid.length} tiles are paved${s.roads.going ? `, ${s.roads.going.tiles.length} more are being laid because ${s.roads.going.why}; ${againstRoad(s, s.roads.going).length} speak against it` : ''}.`] : []),
    ...(site ? [`Being built for everyone: a ${kindName(site.kind)}, ${site.site!.step} of 5 steps done.`] : []), ...lacks(s).map(x => `- ${x}`)];
}

/** Everything the world mind is told of the town, in at most 40,000 letters. What changes least comes first, so DeepSeek can reuse it. */
export function digestText(s: WorldState, d: Digest): string {
  const people = Object.values(s.characters).map(c => `${quoted(c.name, 30)} (${c.id}), ${quoted(c.job, 30)}: food ${Math.round(c.needs.fed)}, health ${Math.round(c.needs.health)}, ${c.coins} coins${c.status === 'collapsed' ? ', collapsed' : ''}${c.hurtUntil !== undefined ? ', wounded' : ''}${c.illUntil !== undefined ? ', ill' : ''}`);
  const coming = Object.values(s.disasters).map(x => `A ${x.kind} strikes in ${span(x.strikesTick - s.tick)}.`);
  return [
    part('The rules now', rules(s), ROOM.rules),
    part('Past laws', latest(d.past.map(pastLine)), ROOM.past),
    part('Your last reviews', latest(d.lastReviews.map(r => `- ${oneLine(r, 300)}`)), ROOM.reviews),
    part('Now', [`Day ${dayOf(s.tick)}, ${hourOf(s.tick)}:00. It is ${s.season}, and the weather is ${s.weather.kind}.`, ...coming], 500),
    part('The town in numbers', numbers(s, d), ROOM.numbers),
    part('Land', land(s), ROOM.land),
    part('Who decides, and what people do without', deciding(s), ROOM.deciding),
    part('People', people, ROOM.people),
    part('Coming laws', pendingLines(s, d.pending), ROOM.pending),
    part('What happened since your last review', latest(d.events.map(e => `- ${oneLine(e, 300)}`)), ROOM.events, 'Nothing worth telling.'),
  ].join('\n\n').slice(0, 40_000);
}
