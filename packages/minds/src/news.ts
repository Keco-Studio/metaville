import { AREA_NAMES, type AreaUse, own, type Id, type WorldEvent, type WorldState } from '@metaville/shared';
import { quoted } from './observe';

const TALK = 8;
const WEATHER: Record<string, string> = { clear: 'The sky cleared.', rain: 'It began to rain.', storm: 'A storm broke.', drought: 'A drought began.', snow: 'It began to snow.' };
/** What people do all day, told as totals. */
const TOTALS: Record<string, string> = { item_gathered: 'Gathered', item_crafted: 'Made', item_eaten: 'Eaten', item_sold: 'Sold', town_bought: 'Bought by the town', offer_expired: 'Offered without a buyer' };

/** What happened in town, in words, for the world mind. */
const areaName = (use: unknown): string => AREA_NAMES[use as AreaUse] ?? 'something';
export function townNews(s: WorldState, events: WorldEvent[]): string[] {
  const who = (id: Id | undefined): string => quoted(own(s.characters, id)?.name ?? 'someone', 30), out: string[] = [], talk: string[] = [], totals = new Map<string, Map<string, number>>();
  for (const e of events) {
    const d = e.data, title = `"${quoted(String(d.title), 60)}"`, because = `"${quoted(String(d.reason), 300)}"`;
    if (e.type === 'offer_expired' && d.kept) continue;
    if (TOTALS[e.type]) {
      const t = totals.get(e.type) ?? new Map<string, number>();
      t.set(String(d.item), (t.get(String(d.item)) ?? 0) + Number(d.qty ?? 1)); totals.set(e.type, t);
      continue;
    }
    switch (e.type) {
      case 'talked': if (!d.hidden && !d.smalltalk) talk.push(`${who(e.actorId)} said to ${who(e.targetId)}: "${quoted(String(d.text), 120)}"`); break;
      case 'arrived': out.push(d.visiting ? `${quoted(String(d.name), 30)} is visiting.` : `${quoted(String(d.name), 30)} came to live in town.`); break;
      case 'left': out.push(`${quoted(String(d.name), 30)} left town.`); break;
      case 'character_collapsed': out.push(`${who(e.actorId)} collapsed.`); break;
      case 'office_open': out.push(`People are asked who shall be ${quoted(String(d.office), 40)}.`); break;
      case 'office_closed': out.push(`There is no ${quoted(String(d.office), 40)} any more.`); break;
      case 'nobody_chosen': out.push(`Nobody was put forward as ${quoted(String(d.office), 40)}.`); break;
      case 'elected': out.push(`${who(e.actorId)} was chosen as ${quoted(String(d.office), 40)}${d.votes ? ` with ${d.votes} ${d.votes === 1 ? 'vote' : 'votes'}` : ' by lot'}.`); break;
      case 'area_marked': out.push(`${who(e.actorId)} set ground aside for ${areaName(d.use)}, because ${quoted(String(d.why), 120)}.`); break;
      case 'area_lifted': out.push(`The ground for ${areaName(d.use)} is free again: ${d.by === 'many' ? 'more than half of the town was against it' : 'whoever plans the town thought better of it'}.`); break;
      case 'road_begun': out.push(`${who(e.actorId)} is having ${d.to === 'market' ? 'the ground round the market paved' : `a road laid from the market towards the ${d.to}`}, because ${quoted(String(d.why), 120)}.`); break;
      case 'road_finished': out.push(d.to === 'market' ? 'The ground round the market is paved.' : `The road towards the ${d.to} is finished.`); break;
      case 'road_stopped': out.push('No more is laid of the road.'); break;
      case 'plan_ended': out.push('No ground is set aside any more.'); break;
      case 'petitioned': if (d.area && !d.hidden) out.push(`${who(e.actorId)} speaks ${d.stance} ${quoted(String(d.title), 80)}: "${quoted(String(d.text), 120)}"`); if (d.office && !d.hidden) out.push(`${who(e.actorId)} wants ${quoted(String(d.title), 80)}: "${quoted(String(d.text), 120)}"`); break;
      case 'site_marked': out.push(`${who(e.actorId)} began a ${d.kind}${d.office ? ` for everyone, as ${quoted(String(d.office), 40)}` : ''}${d.why ? `, because ${quoted(String(d.why), 120)}` : ''}.`); break;
      case 'new_trade': out.push(`${who(e.actorId)} was a ${quoted(String(e.data.from), 30)} and is a ${quoted(String(e.data.to), 30)} from today.`); break;
      case 'place_sold': out.push(`${who(e.actorId)} sold a ${d.kind} they no longer used to ${who(e.targetId)}, for ${d.coins} coins.`); break;
      case 'learned_building': out.push(`${who(e.actorId)} learned to build from ${who(e.targetId)}.`); break;
      case 'building_built': out.push(`${who(e.actorId)} built a ${d.kind}.`); break;
      case 'befriended': out.push(`${who(e.actorId)} made friends with a ${d.species}.`); break;
      case 'wounded': out.push(`${who(e.actorId)} was wounded by a ${d.by}${d.hunting ? ' while hunting it' : ''}.`); break;
      case 'hunted': out.push(`${who(e.actorId)} hunted down a ${d.species}.`); break;
      case 'food_spoiled': out.push(`${d.qty} food spoiled.`); break;
      case 'weather_changed': out.push(WEATHER[String(d.weather)] ?? 'The weather changed.'); break;
      case 'season_changed': out.push(`It became ${d.season}.`); break;
      case 'disaster_warned': out.push(`A ${d.disaster} was announced: ${because}`); break;
      case 'disaster_struck': out.push(`A ${d.disaster} struck.`); break;
      case 'region_opened': out.push(`New land was opened in the ${d.side}: ${d.region}.`); break;
      case 'placed': out.push(`${d.count} ${d.what} appeared.`); break;
      case 'nature_refused': out.push(`Your wish (${d.what}) could not be met: ${quoted(String(d.reason))}.`); break;
      case 'law_announced': out.push(`The law ${title} was announced.`); break;
      case 'law_refused': out.push(`${title} was refused: ${because}`); break;
      case 'law_amended': out.push(`The law ${title} was softened: ${because}`); break;
      case 'law_delayed': out.push(`The law ${title} was put off by a minute.`); break;
      case 'law_withdrawn': out.push(`The law ${title} was withdrawn: ${because}`); break;
      case 'law_enacted': out.push(`The law ${title} took effect.`); break;
      case 'law_repealed': out.push(`The owner of the world repealed the law ${title}.`); break;
      case 'announcement': out.push(`It was announced: "${quoted(String(d.text))}"`);
    }
  }
  const sums = [...totals].map(([type, t]) => `${TOTALS[type]}: ${[...t].map(([item, n]) => `${n} ${item}`).join(', ')}.`);
  // The last lines are kept when room runs out, so what matters most comes last.
  return [...talk.slice(-TALK), ...sums, ...out];
}
