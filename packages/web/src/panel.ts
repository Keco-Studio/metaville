import { AREA_NAMES, asTold, type AreaUse } from '@metaville/shared';
import { TICKS_PER_DAY, TICKS_PER_HOUR, dayOf, hourOf, type CharacterView, type Detail, type Id, type ServerMessage, type WorldEvent } from '@metaville/shared';
import type { Line } from './dialogue';

const NEWS = 20;
export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

/** Everything from the server goes in as text, never as HTML. */
export function el(tag: string, text = '', className = ''): HTMLElement {
  const e = document.createElement(tag);
  e.textContent = text;
  if (className) e.className = className;
  return e;
}
const pretty = (id: unknown): string => String(id ?? 'something').replaceAll('_', ' ');
/** What people call a building. */
const place = (kind: unknown): string => (kind === 'healer' ? 'healing house' : pretty(kind)), aPlace = (kind: unknown): string => `${/^[aeiou]/.test(place(kind)) ? 'an' : 'a'} ${place(kind)}`;
const COUNTED = new Set(['tool', 'meal', 'plank', 'pie']);
/** Things whose name already means many. */
const ONE: Record<string, string> = { berries: 'berry', herbs: 'herb' };
const some = (n: unknown, item: unknown): string => `${n} ${(Number(n) === 1 && ONE[String(item)]) || pretty(item)}${Number(n) !== 1 && COUNTED.has(String(item)) ? 's' : ''}`;
const coins = (n: unknown): string => `${Math.round(Number(n))} ${Math.round(Number(n)) === 1 ? 'coin' : 'coins'}`;

const WEATHER: Record<string, string> = { clear: 'The sky is clear again', rain: 'It starts to rain', storm: 'A storm breaks over the town', drought: 'A drought begins', snow: 'It starts to snow' };
const LAND: Record<string, string> = { forest: 'a forest', meadow: 'a meadow', hills: 'hills', lake: 'a lake' };

const FEELINGS = [['a friend', 'Friends with'], ['liked', 'Likes'], ['disliked', 'Dislikes'], ['an enemy', 'An enemy of']] as const;
/** What they feel for whom, kind by kind. */
export const feelingsLine = (all: { name: string; how: string }[]): string => FEELINGS.flatMap(([how, say]) => { const names = all.filter(f => f.how === how).map(f => f.name), last = names.pop(); return last ? [`${say} ${names.length ? `${names.join(', ')} and ` : ''}${last}.`] : []; }).join(' ');

/** An event in plain words, or null if it is not worth reading. */
export function sentence(e: WorldEvent, name: (id: Id | undefined) => string): string | null {
  const a = name(e.actorId), b = name(e.targetId), d = e.data;
  if (d.hidden) return null;
  switch (e.type) {
    case 'item_sold': return d.at === undefined ? `${b} bought ${some(d.qty, d.item)} from ${a} through the market for ${coins(d.total)}` : `${b} bought ${some(d.qty, d.item)} from ${a} at the ${pretty(d.at)} for ${coins(d.total)}`;
    case 'offer_posted': return `${a} is ${d.side === 'sell' ? 'selling' : 'asking for'} ${some(d.qty, d.item)} at ${coins(d.unitPrice)} each`;
    case 'talked': return d.smalltalk ? null : `${a} to ${b}: "${d.text}"`;
    case 'traded': return d.got === 'nothing' ? `${a} gave ${b} ${d.gave}` : `${a} and ${b} made a swap`;
    case 'gave': return `${a} gave ${b} ${some(d.qty, d.item)}`;
    case 'hired': return `${a} hired ${b} for ${coins(d.wage)}`;
    case 'worked': return `${a} finished work for ${b} and earned ${coins(d.wage)}`;
    case 'town_bought': return `The town bought ${some(d.qty, d.item)} from ${a} for ${coins(d.total)}${d.use === 'repair' ? ', for repairs' : d.kept ? ` for ${b}, who can come for ${Number(d.qty) === 1 ? 'it' : 'them'}` : ` and gave ${Number(d.qty) === 1 ? 'it' : 'them'} to ${b}`}`;
    case 'public_work': return `${a} fixed up the town ${place(d.kind)} for ${coins(d.wage)}`;
    case 'office_open': return d.by === 'vote' ? `The town is to choose a ${d.office}` : `A ${d.office} is to be drawn by lot`;
    case 'office_closed': return `There is no ${d.office} any more`;
    case 'nobody_chosen': return `Nobody was put forward as ${d.office}. The town is asked again`;
    case 'elected': return `${a} is now the ${d.office}, ${d.votes ? `with ${d.votes} ${d.votes === 1 ? 'vote' : 'votes'}` : 'drawn by lot'}`;
    case 'area_marked': return `${a} set ground aside for ${AREA_NAMES[d.use as AreaUse]}, because ${d.why}`;
    case 'area_lifted': return `The ground for ${AREA_NAMES[d.use as AreaUse]} is free again: ${d.by === 'many' ? 'more than half of the town was against it' : 'whoever plans the town thought better of it'}`;
    case 'road_begun': return `${a} is having ${d.to === 'market' ? `the ground round the market paved with ${d.tiles} stones` : `a road of ${d.tiles} stones laid from the market towards the ${pretty(d.to)}`}, because ${d.why}`;
    case 'road_finished': return d.to === 'market' ? `${a} laid the last stone round the market` : `${a} laid the last stone of the road towards the ${pretty(d.to)}`;
    case 'road_stopped': return `No more is laid of the road: ${d.by === 'many' ? 'more than half of the town was against it' : d.by === 'planner' ? 'whoever plans the town thought better of it' : d.by === 'square' ? 'there is no ground left for it in the square' : 'nobody may plan the town any more, or there is no way on'}`;
    case 'plan_ended': return 'No ground is set aside any more';
    case 'site_marked': return `${a} marked out ground for ${aPlace(d.kind)}${d.office ? ` for everyone, as ${d.office}` : ''}${d.why ? `, because ${d.why}` : ''}`;
    case 'builder_invited': return `${a} asked ${b} to come and build the ${place(d.kind)}`;
    case 'learned_trade': return `${a} learned ${pretty(d.skill)} by watching ${b}`;
    case 'new_trade': return `${a} was a ${d.from} and is a ${d.to} from today`;
    case 'place_sold': return `${a} sold ${b} the ${place(d.kind)} they no longer used, for ${coins(d.coins)}`;
    case 'learned_building': return `${a} learned how to build from ${b}`;
    case 'building_built': return `${a} built ${aPlace(d.kind)}`;
    case 'first_made': return `${a} made the first ${pretty(d.item)}`;
    case 'furniture_broke': return `${d.thing} in ${a}'s home fell to pieces`;
    case 'built_on': return d.done ? `${a} finished ${d.stage}` : `${a} worked on ${d.stage}`;
    case 'furnished': return `${a} put ${d.thing} in their home`;
    case 'flute': return d.what === 'carved' ? `${a} carved a flute` : null;
    case 'skittles': return d.what === 'carved' ? `${a} carved a set of skittles` : null;
    case 'snowman': return d.step === 3 ? `${a} made a snowman` : null;
    case 'flowers': return d.what === 'plant' && d.n === 1 ? `${a} planted wild flowers by their home` : null;
    case 'garden_worked': return d.step === 1 ? `${a} dug a garden beside their house` : null;
    case 'repaired': return `${a} repaired ${aPlace(d.kind)}`;
    case 'befriended': return `${a} made friends with a ${pretty(d.species)}`;
    case 'character_collapsed': return `${a} collapsed`;
    case 'arrived': return d.visiting ? `${d.name}, a visiting ${d.visiting}, has arrived` : `${d.name} has come to live in town`;
    case 'left': return `${d.name} has left town`;
    case 'lodged': return `${a} has gone to rest at the inn`;
    case 'woke_up': return `${a} is up and about again`;
    case 'fell_ill': return `${a} has caught a cold`;
    case 'got_well': return `${a} is well again`;
    case 'wounded': return `${a} was wounded by a ${pretty(d.by)}`;
    case 'backed_off': return `${a} saw a ${pretty(d.by)} coming and tried to get away`;
    case 'healed': return d.by ? `${a}'s wound was healed by ${pretty(d.by)}` : `${a}'s wound has closed`;
    case 'hunted': return `${a} hunted down a ${pretty(d.species)}`;
    case 'hunt_failed': return `The ${pretty(d.species)} got away from ${a}`;
    case 'recovered': return `${a} is back on their feet`;
    case 'food_spoiled': return `${d.qty} food went bad`;
    case 'announcement': return String(d.text);
    case 'coins_minted': return `${coins(d.amount)} came into the world`;
    case 'coins_burned': return `${coins(d.amount)} left the world`;
    case 'law_announced': return `A new law is coming in ${d.days} ${d.days === 1 ? 'day' : 'days'}: ${d.title}`;
    case 'petitioned': return d.office ? `${a} wants ${d.title}: "${d.text}"` : `${a} speaks ${d.stance} "${d.title}": "${d.text}"`;
    case 'law_amended': return `The law "${d.title}" is softened. ${d.reason}`;
    case 'law_delayed': return `The law "${d.title}" is put off by a minute`;
    case 'law_withdrawn': return `The law "${d.title}" is dropped. ${d.reason}`;
    case 'law_enacted': return `The law "${d.title}" is now in force`;
    case 'law_repealed': return `The law "${d.title}" is repealed`;
    case 'weather_changed': return WEATHER[String(d.weather)] ?? 'The weather is changing';
    case 'season_changed': return `It is ${d.season} now`;
    case 'disaster_warned': return `A ${d.disaster} is coming in a day. ${d.reason}`;
    case 'disaster_struck': return `A ${d.disaster} has struck the town`;
    case 'region_opened': return `New land is open in the ${d.side}: ${LAND[String(d.region)] ?? d.region}`;
    case 'placed': return `${d.count} new ${pretty(d.what)} ${d.count === 1 ? 'was' : 'were'} seen near town`;
    case 'rules_changed': return 'The rules of the world have changed';
    case 'day_start': return `Day ${d.day} begins`;
    default: return null;
  }
}

export function addNews(events: WorldEvent[], name: (id: Id | undefined) => string): void {
  const list = $('news');
  list.querySelector('.none')?.remove();
  const enacted = new Set(events.filter(e => e.type === 'law_enacted' || e.type === 'law_repealed').map(e => e.tick));
  for (const e of events) {
    // A law in force says more than that some rule has changed.
    const text = e.type === 'rules_changed' && enacted.has(e.tick) ? null : sentence(e, name);
    if (!text) continue;
    // The same goods put up in two lots are one piece of news.
    if (e.type === 'offer_posted' && list.firstElementChild?.textContent === text) list.firstElementChild.remove();
    const li = el('li', text); li.dataset.line = `${e.type} ${e.actorId} ${e.tick}`;
    list.prepend(li);
  }
  while (list.children.length > NEWS) list.lastChild!.remove();
  if (list.children.length === 0) list.append(el('li', 'Nothing new yet.', 'none'));
}

/** Takes something back that was said. */
export function dropNews(what: string, id: Id, tick: number): void {
  for (const li of [...$('news').children] as HTMLElement[]) if (li.dataset.line === `${what} ${id} ${tick}`) li.remove();
  $('heard').textContent = '';
}

/** Roughly how long until something. */
export function until(ticks: number): string {
  const days = ticks >= TICKS_PER_DAY ? Math.round(ticks / TICKS_PER_DAY) : 0, hours = Math.round(ticks / TICKS_PER_HOUR);
  return days >= 1 ? `in ${days} ${days === 1 ? 'day' : 'days'}` : hours >= 1 ? `in ${hours} ${hours === 1 ? 'hour' : 'hours'}` : 'within the hour';
}
let shown = '';
/** Laws and disasters on their way. Built again only when a word of it changes. */
export function showComing(m: Extract<ServerMessage, { t: 'laws' }>, tick: number, name: (id: Id | undefined) => string): void {
  const items = [
    ...m.disasters.map(d => [`A ${d.kind}`, until(d.strikesTick - tick)]),
    ...m.laws.map(l => {
      const count = (stance: string): number => l.petitions.filter(p => p.stance === stance).length;
      return [l.title, `${until(l.effectTick - tick)}. ${l.reason}`, ...(l.petitions.length > 0 ? [`${count('for')} for, ${count('against')} against`] : []), ...l.petitions.slice(-2).map(p => `${name(p.by)}, ${p.stance}: "${p.text}"`)];
    }),
  ], text = JSON.stringify(items);
  if (text === shown) return;
  shown = text;
  $('coming').hidden = items.length === 0;
  $('coming').querySelector('ul')!.replaceChildren(...items.map(([title, ...lines]) => { const li = el('li'); li.append(el('p', title, 'title'), ...lines.map(l => el('p', l))); return li; }));
}

let decided = '';
/** Who decides for the town, once the laws let somebody. */
export function showDeciding(m: Extract<ServerMessage, { t: 'laws' }>, tick: number, name: (id: Id | undefined) => string): void {
  const items = (m.offices ?? []).map(o => [`${o.name}: ${o.holders.map(name).join(', ') || 'nobody yet'}`, `${o.holders.length > 0 ? 'Chosen again' : 'The votes are counted'} ${until(o.until - tick)}`, ...(o.votes.length > 0 ? [o.votes.map(([id, n]) => `${n} for ${name(id)}`).join(', ')] : [])]).concat((m.areas ?? []).map(a => [`Ground for ${AREA_NAMES[a.use]}`, `When it was marked out: ${a.why}${a.against > 0 ? `. ${a.against} ${a.against === 1 ? 'speaks' : 'speak'} against it` : ''}`]), (m.areas ?? []).length > 0 ? [['On that ground', 'Only what belongs there is built. What stands there already may stay and be repaired, but not built anew.']] : []), text = JSON.stringify(items);
  if (text === decided) return;
  decided = text;
  let box = document.getElementById('deciding');
  if (!box) { box = el('section', undefined, 'box'); box.id = 'deciding'; box.setAttribute('aria-label', 'Who decides'); box.append(el('h2', 'Who decides'), el('ul')); $('coming').before(box); }
  box.hidden = items.length === 0;
  box.querySelector('ul')!.replaceChildren(...items.map(([title, ...lines]) => { const li = el('li'); li.append(el('p', title, 'title'), ...lines.map(l => el('p', l))); return li; }));
}

export function showPeople(people: CharacterView[], pick: (id: Id) => void): void {
  $('people').replaceChildren(...people.map(p => {
    const li = el('li'), b = el('button', p.visiting ? `${p.name} · visiting` : p.name) as HTMLButtonElement;
    b.type = 'button'; b.dataset.id = p.id; b.onclick = () => pick(p.id);
    li.append(b);
    return li;
  }));
}
export function markPerson(id: Id | null): void {
  for (const b of $('people').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.id === id));
}

export const when = (tick: number): string => `Day ${dayOf(tick)}, ${String(hourOf(tick)).padStart(2, '0')}:00`;
export function showClock(tick: number): void {
  const text = when(tick);
  if ($('clock').textContent !== text) $('clock').textContent = text;
}

/** Who is on screen and what is going on with them. */
export function showCaption(p: CharacterView | undefined, scene: string | null): void {
  const text = p ? scene ?? `${p.name}, ${p.job}: ${p.doing}` : '';
  if ($('doing').textContent === text) return;
  $('doing').replaceChildren(...(p && text.startsWith(p.name) ? [el('b', p.name), document.createTextNode(text.slice(p.name.length))] : [document.createTextNode(text)]));
}

let spoken: Line | null = null;
/** The line being said, as far as it has been typed. The box has its full size from the start. */
export function showLine(now: { line: Line; shown: number } | null, name: (id: Id | undefined) => string): void {
  const line = now?.line ?? null, box = $('line');
  if (line !== spoken) {
    spoken = line;
    box.hidden = $('plate').hidden = !line;
    if (!line) for (const part of box.children) part.textContent = '';
    if (line) {
      box.className = line.kind; $('plate').textContent = name(line.who);
      // Read out once, whole.
      $('heard').textContent = `${name(line.who)} ${line.kind === 'speech' ? 'says' : 'thinks'}: ${line.text}`;
    }
  }
  if (!now) return;
  const [typed, rest] = box.children as unknown as [HTMLElement, HTMLElement];
  if (typed.textContent!.length === now.shown && rest.textContent!.length === now.line.text.length - now.shown && now.line.text.startsWith(typed.textContent!)) return;
  typed.textContent = now.line.text.slice(0, now.shown); rest.textContent = now.line.text.slice(now.shown);
}

const NEEDS = [['Food', 'fed'], ['Energy', 'energy'], ['Health', 'health']] as const;

export function showDetail(d: Detail | null, doing: string, name: (id: Id | undefined) => string, stop: () => void): void {
  const at = $('detail');
  if (!d) { at.replaceChildren(); return; }
  const c = d.character;
  let card = at.querySelector<HTMLElement>('#card'), fresh = false;
  if (!card || card.dataset.id !== c.id) {
    // Built once per person, so the button keeps its focus and their past stays open while the numbers change.
    card = el('section', '', 'box'); card.id = 'card'; card.dataset.id = c.id; card.setAttribute('aria-label', c.name);
    const button = el('button', 'Stop following', 'box') as HTMLButtonElement, past = el('details');
    button.type = 'button'; button.onclick = stop;
    past.append(el('summary', 'Their past'), el('div'));
    // The way back stands beside the name, where a phone shows it without scrolling.
    const top = el('header'); top.style.cssText = 'display:flex;align-items:start;justify-content:space-between;gap:8px'; button.style.cssText = 'flex:none;min-height:40px';
    top.append(el('h2', `${c.name}, ${c.job}`), button);
    card.append(top, el('div'), past);
    at.replaceChildren(card);
    fresh = true;
  }
  // They may take up another trade while they are watched.
  const head = card.querySelector('h2')!, title = `${c.name}, ${c.job}`; if (head.textContent !== title) head.textContent = title;
  const goods = new Map<string, number>();
  for (const k of c.items) goods.set(k.item, (goods.get(k.item) ?? 0) + k.qty);
  const thought = el('p'); thought.append(el('em', c.thought));
  card.children[1]!.replaceChildren(
    ...(c.driver === 'human' ? [el('p', 'Played by a person')] : []), ...(c.personality ? [el('p', c.personality)] : []),
    el('p', doing.charAt(0).toUpperCase() + doing.slice(1)),
    ...(c.ill ? [el('p', 'Has a cold')] : []), ...(c.hurt ? [el('p', 'Wounded by a beast')] : []),
    ...(d.plan.length > 0 ? [el('p', `Then: ${d.plan.join(', ')}`)] : []),
    ...NEEDS.map(([label, key]) => {
      const row = el('label', label, 'need'), m = document.createElement('meter');
      m.max = 100; m.low = 25; m.high = 50; m.optimum = 100; m.value = c.needs[key];
      row.append(m);
      return row;
    }),
    el('p', `Carrying: ${[...goods].map(([i, n]) => some(n, i)).join(', ') || 'nothing'}`),
    ...(d.waiting ?? []).map(w => el('p', `${w.gift ? 'Paid for by the town' : 'Ordered'}, and waiting at the ${w.at}: ${some(w.qty, w.item)}`)),
    el('p', coins(c.coins)),
    ...(c.thought && c.driver === 'ai' ? [thought] : []),
    ...c.goals.slice(0, 2).map(g => el('p', `Wants to ${asTold(g)}`)),
    ...(d.feelings.length > 0 ? [el('p', feelingsLine(d.feelings))] : []),
  );
  // Whoever tapped a name far down the panel would otherwise see nothing happen. On a phone only the panel scrolls, and only a filled card is as high as it will be.
  if (fresh) { const panel = $('panel'); panel.scrollTop += card.getBoundingClientRect().top - panel.getBoundingClientRect().top - 8; }
  const lines = [...d.diary.map(t => `Diary: ${t}`), ...d.past.flatMap(e => { const x = sentence(e, name); return x ? [`${when(e.tick)}: ${x}`] : []; })], box = card.children[2]!.children[1] as HTMLElement, key = JSON.stringify(lines);
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  box.replaceChildren(...(lines.length > 0 ? lines : ['Nothing to tell yet.']).map(l => el('p', l)));
}
