import { TICKS_PER_DAY, TICKS_PER_HOUR, own, type Action, type Character, type Creature, type Id, type Pos, type WorldEvent, type WorldState } from '@metaville/shared';
import { clampNeed, note } from './effects';
import { RULE_WORK, type RuleContext } from './expr';
import { countItem, createItem, newId, wearTool } from './inventory';
import { AVOID_TICKS, avoidKey, holderOf, type ActionKind } from './kinds';
import { isNewLand } from './needs';
import { distance, footprint, isWalkable, pathTo, tile, type Rect } from './path';
import { next, pick } from './rng';
import { HANDY, learn } from './trades';
import { bolt } from './wits';

// Beasts are the fierce kinds of creature. They keep to the wild, hurt whoever lingers beside them,
// and are hunted for what they drop. They are why a town needs hunters, and medicine.

const PROWL_EVERY = 250, STRIKES_WITHIN = 2, STRIKE_CHANCE = 0.5, STALKS_WITHIN = 7;
/** After a strike a beast keeps its distance for a while, so nobody is set upon twice by the same one. */
const CALM = 2 * TICKS_PER_HOUR;
/** Beasts come no nearer to a building than this. */
const SHY = 4;
/** A beast that comes on somebody never takes more than down to this. Whoever goes after one has no such luck: at fifteen a hunter could be wounded for ever at no cost. */
const WOUND_LEAVES = 15, WOUND_DAYS = 2;
/** How many of a kind the wild holds. Those hunted come back a few a day. */
const HOLDS = 6;
const HUNT_WEAR = 2;
/** What one beast gives. */
export const CATCH = 3;
/** How far apart hunter and beast stand. */
export const SPEAR = 2;
/** A beast turns to face a hunter who has come this near, and stands its ground. */
const AT_BAY = 6;

export const fierceness = (s: WorldState, a: Creature): number => own(s.rules.species, a.species)?.fierce ?? 0;
/** Asked for every beast and everybody about, over and over, so it makes nothing that has to be thrown away. */
export function nearHouses(s: WorldState, p: Pos): boolean {
  for (const id in s.buildings) {
    const b = s.buildings[id]!, z = b.size ?? own(s.rules.buildings, b.kind), dx = p.x - b.pos.x, dy = p.y - b.pos.y;
    if (Math.max(-dx, 0, dx - (z?.w ?? 1) + 1) + Math.max(-dy, 0, dy - (z?.h ?? 1) + 1) <= SHY) return true;
  }
  return false;
}

/** Beasts creep nearer while somebody walks by, so they are passed at more than a leap. */
const BERTH = STRIKES_WITHIN + 2, WAYS_OUT = 48, STEPS = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
/** Where to go to be out of reach of beasts: the way there that passes the fewest of them, and of those the shortest. Null where they already are safe, or can reach none. */
export function refuge(s: WorldState, from: Pos): Pos | null {
  if (nearHouses(s, from)) return null;
  const beasts = Object.values(s.creatures).filter(a => a.ownerId === null && fierceness(s, a) > 0), off = (p: Pos): number => beasts.reduce((n, a) => Math.min(n, Math.abs(a.pos.x - p.x) + Math.abs(a.pos.y - p.y)), Infinity);
  /** What a step there is worth in others: where it could strike at once, a very long way round. */
  const toll = (p: Pos): number => { const d = off(p); return d <= STRIKES_WITHIN ? 1000 : d <= BERTH ? 10 : 1; };
  /** The first safe spots that can be reached, the nearest first. */
  const edge = (wary: boolean): Pos[] => {
    const seen = new Set([from.y * s.width + from.x]), next = [from], out: Pos[] = [];
    for (let i = 0; i < next.length && out.length < WAYS_OUT; i++) for (const [dx, dy] of STEPS) {
      const q = { x: next[i]!.x + dx, y: next[i]!.y + dy }, k = q.y * s.width + q.x; if (seen.has(k) || !isWalkable(s, q)) continue;
      seen.add(k); if (nearHouses(s, q)) out.push(q); else if (!wary || off(q) > STRIKES_WITHIN) next.push(q);
    }
    return out;
  };
  let best: Pos | null = null, least = Infinity;
  for (const p of [...edge(false), ...edge(true)]) {
    // By the way they will really walk, up to where nothing can follow.
    const way = pathTo(s, from, tile(p), 0); if (!way) continue;
    const open = way.slice(0, way.findIndex(q => nearHouses(s, q))), cost = open.reduce((n, q) => n + toll(q), 0); if (cost < least) { best = p; least = cost; }
  }
  return best;
}

/** Closer than this to a beast, work is asking for a wound. */
const WARY = 6;
/** A beast beside a place, if there is one. */
export const beastBy = (s: WorldState, p: Pos, within = WARY): Creature | undefined => {
  for (const id in s.creatures) { const a = s.creatures[id]!; if (a.ownerId === null && Math.abs(a.pos.x - p.x) + Math.abs(a.pos.y - p.y) <= within && fierceness(s, a) > 0) return a; }
  return undefined;
};

/** Whom a beast is after: the nearest person who is up and about, sound, and away from the houses. */
export function preyOf(s: WorldState, a: Creature, within = STALKS_WITHIN): Character | undefined {
  if (!fierceness(s, a) || (a.calmUntil ?? 0) > s.tick) return undefined;
  let best: Character | undefined, near = within + 1;
  for (const c of Object.values(s.characters)) {
    const d = Math.abs(c.pos.x - a.pos.x) + Math.abs(c.pos.y - a.pos.y);
    if (d < near && c.status === 'awake' && !c.lodged && c.hurtUntil === undefined && !nearHouses(s, c.pos)) { best = c; near = d; }
  }
  return best;
}

/** The beasts that a hunter has found. */
export const atBay = (s: WorldState): Id[] => Object.values(s.characters).flatMap(c => {
  const a = c.current?.action.type === 'hunt' ? own(s.creatures, c.current.action.targetId) : undefined;
  return a && distance(c.pos, tile(a.pos)) <= AT_BAY ? [a.id] : [];
});

/** From this near a beast is seen by whoever is at work or resting, though not every time they might have looked up. */
const HAUNT = 20, HAUNTED = TICKS_PER_HOUR, LOOK_EVERY = 50, SEEN_WITHIN = 6, LOOKS_UP = 0.6;
/** Who sees a beast come leaves off and goes to where it does not follow. Hunters after one stand their ground, and whoever is played by a person decides alone. */
function lookUp(s: WorldState, events: WorldEvent[]): void {
  if (s.tick % LOOK_EVERY !== 0 || !isNewLand(s) || !s.rules.actions.move.enabled) return;
  for (const c of Object.values(s.characters)) {
    const at = c.current; if (c.driver === 'human' || c.status !== 'awake' || c.lodged || c.hurtUntil !== undefined || at?.phase === 'walking' || at?.action.type === 'hunt') continue;
    let by: Creature | undefined, near = SEEN_WITHIN + 1;
    for (const id in s.creatures) { const a = s.creatures[id]!, d = Math.abs(a.pos.x - c.pos.x) + Math.abs(a.pos.y - c.pos.y); if (d < near && a.ownerId === null && (a.calmUntil ?? 0) <= s.tick && fierceness(s, a) > 0) { by = a; near = d; } }
    if (!by || nearHouses(s, c.pos) || next(s.rng) >= LOOKS_UP) continue;
    const to = refuge(s, c.pos); if (!to) continue;
    // Not straight back to the same place: the beast would only come along again.
    if (at) c.avoid[avoidKey(at.action)] = s.tick + AVOID_TICKS;
    for (const id in s.nodes) if (Math.abs(s.nodes[id]!.pos.x - by.pos.x) + Math.abs(s.nodes[id]!.pos.y - by.pos.y) <= HAUNT) c.avoid[`gather ${id}`] = s.tick + HAUNTED;
    c.current = null; c.plan = [{ type: 'move', to }];
    note({ state: s, events, actorId: c.id, args: {}, work: { left: RULE_WORK }, depth: 0 }, 'backed_off', { by: by.species });
  }
}

export function runBeasts(s: WorldState, events: WorldEvent[]): void {
  lookUp(s, events);
  if (s.tick % PROWL_EVERY !== 0) return;
  const hunted = new Set(Object.values(s.characters).map(c => (c.current?.phase === 'doing' && c.current.action.type === 'hunt' ? c.current.action.targetId : null)));
  for (const a of Object.values(s.creatures)) {
    if (a.ownerId !== null || hunted.has(a.id)) continue;
    const prey = preyOf(s, a, STRIKES_WITHIN);
    if (!prey || next(s.rng) >= STRIKE_CHANCE) continue;
    a.calmUntil = s.tick + CALM;
    wound({ state: s, events, actorId: prey.id, args: {}, work: { left: RULE_WORK }, depth: 0 }, prey, a, false);
  }
}

function wound(c: RuleContext, ch: Character, a: Creature, hunting: boolean): void {
  const left = clampNeed(ch.needs.health - fierceness(c.state, a)); ch.needs.health = hunting ? left : Math.max(Math.min(ch.needs.health, WOUND_LEAVES), left);
  ch.hurtUntil = c.state.tick + WOUND_DAYS * TICKS_PER_DAY;
  note(c, 'wounded', { by: a.species, beast: a.id, hunting: hunting ? 1 : 0 });
  // Struck on the way to another beast they turn back, if the next wound could lay them low. Whoever is played by a person decides that alone.
  if (ch.driver !== 'human' && huntsForLife(c.state, ch)) dropHunt(ch, hunting);
}
const LEADS_THERE = new Set<Action['type']>(['move', 'wait', 'hunt']);
/** Gives up the first hunt still to come, with what was to follow it and the way or the wait that led only to it. What they do before that goes on. */
function dropHunt(ch: Character, fighting: boolean): void {
  // A fight that has just been fought is over by itself.
  const all = ch.current && !fighting ? [ch.current.action, ...ch.plan] : [...ch.plan]; let n = all.findIndex(a => a.type === 'hunt'); if (n < 0) return;
  while (n > 0 && LEADS_THERE.has(all[n - 1]!.type)) n--;
  if (ch.current && !fighting) { if (n === 0) ch.current = null; else n--; }
  ch.plan.length = n;
}

/** Each dawn one more of every kind that has grown scarce, and two where few are left. One hunter emptied the woods in a morning and had no living the day after. */
export function breed(s: WorldState): void {
  for (const [species, kind] of Object.entries(s.rules.species)) {
    if (!kind.fierce) continue;
    const left = Object.values(s.creatures).filter(a => a.species === species).length;
    for (let i = 0; i < (left < HOLDS / 2 ? 2 : left < HOLDS ? 1 : 0); i++) release(s, species);
  }
}

/** Lets one loose somewhere in the land it likes; a beast only where it is far from any house. */
export function release(s: WorldState, species: string): Id | null {
  const kind = s.rules.species[species]!, open: Pos[] = [];
  const houses = Object.values(s.buildings).map(b => footprint(s.rules, b)), clear = (p: Pos): boolean => !kind.fierce || houses.every(r => distance(p, r) > SHY);
  for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++)
    if (s.terrain[y * s.width + x] === kind.habitat && clear({ x, y }) && isWalkable(s, { x, y })) open.push({ x, y });
  if (open.length === 0) return null;
  const id = newId(s, 'a');
  s.creatures[id] = { id, species, pos: pick(s.rng, open), ownerId: null };
  return id;
}

/** Whether one more wound from a hunt could lay them low. */
export const huntsForLife = (s: WorldState, ch: Character): boolean => ch.needs.health <= Math.max(0, ...Object.values(s.rules.species).map(k => k.fierce ?? 0));

const practice = (ch: Character): number => own(ch.skills, 'hunting') ?? 0;

export const hunt: ActionKind<'hunt'> = {
  // To the left or right of it, so that both can be seen.
  reach: (s, ch, a) => {
    const t = own(s.creatures, a.targetId);
    if (!t) return null;
    const sides = [-SPEAR, SPEAR].map(d => ({ x: t.pos.x + d, y: t.pos.y })).filter(p => isWalkable(s, p) && isWalkable(s, { x: (p.x + t.pos.x) / 2, y: p.y }))
      .map(tile).sort((p: Rect, q: Rect) => distance(ch.pos, p) - distance(ch.pos, q));
    return sides[0] ? { rect: sides[0], range: 0 } : { rect: tile(t.pos), range: SPEAR };
  },
  check: (s, ch, a) => {
    const t = own(s.creatures, a.targetId);
    if (!t || t.ownerId !== null || !fierceness(s, t)) return 'bad_target';
    return countItem(s, holderOf(ch), HANDY) > 0 ? null : 'no_tool';
  },
  finish: (c, ch, a) => {
    const s = c.state, t = s.creatures[a.targetId]!, kind = s.rules.species[t.species]!, skill = practice(ch);
    for (let i = 0; i < HUNT_WEAR && countItem(s, holderOf(ch), HANDY) > 0; i++) wearTool(s, holderOf(ch), HANDY, own(s.rules.items, HANDY)?.wearLimit ?? null);
    // Seventy hunts, some ten days of it, make an old hand.
    // Danger and luck are separate: a good catch can still cost blood.
    const got = next(s.rng) < Math.min(0.9, 0.6 + skill * 0.04), hurt = next(s.rng) < Math.max(0.1, 0.3 - skill * 0.03);
    learn(ch, 'hunting');
    if (got) { delete s.creatures[t.id]; createItem(s, holderOf(ch), kind.drops, CATCH); }
    if (!got && s.wits) bolt(s, t);
    note(c, got ? 'hunted' : 'hunt_failed', { species: t.species, beast: t.id, ...(got ? { item: kind.drops, qty: CATCH } : {}) });
    if (hurt) wound(c, ch, t, true);
  },
};
