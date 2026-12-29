import { TICKS_PER_HOUR, dayOf, hourOf, own, type Creature, type Id, type Pos, type WorldEvent, type WorldState } from '@metaville/shared';
import { leaveBare } from './bare';
import { note } from './effects';
import { countItem, createItem, destroyItem, newId } from './inventory';
import { holderOf, type ActionKind } from './kinds';
import { distance, isWalkable, tile } from './path';
import { next, pick } from './rng';
import { SPEAR, atBay, fierceness, nearHouses, preyOf } from './beasts';
import { mood, prowl } from './wits';

const STEP_EVERY = 5;
const MEAL_HOUR = 12;
const FORAGE_RANGE = 24;
const FRIEND_CHANCE = 0.4;
/** How far a companion can fall behind before it simply turns up beside its owner. */
const LOST = 12;

const companionOf = (s: WorldState, id: Id): Creature | undefined => Object.values(s.creatures).find(a => a.ownerId === id);

/** Work goes faster with a companion that is good at it. */
export const helpFactor = (s: WorldState, id: Id, skill: string): number => {
  const a = companionOf(s, id);
  return a && own(s.rules.species, a.species)?.helps === skill ? 0.75 : 1;
};

export function runCreatures(s: WorldState, events: WorldEvent[]): void {
  if (s.tick % STEP_EVERY === 0) {
    // A creature holds still for whoever is making friends with it.
    const held = new Set<Id | null>(atBay(s));
    for (const c of Object.values(s.characters)) if (c.current?.phase === 'doing' && c.current.action.type === 'befriend') held.add(c.current.action.targetId);
    for (const a of Object.values(s.creatures)) if (!held.has(a.id)) step(s, a); else if (s.wits && fierceness(s, a) > 0) mood(a, 'bay');
  }
  if (s.tick % TICKS_PER_HOUR === 0 && hourOf(s.tick) === MEAL_HOUR)
    for (const a of Object.values(s.creatures)) if (a.ownerId === null && !(s.sharper && fierceness(s, a) > 0)) forage(s, events, a);
}

const around = (p: Pos): Pos[] => [{ x: p.x, y: p.y - 1 }, { x: p.x + 1, y: p.y }, { x: p.x, y: p.y + 1 }, { x: p.x - 1, y: p.y }];

/** How many tiles a beast looks over for a way out from among houses. */
const LOOKS = 900;
/** The first step towards the nearest place that no house is near. */
function wayOff(s: WorldState, from: Pos): Pos | null {
  const seen = new Set([from.y * s.width + from.x]), next: { at: Pos; first: Pos | null }[] = [{ at: from, first: null }];
  for (let i = 0; i < next.length && i < LOOKS; i++) for (const p of around(next[i]!.at)) {
    const k = p.y * s.width + p.x; if (seen.has(k) || !isWalkable(s, p)) continue;
    const first = next[i]!.first ?? p; if (!nearHouses(s, p)) return first;
    seen.add(k); next.push({ at: p, first });
  }
  return null;
}

function step(s: WorldState, a: Creature): void {
  const owner = own(s.characters, a.ownerId);
  if (owner) {
    const d = distance(a.pos, tile(owner.pos));
    if (d <= 2) return;
    if (d > LOST) { a.pos = { ...owner.pos }; return; }
    const closer = around(a.pos).filter(p => isWalkable(s, p) && distance(p, tile(owner.pos)) < d);
    a.pos = closer[0] ?? { ...owner.pos };
    return;
  }
  if (s.wits && fierceness(s, a) > 0 && !nearHouses(s, a.pos)) return prowl(s, a);
  if (next(s.rng) < 0.5) return;
  // Where a house has gone up beside it, a beast makes off before anything else.
  if (fierceness(s, a) > 0 && nearHouses(s, a.pos)) { const p = wayOff(s, a.pos); if (p) a.pos = p; /* It is awake, and looks for another den. */ if (s.sharper) { mood(a, null); delete a.den; delete a.to; delete a.until; } return; }
  const habitat = own(s.rules.species, a.species)?.habitat, here = s.terrain[a.pos.y * s.width + a.pos.x];
  // Stays in its habitat once there, and wanders freely if the land changed under it.
  const open = around(a.pos).filter(p => (here !== habitat || s.terrain[p.y * s.width + p.x] === habitat) && isWalkable(s, p));
  if (open.length === 0) return;
  // It creeps up to within a leap of whoever it is after, and there it stays.
  const prey = preyOf(s, a), off = (p: Pos): number => Math.abs(distance(p, tile(prey!.pos)) - SPEAR);
  if (prey && off(a.pos) === 0) return;
  const better = prey ? open.filter(p => off(p) < off(a.pos)) : [];
  const to = pick(s.rng, better.length > 0 ? better : open);
  // A beast turns back before it comes near a house.
  if (fierceness(s, a) === 0 || !nearHouses(s, to)) a.pos = to;
}

function forage(s: WorldState, events: WorldEvent[], a: Creature): void {
  const kind = own(s.rules.species, a.species);
  if (!kind) return;
  const food = Object.values(s.nodes)
    .filter(n => n.amount > 0 && own(s.rules.nodes, n.kind)?.item === kind.eats && distance(a.pos, tile(n.pos)) <= FORAGE_RANGE)
    .sort((x, y) => distance(a.pos, tile(x.pos)) - distance(a.pos, tile(y.pos)))[0];
  if (!food) return;
  food.amount--; leaveBare(s, food);
  // What a beast gives has to be hunted for.
  if (kind.fierce) return;
  const id = newId(s, 'g');
  s.piles[id] = { id, pos: { ...a.pos }, items: [], day: dayOf(s.tick) };
  createItem(s, { kind: 'pile', id }, kind.drops, 1);
  events.push({ tick: s.tick, type: 'creature_dropped', actorId: a.id, targetId: id, data: { item: kind.drops } });
}

export const befriend: ActionKind<'befriend'> = {
  reach: (s, _ch, a) => {
    const t = own(s.creatures, a.targetId);
    return t ? { rect: tile(t.pos), range: 2 } : null;
  },
  check: (s, ch, a) => {
    const t = own(s.creatures, a.targetId), kind = t && own(s.rules.species, t.species);
    if (!t || !kind || t.ownerId !== null || kind.fierce) return 'bad_target';
    if (companionOf(s, ch.id)) return 'not_allowed';
    return countItem(s, holderOf(ch), kind.eats) > 0 ? null : 'no_item';
  },
  finish: (c, ch, a) => {
    const s = c.state, t = s.creatures[a.targetId]!;
    destroyItem(s, holderOf(ch), s.rules.species[t.species]!.eats, 1);
    const yes = next(s.rng) < FRIEND_CHANCE;
    if (yes) t.ownerId = ch.id;
    note(c, yes ? 'befriended' : 'befriend_failed', { species: t.species });
  },
};
