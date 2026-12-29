import { dayOf, own, type Building, type Character, type Id, type Input, type Pos, type WorldEvent, type WorldState } from '@metaville/shared';
import { fail } from './actions';
import { countItem, createItem, moveCoins, moveItem, newId } from './inventory';
import { holderOf } from './kinds';
import { closeOffer, closeProposal } from './market';
import { footprint, isWalkable } from './path';
import { beside } from './upkeep';

/** The run supervisor counts permanent residents separately from visitors. */
export const residentCount = (s: WorldState): number => Object.values(s.characters).filter(c => !c.visit).length;

/** How many who were sent in can live here at once. */
export const MOST_JOINED = 100;
export const MOST_COINS = 50;
const KIT = [['bread', 5], ['tool', 1]] as const;

type Of<K extends Input['kind']> = Extract<Input, { kind: K }>;

/** What a name comes down to when capitals, accents, spaces and signs are left out. */
export const foldName = (name: string): string => name.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** The IDs of people who were sent in: j and a whole number. Habit uses the number to spread people over time. */
const isJoinedId = (id: string): boolean => /^j[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id.slice(1)));

/** The coins a newcomer would be given now, at most `limit`. */
export const starterCoins = (s: WorldState, limit: number): number => Math.max(0, Math.min(MOST_COINS, Math.floor(s.treasury / 10), limit));

export const lodging = (s: WorldState): Building | undefined => ['inn', 'healer'].map(k => Object.values(s.buildings).find(b => b.kind === k && !b.site)).find(b => b);
/** Beside the inn, or as near to being looked after as the town allows. */
function door(s: WorldState): Pos {
  const at = lodging(s), by = at && beside(s, footprint(s.rules, at));
  if (by) return by;
  for (const street of [true, false]) for (let i = 0; i < s.terrain.length; i++) {
    const p = { x: i % s.width, y: Math.floor(i / s.width) };
    if (isWalkable(s, p) && (!street || s.terrain[i] === 'path')) return p;
  }
  return { x: 0, y: 0 };
}

export function arrive(s: WorldState, events: WorldEvent[], input: Of<'arrive'>): void {
  const { characterId: id, grant: { kit, coinLimit }, name, look, personality, goals, job } = input, fold = foldName(name), all = Object.values(s.characters);
  const no = !isJoinedId(id) || own(s.characters, id) || !Number.isInteger(coinLimit) || coinLimit < 0 || coinLimit > MOST_COINS || (!kit && coinLimit > 0) ? 'invalid'
    : all.filter(c => c.joined).length >= MOST_JOINED ? 'full'
      : fold === '' || all.some(c => foldName(c.name) === fold) ? 'name' : null;
  if (no) { events.push({ tick: s.tick, type: 'arrival_refused', actorId: id, data: { reason: no } }); return; }
  s.characters[id] = {
    id, name, look: { ...look }, personality, goals: [...goals], thought: '', job, homeId: lodging(s)?.id ?? null,
    pos: door(s), facing: 'down', needs: { fed: 80, energy: 100, health: 100 }, items: [], coins: 0,
    asking: {}, skills: {}, relationships: {}, status: 'awake', driver: 'routine', plan: [], current: null, lastError: null, avoid: {}, lodged: false, joined: true,
  };
  const coins = kit ? starterCoins(s, coinLimit) : 0;
  // A law may have done away with bread or tools.
  if (kit) for (const [item, qty] of KIT) if (own(s.rules.items, item)) createItem(s, { kind: 'character', id }, item, qty);
  if (coins > 0) moveCoins(s, { kind: 'treasury' }, { kind: 'character', id }, coins);
  events.push({ tick: s.tick, type: 'arrived', actorId: id, data: { name, coins, kit: kit ? 1 : 0 } });
}

/** Puts someone to bed at the inn until they are woken. Time does not touch them there, but the law does. */
export function lodge(s: WorldState, events: WorldEvent[], ch: Character, on: boolean): void {
  if (!ch.joined || ch.lodged === on) return;
  ch.lodged = on; ch.plan = []; ch.current = null;
  if (on) ch.pos = door(s);
  // Sleeping cures nothing: whoever was down when they lay down is still down.
  ch.status = on ? 'asleep' : ch.needs.health === 0 ? 'collapsed' : 'awake';
  events.push({ tick: s.tick, type: on ? 'lodged' : 'woke_up', actorId: ch.id, data: {} });
}

export function edit(ch: Character, { personality, goals }: Of<'edit_character'>): void {
  if (ch.joined) { ch.personality = personality; ch.goals = [...goals]; }
}

/** Ends all that ties someone to the town, then takes them out of it. */
export function leave(s: WorldState, events: WorldEvent[], ch: Character): void {
  if (!ch.joined && !ch.visit) return;
  const { id } = ch, me = holderOf(ch);
  for (const o of Object.values(s.offers)) if (o.by === id) closeOffer(s, o);
  for (const p of Object.values(s.proposals)) if (p.from === id || p.to === id) closeProposal(s, p);
  if (ch.items.length > 0) {
    const pile = newId(s, 'g');
    s.piles[pile] = { id: pile, pos: ch.visit ? { ...ch.pos } : door(s), items: [], day: dayOf(s.tick) };
    for (const item of new Set(ch.items.map(k => k.item))) moveItem(s, me, { kind: 'pile', id: pile }, item, countItem(s, me, item));
  }
  moveCoins(s, me, { kind: 'treasury' }, ch.coins);
  for (const x of [...Object.values(s.buildings), ...Object.values(s.nodes), ...Object.values(s.creatures)]) if (x.ownerId === id) x.ownerId = null;
  for (const l of Object.values(s.laws)) l.petitions = l.petitions.filter(p => p.by !== id);
  // Keep a dense roster for the next day's ticks. Deleting a property in place
  // makes enumeration costly for every subsequent action in a crowded town.
  const { [id]: departed, ...here } = s.characters;
  void departed;
  s.characters = here;
  const about = (a: object): boolean => Object.values(a).includes(id);
  for (const c of Object.values(s.characters)) {
    delete c.relationships[id]; delete c.spoke?.[id]; delete c.dealt?.[id];
    for (const k of Object.keys(c.avoid)) if (k.endsWith(` ${id}`)) delete c.avoid[k];
    if (c.current && about(c.current.action)) fail(s, events, c, 'bad_target');
    c.plan = c.plan.filter(a => !about(a));
  }
  events.push({ tick: s.tick, type: 'left', actorId: id, data: { name: ch.name } });
}
