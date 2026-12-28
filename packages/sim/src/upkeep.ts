import { TICKS_PER_DAY, TICKS_PER_HOUR, dayOf, hourOf, own, piecesOf, type Character, type Pos, type WorldEvent, type WorldState } from '@metaville/shared';
import { clampNeed, emit, note } from './effects';
import { RULE_WORK, num, type RuleContext } from './expr';
import { countItem, destroyItem, moveItem, newId, type Holder } from './inventory';
import { closeOffer, closeProposal } from './market';
import { HOLDS, ONE_IN, PIECES, homeCold, setPiece, usefulIn } from './furnish';
import { burnOut, chill, stoke } from './hearth';
import { breed } from './beasts';
import { growthFactor } from './nature';
import { distance, footprint, isWalkable, type Rect } from './path';
import { next } from './rng';
import { isWet } from './shelter';
import { mend } from './sickbed';
import { feel, has, isNewLand, siteOf } from './needs';
import { runOffices } from './offices';
import { runPlan } from './plan';
import { runRoads } from './roads';
import { townBuys } from './town';
import { yieldOf } from './trades';

const NEEDS_EVERY = 50;
const DAWN = 5;
/** The hour at which the town goes to the market. */
export const TOWN_SHOPS = 9;
const PILE_DAYS = 3;
const HEALTH_PER_DAY = 20;
/** A cold is a nuisance: it takes this much health a day, but never more than down to what it leaves. */
const COLD_PER_DAY = 40, COLD_LEAVES = 40, COLD_DAYS = 2;

const context = (s: WorldState, events: WorldEvent[], actorId?: string): RuleContext =>
  ({ state: s, events, actorId, args: {}, work: { left: RULE_WORK }, depth: 0 });

/** Everything that happens by itself: hunger, tiredness, rot, regrowth, wear and dawn. */
export function runUpkeep(s: WorldState, events: WorldEvent[]): void {
  if (s.tick % NEEDS_EVERY === 0) for (const ch of Object.values(s.characters)) tireAndHunger(s, events, ch);
  if (s.tick % TICKS_PER_HOUR !== 0) return;
  onTheHour(s, events);
  if (hourOf(s.tick) === TOWN_SHOPS) townBuys(context(s, events));
}
/** What the clock brings, but for what the town buys: nobody can count on that. */
export function onTheHour(s: WorldState, events: WorldEvent[]): void {
  emit(context(s, events), 'hour_start', { hour: hourOf(s.tick) });
  runOffices(s, events);
  runPlan(s, events);
  runRoads(s, events);
  if (hourOf(s.tick) === DAWN) dawn(s, events);
}

/** Whatever goes on in somebody who only lies there. */
export const ageABit = (s: WorldState, ch: Character): void => { if (s.tick % NEEDS_EVERY === 0) tireAndHunger(s, [], ch); };
function tireAndHunger(s: WorldState, events: WorldEvent[], ch: Character): void {
  if (ch.status === 'collapsed' || ch.lodged) return;
  const part = NEEDS_EVERY / TICKS_PER_DAY, n = ch.needs;
  // Checked before a good meal can heal it away.
  if (n.health === 0) return collapse(s, events, ch);
  n.fed = clampNeed(n.fed - num(s.rules, 'needs.fed_per_day') * part);
  stoke(s, ch);
  if (ch.status !== 'asleep') n.energy = clampNeed(n.energy - num(s.rules, 'needs.energy_per_day') * part);
  mend(s, ch, NEEDS_EVERY);
  if (ch.illUntil !== undefined && s.tick >= ch.illUntil) { delete ch.illUntil; note(context(s, events, ch.id), 'got_well'); }
  if (ch.hurtUntil !== undefined && s.tick >= ch.hurtUntil) { delete ch.hurtUntil; note(context(s, events, ch.id), 'healed'); }
  if (n.fed === 0) n.health = clampNeed(n.health - num(s.rules, 'needs.starve_per_day') * part);
  else if (ch.illUntil !== undefined) n.health = Math.max(Math.min(n.health, COLD_LEAVES), n.health - COLD_PER_DAY * part);
  else if (n.fed > 50 && ch.hurtUntil === undefined) n.health = clampNeed(n.health + HEALTH_PER_DAY * part);
  if (n.health === 0) return collapse(s, events, ch);
  if (n.energy === 0 && ch.status === 'awake' && s.rules.actions.sleep.enabled) {
    ch.current = null; ch.plan = [{ type: 'sleep' }];
  }
}

export function collapse(s: WorldState, events: WorldEvent[], ch: Character): void {
  if (ch.status === 'collapsed') return;
  ch.status = 'collapsed'; ch.plan = []; ch.current = null;
  if (ch.items.length > 0) {
    const id = newId(s, 'g'), me: Holder = { kind: 'character', id: ch.id };
    s.piles[id] = { id, pos: { ...ch.pos }, items: [], day: dayOf(s.tick) };
    for (const item of new Set(ch.items.map(k => k.item))) moveItem(s, me, { kind: 'pile', id }, item, countItem(s, me, item));
  }
  emit(context(s, events, ch.id), 'character_collapsed');
}

function dawn(s: WorldState, events: WorldEvent[]): void {
  spoil(s, events);
  regrow(s);
  breed(s);
  for (const b of Object.values(s.buildings)) if (!b.site) b.condition = clampNeed(b.condition - (own(s.rules.buildings, b.kind)?.decayPerDay ?? 0));
  for (const p of Object.values(s.piles)) if (dayOf(s.tick) - p.day >= PILE_DAYS) {
    for (const item of new Set(p.items.map(k => k.item))) destroyItem(s, { kind: 'pile', id: p.id }, item, countItem(s, { kind: 'pile', id: p.id }, item));
    delete s.piles[p.id];
  }
  for (const ch of Object.values(s.characters)) if (ch.status === 'collapsed') revive(s, events, ch);
  if (isNewLand(s)) { wearOut(s, events); remember(s); }
  catchColds(s, events);
  burnOut(s);
  emit(context(s, events), 'day_start', { day: dayOf(s.tick) });
  for (const ch of Object.values(s.characters)) emit(context(s, events, ch.id), 'character_day');
}

/** How much of the usual risk of a cold is left under a roof of straw, and how much of one thing is more than anyone can use. */
const HUT_COLD = 0.5, TOO_MUCH = 8;
/** Chairs, shelves and clocks do not last for ever, but what was put up in the last few days does not break. */
function wearOut(s: WorldState, events: WorldEvent[]): void {
  for (const b of Object.values(s.buildings)) for (const i of piecesOf(b)) {
    const since = b.pieces?.[i] ?? -1, days = Math.floor((s.tick - since) / TICKS_PER_DAY);
    if ((since >= 0 && days < HOLDS) || next(s.rng) * ONE_IN >= 1) continue;
    setPiece(b, i, null); note(context(s, events, b.ownerId ?? undefined), 'furniture_broke', { thing: PIECES[i]!, ...(since >= 0 ? { days } : {}) });
  }
}
/** What the last day was like, for those who might do something about it. */
function remember(s: WorldState): void {
  const wet = isWet(s), market = has(s, 'market'), healer = has(s, 'healer');
  for (const ch of Object.values(s.characters)) {
    if (ch.lodged) continue;
    if (own(s.buildings, ch.homeId)?.kind === 'hut' && ch.status === 'asleep') { feel(ch, 'rough_night'); if (wet) feel(ch, 'wet_night'); }
    const saved = siteOf(s, ch) ? ['wood', 'plank', 'stone'] : [];
    if (!market && ch.items.some(k => !saved.includes(k.item) && countItem(s, { kind: 'character', id: ch.id }, k.item) >= TOO_MUCH)) feel(ch, 'unsold');
    if (!healer && (ch.illUntil ?? ch.hurtUntil) !== undefined && countItem(s, { kind: 'character', id: ch.id }, 'medicine') === 0) feel(ch, 'untreated');
  }
}

/** Sleeping rough brings colds, wet weather more of them. At home they are fewer. */
function catchColds(s: WorldState, events: WorldEvent[]): void {
  const percent = num(s.rules, 'health.cold_percent'), wet = isWet(s);
  if (percent <= 0) return;
  for (const ch of Object.values(s.characters)) {
    if (ch.lodged || ch.illUntil !== undefined) continue;
    const home = own(s.buildings, ch.homeId), rough = ch.status === 'asleep' && !(home && distance(ch.pos, footprint(s.rules, home)) <= 1);
    if (next(s.rng) * 100 >= percent * (rough ? 1 : (home?.kind === 'hut' ? HUT_COLD : homeCold(usefulIn(home))) * chill(s, ch)) * (wet ? 2 : 1)) continue;
    ch.illUntil = s.tick + COLD_DAYS * TICKS_PER_DAY;
    note(context(s, events, ch.id), 'fell_ill', { rough: rough ? 1 : 0 });
  }
}

function spoil(s: WorldState, events: WorldEvent[]): void {
  const days = num(s.rules, 'food.spoil_days');
  if (days <= 0) return;
  let lost = 0;
  const rot = (h: Holder, items: Character['items']): boolean => {
    const old = new Map<string, number>();
    for (const k of items)
      if (dayOf(s.tick) - k.bornDay >= days && own(s.rules.items, k.item)?.tags.includes('food')) old.set(k.item, (old.get(k.item) ?? 0) + k.qty);
    // Oldest units always leave first, so counting them is enough.
    for (const [item, qty] of old) if (destroyItem(s, h, item, qty)) lost += qty;
    return old.size > 0;
  };
  for (const c of Object.values(s.characters)) rot({ kind: 'character', id: c.id }, c.items);
  for (const p of Object.values(s.piles)) rot({ kind: 'pile', id: p.id }, p.items);
  for (const o of Object.values(s.offers)) if (rot({ kind: 'offer', id: o.id }, o.items)) {
    o.qty = countItem(s, { kind: 'offer', id: o.id }, o.item);
    if (o.qty === 0) closeOffer(s, o);
  }
  // A promise that can no longer be kept is called off.
  for (const p of Object.values(s.proposals)) if (rot({ kind: 'proposal', id: p.id }, p.items)) closeProposal(s, p);
  if (lost > 0) note(context(s, events), 'food_spoiled', { qty: lost });
}

function regrow(s: WorldState): void {
  const growth = num(s.rules, 'nature.growth') * growthFactor(s);
  for (const n of Object.values(s.nodes)) {
    const rule = own(s.rules.nodes, n.kind);
    if (!rule || n.tilled) continue;
    // A part of a unit becomes a chance of a whole one.
    const by = rule.regrowPerDay * growth * yieldOf(s, n), whole = Math.floor(by);
    const extra = by > whole && next(s.rng) < by - whole ? 1 : 0;
    n.amount = Math.min(rule.max, n.amount + whole + extra);
  }
}

function revive(s: WorldState, events: WorldEvent[], ch: Character): void {
  const place = Object.values(s.buildings).find(b => b.kind === 'healer') ?? own(s.buildings, ch.homeId);
  ch.pos = (place && beside(s, footprint(s.rules, place))) ?? ch.pos;
  ch.needs = { fed: 50, energy: 50, health: 50 };
  ch.status = 'awake';
  note(context(s, events, ch.id), 'recovered');
}

/** A free tile next to a building, below it if possible. */
export function beside(s: WorldState, r: Rect): Pos | undefined {
  for (let y = r.y + r.h; y >= r.y - 1; y--) for (let x = r.x + r.w; x >= r.x - 1; x--)
    if (distance({ x, y }, r) === 1 && isWalkable(s, { x, y })) return { x, y };
  return undefined;
}
