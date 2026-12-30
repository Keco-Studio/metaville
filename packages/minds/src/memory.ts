import { AREA_NAMES, type AreaUse, TICKS_PER_DAY, hourOf, own, type Id, type WorldEvent, type WorldState } from '@metaville/shared';
import type { MemoryStore } from './budget';
import { aKind, kindName, quoted, type Recall } from './observe';

const RECENT = 12, DAYS = 3, LOOK_BACK = 300, PAID = 6;

/** The event as this character would tell it, or null if it is not theirs to tell or not worth it. */
export function retell(s: WorldState, e: WorldEvent, id: Id): string | null {
  const mine = e.actorId === id;
  if (!mine && e.targetId !== id) return null;
  const who = own(s.characters, mine ? e.targetId : e.actorId), them = who ? quoted(who.name, 30) : 'someone who left';
  const d = e.data, thing = `${d.qty} ${d.item}`, text = `"${quoted(String(d.text))}"`;
  switch (e.type) {
    case 'item_sold': if (d.kept) return mine ? `You left ${thing} at the market for ${them}, who had ordered it, for ${d.total} coins.` : `${them} brought ${thing} you had ordered for ${d.total} coins. It waits for you at the market.`; return mine ? `You sold ${thing} to ${them} for ${d.total} coins.` : `You bought ${thing} from ${them} for ${d.total} coins.`;
    case 'talked': if (d.hidden) return `You talked with ${them}.`; return mine ? `You said to ${them}: ${text}` : `${them} said to you: ${text}`;
    case 'town_bought': return mine ? `The town bought ${thing} from you for ${d.total} coins.` : d.kept ? `The town bought ${thing} for you. It waits for you at the ${d.at}.` : `The town bought ${thing} and gave it to you.`;
    case 'gave': return mine ? `You gave ${thing} to ${them}.` : `${them} gave you ${thing}.`;
    case 'traded': if (d.got === 'nothing') return mine ? `You gave ${them} ${d.gave}.` : `${them} gave you ${d.gave}.`;
      return `You and ${them} made a swap${d.got ? `: you gave ${mine ? d.gave : d.got} and got ${mine ? d.got : d.gave}` : ''}.`;
    case 'place_sold': return mine ? `You sold your ${kindName(String(d.kind))} to ${them} for ${d.coins} coins.` : `You bought the ${kindName(String(d.kind))} of ${them} for ${d.coins} coins.`;
    case 'trade_proposed': if (d.kind) return mine ? `You offered ${them} ${d.coins} coins for their ${kindName(String(d.kind))}.` : `${them} offered you ${d.coins} coins for your ${kindName(String(d.kind))}.`; return mine ? 'You proposed a trade.' : `${them} proposed a trade to you.`;
    case 'builder_invited': return mine ? `You asked ${them} to come and build the ${kindName(String(d.kind))}.` : `${them} asked you to come and build their ${kindName(String(d.kind))}.`;
    case 'learned_trade': return mine ? `You learned ${d.skill} by watching ${them} work.` : `${them} learned ${d.skill} by watching you work.`;
    case 'learned_building': return mine ? `You learned to build from ${them}.` : `${them} learned to build from you.`;
    case 'work_proposed': return mine ? `You asked ${them} for work at ${d.wage} coins.` : `${them} asked you for work at ${d.wage} coins.`;
    case 'hired': return mine ? `You hired ${them} for ${d.wage} coins.` : `${them} hired you for ${d.wage} coins.`;
    case 'worked': return mine ? `You finished the work for ${them} and were paid ${d.wage} coins.` : `${them} finished the work for you and was paid ${d.wage} coins.`;
  }
  if (e.type === 'petitioned' && d.office) return mine ? `You spoke for ${quoted(String(d.title), 80)}: "${quoted(String(d.text))}"` : `${them} wants ${quoted(String(d.title), 80)}: "${quoted(String(d.text))}"`;
  if (e.type === 'petitioned' && d.area) return mine ? `You spoke ${d.stance} ${quoted(String(d.title), 80)}: "${quoted(String(d.text))}"` : null;
  if (!mine) return null;
  switch (e.type) {
    case 'public_work': return `You repaired the ${kindName(String(d.kind))} for the town and were paid ${d.wage} coins.`;
    case 'new_trade': return `You gave up being a ${quoted(String(d.from), 30)} and took up the trade of a ${quoted(String(d.to), 30)}.`;
    case 'item_gathered': return `You gathered ${thing}.`;
    case 'item_crafted': return `You made ${thing}.`;
    case 'item_eaten': return `You ate ${d.item}.`;
    case 'picked_up': return 'You picked up what lay on the ground.';
    case 'offer_posted': return `You offered to ${d.side} ${thing} at ${d.unitPrice} each.`;
    case 'offer_withdrawn': return d.kept ? d.gift ? `You fetched ${thing} that the town had paid for.` : `You fetched ${thing} that you had ordered from the market.` : `You took back ${thing} from the market.`;
    case 'offer_expired': return d.kept ? `You never came for ${thing} that waited for you, and it was put on the ground beside the counter.` : `Your offer of ${thing} ended without a buyer.`;
    case 'building_built': return `You built a ${d.kind}.`;
    case 'site_marked': return `You marked out ground for a ${kindName(String(d.kind))}${d.why ? `: ${quoted(String(d.why), 120)}` : ''}.`;
    case 'site_worked': return d.stepped ? `You built on at the ${kindName(String(d.kind))}: step ${d.step} of 5.` : `You brought ${d.brought} things for the ${kindName(String(d.kind))}.`;
    case 'furniture_broke': return `${d.thing} in your home fell to pieces${d.days ? ` after ${d.days} days` : ''}.`.replace(/^./, x => x.toUpperCase());
    case 'built_on': return d.done ? `You finished ${d.stage} at home.` : `You worked on ${d.stage} at home.`;
    case 'furnished': return `You put ${d.thing} in your home.`;
    case 'flute': return d.what === 'carved' ? 'You carved yourself a flute.' : d.what === 'split' ? 'Your flute split.' : null;
    case 'skittles': return d.what === 'carved' ? 'You carved yourself a set of skittles.' : d.what === 'split' ? 'Your skittles split.' : null;
    case 'snowman': return d.step === 3 ? 'You made a snowman beside your home.' : null;
    case 'flowers': return d.what === 'plant' && d.n === 1 ? 'You planted flowers before your house.' : null;
    case 'garden_worked': return d.step === 1 ? 'You dug a garden beside your house.' : d.step === 2 ? 'You sowed your garden.' : null;
    case 'repaired': return `You repaired ${aKind(String(d.kind))}.`;
    case 'befriended': return `You made friends with a ${d.species}.`;
    case 'befriend_failed': return `A ${d.species} took your food and ran.`;
    case 'character_collapsed': return 'You collapsed and lost what you carried.';
    case 'arrived': return `You came to live in this town${d.coins ? ` with ${d.coins} coins from its treasury` : ''}.`;
    case 'lodged': return 'You went to rest at the inn for a while.';
    case 'woke_up': return 'You woke at the inn.';
    case 'fell_ill': return d.rough ? 'You caught a cold from sleeping outdoors.' : 'You caught a cold.';
    case 'got_well': return d.by ? `The ${d.by} cured your cold.` : 'Your cold has passed.';
    case 'wounded': return d.hunting ? `The ${d.by} you hunted wounded you.` : `A ${d.by} attacked and wounded you.`;
    case 'backed_off': return `You saw a ${d.by} come close, left what you were doing and made for the houses.`;
    case 'healed': return d.by ? `The ${d.by} healed your wound.` : 'Your wound has closed.';
    case 'hunted': return `You hunted down a ${d.species} and got ${d.qty} ${d.item}.`;
    case 'hunt_failed': return `The ${d.species} you hunted got away.`;
    case 'road_begun': return `You had ${d.to === 'market' ? 'the ground round the market paved' : `a road laid from the market towards the ${kindName(String(d.to))}`}, because ${d.why}.`;
    case 'area_marked': return `You set ground aside for ${AREA_NAMES[d.use as AreaUse]}, because ${d.why}.`;
    case 'elected': return `You were chosen as ${quoted(String(d.office), 40)}, for ${d.days} days.`;
    case 'recovered': return 'You woke at the healer.';
    default: return null;
  }
}

/** Events in words. The same thing done again and again is one line. */
export function tellAll(s: WorldState, events: WorldEvent[], id: Id): string[] {
  const out: { line: string; times: number }[] = [];
  for (const e of events) {
    const line = retell(s, e, id), last = out.at(-1);
    if (line === null) continue;
    if (last?.line === line) last.times++; else out.push({ line, times: 1 });
  }
  return out.map(({ line, times }) => (times > 1 ? `${line} (${times} times)` : line));
}

/** `after` leaves out what happened up to then. */
export function recall(store: MemoryStore, s: WorldState, id: Id, after = 0): Recall {
  const handover = store.handover?.(id), events = store.eventsAbout(id, Math.max(after, s.tick - TICKS_PER_DAY), LOOK_BACK);
  // A debt was paid twice, because neither side remembered the first time.
  const paid = events.filter(e => e.type === 'gave' || (e.type === 'traded' && e.data.got === 'nothing')).slice(-PAID).flatMap(e => { const line = retell(s, e, id); return line ? [`At ${String(hourOf(e.tick)).padStart(2, '0')}:00 ${line.startsWith('You ') ? `y${line.slice(1)}` : line}`] : []; });
  return {
    ...(handover && handover.tick > after ? { handover: handover.text } : {}),
    days: store.days(id, DAYS), notes: store.notes(id),
    recent: tellAll(s, events, id).slice(-RECENT), ...(paid.length > 0 ? { paid } : {}),
  };
}

/** A day in plain words, for when the AI cannot write one. The latest things are kept. */
export function plainSummary(day: number, events: string[]): string {
  let text = '';
  for (const line of [...events].reverse()) { if (text.length + line.length > 370) break; text = `${line} ${text}`; }
  return `Day ${day}. ${text || 'Nothing much happened.'}`.trim();
}

/** Keep the words and bargains that might matter tomorrow ahead of repeated chores. */
export function actedMyself(s: WorldState, id: Id, from: number, to: number, events: WorldEvent[]): string {
  const spoken: string[] = [], deals: string[] = [], chores = new Map<string, number>();
  for (const e of events) {
    if (e.tick < from || e.tick > to || e.data.hidden) continue;
    if (e.actorId !== id && !(e.targetId === id && ['item_sold', 'place_sold', 'traded', 'hired', 'worked', 'town_bought'].includes(e.type))) continue;
    const line = e.type === 'petitioned' && !e.data.office && !e.data.area ? 'You petitioned ' + e.data.stance + ' the law: "' + quoted(String(e.data.text)) + '".' : retell(s, e, id);
    if (!line) continue;
    if (e.type === 'talked' || e.type === 'petitioned') spoken.push(line);
    else if (['item_sold', 'place_sold', 'gave', 'traded', 'trade_proposed', 'work_proposed', 'hired', 'worked', 'offer_posted'].includes(e.type)) deals.push(line);
    else if (['item_gathered', 'item_crafted', 'item_eaten', 'picked_up', 'building_built', 'repaired', 'furnished', 'built_on', 'befriended', 'public_work', 'town_bought'].includes(e.type))
      chores.set(line, (chores.get(line) ?? 0) + 1);
  }
  // Each kind has room of its own first. What is left over goes to whatever did not fit.
  const vows = spoken.filter(l => VOW.test(l)).reverse(), chat = spoken.filter(l => !VOW.test(l)).reverse(), kept: string[] = [];
  let used = START.length;
  const add = (lines: string[], upTo: number): void => { for (const l of lines) if (!kept.includes(l) && used + 1 + l.length <= upTo) { kept.push(l); used += 1 + l.length; } };
  const groups: [string[], number][] = [[vows, 300], [often(deals.reverse()), 440], [often([...chores].flatMap(([l, n]) => Array<string>(n).fill(l))), 500], [chat, 600]];
  for (const [lines, upTo] of groups) add(lines, upTo);
  for (const [lines] of groups) add(lines, 600);
  return kept.length > 0 ? `${START} ${kept.join(' ')}` : '';
}
const START = 'You decided for yourself.';
/** Words that bind someone. A guess, and only used to choose what is told first. */
const VOW = /\b(promis\w*|will|shall|won't|owe|swear|tomorrow|tonight|deal|agreed?|lend|pay|bring)\b|\b(i|we)'ll\b/i;
const often = (lines: string[]): string[] => [...new Set(lines)].map(l => { const n = lines.filter(x => x === l).length; return n > 1 ? `${l} (${n} times)` : l; });
