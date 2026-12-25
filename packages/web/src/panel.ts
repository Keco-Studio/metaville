import { dayOf, hourOf, type Character, type CharacterView, type Id, type WorldEvent } from '@metaville/shared';

const NEWS = 20;
export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

/** Everything from the server goes in as text, never as HTML. */
function el(tag: string, text = '', className = ''): HTMLElement {
  const e = document.createElement(tag);
  e.textContent = text;
  if (className) e.className = className;
  return e;
}
const pretty = (id: unknown): string => String(id ?? 'something').replaceAll('_', ' ');
const COUNTED = new Set(['tool', 'meal', 'plank']);
const some = (n: unknown, item: unknown): string => `${n} ${pretty(item)}${Number(n) !== 1 && COUNTED.has(String(item)) ? 's' : ''}`;
const coins = (n: unknown): string => `${Math.round(Number(n))} ${Math.round(Number(n)) === 1 ? 'coin' : 'coins'}`;

/** An event in plain words, or null if it is not worth reading. */
export function sentence(e: WorldEvent, name: (id: Id | undefined) => string): string | null {
  const a = name(e.actorId), b = name(e.targetId), d = e.data;
  switch (e.type) {
    case 'item_sold': return `${a} sold ${some(d.qty, d.item)} to ${b} for ${coins(d.total)}`;
    case 'offer_posted': return `${a} is ${d.side === 'sell' ? 'selling' : 'asking for'} ${some(d.qty, d.item)} at ${coins(d.unitPrice)} each`;
    case 'talked': return `${a} to ${b}: "${d.text}"`;
    case 'traded': return `${a} and ${b} made a swap`;
    case 'gave': return `${a} gave ${b} ${some(d.qty, d.item)}`;
    case 'hired': return `${a} hired ${b} for ${coins(d.wage)}`;
    case 'worked': return `${a} finished work for ${b} and earned ${coins(d.wage)}`;
    case 'public_work': return `${a} fixed up the town ${pretty(d.kind)} for ${coins(d.wage)}`;
    case 'building_built': return `${a} built a ${pretty(d.kind)}`;
    case 'repaired': return `${a} repaired a ${pretty(d.kind)}`;
    case 'befriended': return `${a} made friends with a ${pretty(d.species)}`;
    case 'character_collapsed': return `${a} collapsed`;
    case 'recovered': return `${a} is back on their feet`;
    case 'food_spoiled': return `${d.qty} food went bad`;
    case 'announcement': return String(d.text);
    case 'coins_minted': return `${coins(d.amount)} came into the world`;
    case 'coins_burned': return `${coins(d.amount)} left the world`;
    case 'rules_changed': return 'The rules of the world have changed';
    case 'day_start': return `Day ${d.day} begins`;
    default: return null;
  }
}

export function addNews(events: WorldEvent[], name: (id: Id | undefined) => string): void {
  const list = $('news');
  list.querySelector('.none')?.remove();
  for (const e of events) {
    const text = sentence(e, name);
    if (text) list.prepend(el('li', text));
  }
  while (list.children.length > NEWS) list.lastChild!.remove();
  if (list.children.length === 0) list.append(el('li', 'Nothing yet. The day is just beginning.', 'none'));
}

export function showPeople(people: CharacterView[], pick: (id: Id) => void): void {
  $('people').replaceChildren(...people.map(p => {
    const li = el('li'), b = el('button', p.name) as HTMLButtonElement;
    b.type = 'button'; b.dataset.id = p.id; b.onclick = () => pick(p.id);
    li.append(b);
    return li;
  }));
}
export function markPerson(id: Id | null): void {
  for (const b of $('people').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.id === id));
}

export function showClock(tick: number): void {
  const h = hourOf(tick), text = `Day ${dayOf(tick)}, ${String(h).padStart(2, '0')}:00`;
  if ($('clock').textContent !== text) $('clock').textContent = text;
}

/** Who is on screen, and under it what was just said, or else what they think. */
export function showCaption(p: CharacterView | undefined, said: string | null): void {
  const line = el('p', said ?? '', said === null ? '' : 'said');
  if (said === null && p?.thought) line.append(el('em', p.thought));
  $('caption').replaceChildren(...(p ? [el('b', p.name), document.createTextNode(`, ${p.job}: ${p.doing}`), ...(line.textContent ? [line] : [])] : []));
}

const NEEDS = [['Food', 'fed'], ['Energy', 'energy'], ['Health', 'health']] as const;

export function showDetail(c: Character | null, doing: string, stop: () => void): void {
  const at = $('detail');
  if (!c) { at.replaceChildren(); return; }
  let card = at.querySelector<HTMLElement>('#card');
  if (!card || card.dataset.id !== c.id) {
    // Built once per person, so the button keeps its focus while the numbers change.
    card = el('section', '', 'box'); card.id = 'card'; card.dataset.id = c.id; card.setAttribute('aria-label', c.name);
    const button = el('button', 'Stop following', 'box') as HTMLButtonElement;
    button.type = 'button'; button.onclick = stop;
    card.append(el('h2', `${c.name}, ${c.job}`), el('div'), button);
    at.replaceChildren(card);
  }
  const goods = new Map<string, number>();
  for (const k of c.items) goods.set(k.item, (goods.get(k.item) ?? 0) + k.qty);
  const info = card.children[1]!;
  info.replaceChildren(
    el('p', doing.charAt(0).toUpperCase() + doing.slice(1)),
    ...NEEDS.map(([label, key]) => {
      const row = el('label', label, 'need'), m = document.createElement('meter');
      m.max = 100; m.low = 25; m.high = 50; m.optimum = 100; m.value = c.needs[key];
      row.append(m);
      return row;
    }),
    el('p', `Carrying: ${[...goods].map(([i, n]) => some(n, i)).join(', ') || 'nothing'}`),
    el('p', coins(c.coins)),
  );
}
