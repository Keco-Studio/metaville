import { hourOf, own, type Action, type Building, type Character, type Id, type Offer, type Pos, type ResourceNode, type WorldState } from '@metaville/shared';
import { WALKING, avoidKey } from './actions';
import { fierceness, nearHouses } from './beasts';
import { mayUse, num } from './expr';
import { countItem } from './inventory';
import { holderOf, usable } from './kinds';
import { distance, footprint, isWalkable, tile } from './path';
import { int, pick } from './rng';
import { atInn, evening, shelter } from './shelter';
import { beside } from './upkeep';
import { FURNISH_PLANKS, PLENTY, plainHome } from './furnish';
import { CURES, HANDY, mendsWith } from './trades';

// Plain habits, used when no AI is driving. It looks after a character and does its job,
// reading the rules as they are now rather than assuming the ones the world began with.

type Job = { gather?: string[]; craft?: string[]; hunt?: true };
const JOBS: Record<string, Job> = {
  farmer: { gather: ['field'] }, miller: { craft: ['flour'] }, baker: { craft: ['bread'] },
  fisher: { gather: ['fishing_spot'] }, woodcutter: { gather: ['tree'] }, miner: { gather: ['ore_vein', 'rock'] },
  carpenter: { craft: ['tool', 'plank'] }, cook: { craft: ['stew', 'meal'] }, healer: { gather: ['herb_patch'], craft: ['medicine'] },
  forager: { gather: ['berry_bush', 'herb_patch'] }, hunter: { hunt: true },
};
/** First asking prices, before the market has an opinion. */
export const FIRST_PRICE: Record<string, number> = {
  grain: 2, flour: 5, bread: 8, berries: 3, fish: 4, meal: 12, wood: 3, plank: 3, stone: 3, ore: 5, tool: 15, herbs: 2, medicine: 10, meat: 6,
};
const SPARE_TO_SELL = 4;
const ENOUGH_STOCK = 16;
/** What sells slowly: a few are enough, and even one is worth offering. */
const SLOW: Record<string, number> = { tool: 3, medicine: 4 };
const enough = (item: string): number => own(SLOW, item) ?? ENOUGH_STOCK;
const BATCH = 6;
/** The health a hunter wants before facing a beast. */
const FIT = 60;
const MARGIN = 1.3;
/** The most a tool is worth to someone who can do without. */
const HANDY_WORTH = 25, PLANK_WORTH = 10;
/** Coins for each point of food that are still worth paying: 18 for a hot meal, not quite 5 for a fish. */
const FAIR_FOOD = 0.4;
const OWN_FOOD = 3;
/** What counts as a proper dish. */
const PROPER = 30;
const COMFORTABLE = 60;
/** What can be done without taking a step. */
const ON_THE_SPOT = new Set<Action['type']>(['eat', 'sleep', 'wait']);

export function routinePlan(s: WorldState, id: Id): Action[] {
  const ch = s.characters[id]!;
  for (const habit of [heal, feed, rest, equip, sell, restock, repair, furnish, work, helpTown, stay, shelter, evening, visit, shore, stroll]) {
    const plan = habit(s, ch);
    if (plan?.every(a => willing(s, ch, a))) return plan;
  }
  return willing(s, ch, { type: 'wait', ticks: 200 }) ? [{ type: 'wait', ticks: 200 }] : [];
}

/** Allowed at all, and not something that just went wrong. */
const willing = (s: WorldState, ch: Character, a: Action): boolean =>
  s.rules.actions[a.type].enabled && ![avoidKey(a), ...(ON_THE_SPOT.has(a.type) ? [] : [WALKING])].some(k => (own(ch.avoid, k) ?? 0) > s.tick);

const holds = (s: WorldState, ch: Character, item: string): number => countItem(s, holderOf(ch), item);
const nearest = <T extends { pos: Pos }>(ch: Character, xs: T[]): T | undefined => {
  let best: T | undefined, d = Infinity;
  for (const x of xs) { const e = distance(ch.pos, tile(x.pos)); if (e < d) { d = e; best = x; } }
  return best;
};

/** What is for sale, by item. Kept until another offer is made, which always takes a new id; those gone since are left out. */
const shelves = new WeakMap<WorldState['offers'], { nextId: number; by: Map<string, Offer[]> }>();
function forSale(s: WorldState, item: string): Offer[] {
  let now = shelves.get(s.offers);
  if (now?.nextId !== s.nextId) {
    shelves.set(s.offers, now = { nextId: s.nextId, by: new Map() });
    for (const id in s.offers) { const o = s.offers[id]!; if (o.side === 'sell') { const same = now.by.get(o.item); if (same) same.push(o); else now.by.set(o.item, [o]); } }
  }
  return now.by.get(item)?.filter(o => s.offers[o.id] === o) ?? [];
}

function cheapest(s: WorldState, ch: Character, item: string, value = 1): Offer | undefined {
  let best: Offer | undefined;
  if (!s.rules.actions.take_offer.enabled) return undefined;
  for (const o of forSale(s, item))
    if (o.by !== ch.id && o.unitPrice <= ch.coins && (!best || o.unitPrice / value < best.unitPrice / value) && willing(s, ch, { type: 'take_offer', offerId: o.id, qty: 1 })) best = o;
  return best;
}
const buy = (ch: Character, o: Offer, want: number): Action[] =>
  [{ type: 'take_offer', offerId: o.id, qty: Math.max(1, Math.min(want, o.qty, Math.floor(ch.coins / o.unitPrice))) }];

function heal(s: WorldState, ch: Character): Action[] | null {
  const sick = (ch.illUntil ?? ch.hurtUntil) !== undefined;
  if (ch.needs.health >= 40 && !sick) return null;
  const best = Object.entries(s.rules.items).filter(([i, d]) => d.heals >= (sick ? CURES : 1) && holds(s, ch, i) > 0).sort((a, b) => b[1].heals - a[1].heals)[0];
  if (best) return [{ type: 'eat', item: best[0] }];
  const o = own(s.rules.items, 'medicine') && cheapest(s, ch, 'medicine');
  return o ? buy(ch, o, 1) : null;
}

function feed(s: WorldState, ch: Character): Action[] | null {
  if (ch.needs.fed >= 50) return null;
  const foods = Object.entries(s.rules.items).filter(([, d]) => d.feeds > 0);
  // A proper dish they did not have last time comes first, then whatever feeds best.
  const change = ([i, d]: typeof foods[number]): boolean => i !== ch.ate && d.feeds >= PROPER;
  foods.sort((a, b) => Number(change(b)) - Number(change(a)) || b[1].feeds - a[1].feeds);
  const carried = foods.find(([i]) => holds(s, ch, i) > 0);
  if (carried && ch.ate && change(carried)) return [{ type: 'eat', item: carried[0] }];
  // People with money to spare would rather buy a proper meal than live on what they gather.
  const fair = (o: Offer | undefined): boolean => !!o && o.unitPrice <= FAIR_FOOD * (own(s.rules.items, o.item)?.feeds ?? 0);
  const treat = ch.coins >= COMFORTABLE && foods.filter(f => (f[1].feeds > (carried?.[1].feeds ?? 0) || change(f)) && !products(s, ch).includes(f[0]))
    .map(([i]) => cheapest(s, ch, i)).find(fair);
  if (treat) return buy(ch, treat, OWN_FOOD);
  if (carried) return [{ type: 'eat', item: carried[0] }];
  const offers = foods.flatMap(([i, d]) => { const o = cheapest(s, ch, i); return o ? [{ o, per: o.unitPrice / d.feeds }] : []; });
  offers.sort((a, b) => a.per - b.per);
  if (offers[0] && fair(offers[0].o)) return buy(ch, offers[0].o, OWN_FOOD);
  const wild = open(s, ch, n => (own(s.rules.items, own(s.rules.nodes, n.kind)?.item)?.feeds ?? 0) > 0);
  if (wild) return gatherAt(wild, 3);
  return offers[0] ? buy(ch, offers[0].o, OWN_FOOD) : null;
}

function rest(s: WorldState, ch: Character): Action[] | null {
  const h = hourOf(s.tick), night = h >= 21 || h < 5;
  if (ch.needs.energy >= 20 && !(night && ch.needs.energy < 80)) return null;
  return [{ type: 'sleep' }];
}

const jobOf = (ch: Character): Job => own(JOBS, ch.job) ?? {};
/** The tool this job cannot be done without. */
const jobTool = (s: WorldState, ch: Character): string | null => jobOf(ch).hunt ? HANDY : jobOf(ch).gather?.map(k => own(s.rules.nodes, k)?.tool).find(t => t) ?? null;

function equip(s: WorldState, ch: Character): Action[] | null {
  const tool = jobTool(s, ch), handy = !tool && jobOf(ch).gather !== undefined && !jobOf(ch).craft && ch.coins >= COMFORTABLE;
  if ((!tool && !handy) || holds(s, ch, tool ?? HANDY) > 0) return null;
  const o = cheapest(s, ch, tool ?? HANDY);
  return o && (tool || o.unitPrice <= HANDY_WORTH) ? buy(ch, o, 1) : null;
}

/** What this job makes, in the order it is worth making. */
const products = (s: WorldState, ch: Character): string[] => {
  const j = jobOf(ch);
  return [
    ...(j.gather ?? []).flatMap(k => own(s.rules.nodes, k)?.item ?? []),
    ...new Set((j.craft ?? []).flatMap(r => own(s.rules.recipes, r)?.out ?? [])),
    ...(j.hunt ? new Set(Object.values(s.rules.species).flatMap(k => (k.fierce ? k.drops : []))) : []),
  ];
};
function keep(s: WorldState, ch: Character, item: string): number {
  if (item === jobTool(s, ch)) return 1;
  if ((own(s.rules.items, item)?.feeds ?? 0) > 0) return OWN_FOOD;
  // Planks the carpenter still needs for tools.
  return (jobOf(ch).craft ?? []).some(r => own(own(s.rules.recipes, r)?.in ?? {}, item)) ? 2 : 0;
}
const listed = (s: WorldState, ch: Character, item: string): number =>
  forSale(s, item).reduce((n, o) => (o.by === ch.id ? n + o.qty : n), 0);
export const askingPrice = (ch: Character, item: string): number => own(ch.asking, item) ?? own(FIRST_PRICE, item) ?? 5;

function sell(s: WorldState, ch: Character): Action[] | null {
  for (const item of products(s, ch)) {
    const spare = holds(s, ch, item) - keep(s, ch, item);
    if (spare > (own(SLOW, item) ? 0 : SPARE_TO_SELL) && listed(s, ch, item) === 0)
      return [{ type: 'post_offer', side: 'sell', item, qty: spare, unitPrice: askingPrice(ch, item) }];
  }
  return null;
}

/** The recipe to work on next: whichever product is shortest in stock. */
function nextRecipe(s: WorldState, ch: Character): string | undefined {
  const stock = (r: string): number => { const out = s.rules.recipes[r]!.out; return (holds(s, ch, out) + listed(s, ch, out)) / enough(out); };
  return (jobOf(ch).craft ?? []).filter(r => own(s.rules.recipes, r) && stock(r) < 1).sort((a, b) => stock(a) - stock(b))[0];
}

function restock(s: WorldState, ch: Character): Action[] | null {
  for (const name of jobOf(ch).craft ?? []) {
    const r = own(s.rules.recipes, name);
    if (!r || (holds(s, ch, r.out) + listed(s, ch, r.out)) >= enough(r.out)) continue;
    // What all of it would cost together has to leave something to live on. What they carry was paid for too.
    const cost = Object.entries(r.in).reduce((sum, [item, n]) => sum + n * (cheapest(s, ch, item)?.unitPrice ?? own(FIRST_PRICE, item) ?? 0), 0);
    if (cost * MARGIN > askingPrice(ch, r.out) * r.qty) continue;
    // Half of what a dish needs is no use while nobody sells the other half.
    if (Object.entries(r.in).some(([item, n]) => holds(s, ch, item) < n && !products(s, ch).includes(item) && !cheapest(s, ch, item))) continue;
    for (const [item, n] of Object.entries(r.in)) {
      if (holds(s, ch, item) >= n || products(s, ch).includes(item)) continue;
      const o = cheapest(s, ch, item);
      if (o) return buy(ch, o, BATCH * n);
    }
  }
  return null;
}

/** An owner mends what has come down to this. */
const SHABBY = 75;
function repair(s: WorldState, ch: Character): Action[] | null {
  const b = Object.values(s.buildings).find(x => x.ownerId === ch.id && x.condition < SHABBY);
  if (!b) return null;
  const fit = mendsWith(s, b);
  if (fit.some(i => holds(s, ch, i) > 0)) return [{ type: 'build', repairId: b.id }];
  const o = fit.flatMap(i => cheapest(s, ch, i) ?? []).sort((x, y) => x.unitPrice - y.unitPrice)[0];
  return o ? buy(ch, o, 2) : null;
}

/** Whoever has plenty makes their home nicer, once their own work has its tools. */
function furnish(s: WorldState, ch: Character): Action[] | null {
  const home = plainHome(s, ch), have = holds(s, ch, 'plank');
  if (!home || ch.coins < PLENTY && have < FURNISH_PLANKS) return null;
  if (have >= FURNISH_PLANKS) return ch.coins >= PLENTY - 50 ? [{ type: 'build', furnishId: home.id }] : null;
  const o = cheapest(s, ch, 'plank');
  return o && o.unitPrice <= PLANK_WORTH ? buy(ch, o, FURNISH_PLANKS - have) : null;
}

/** The nearest one to gather from. How far it is comes first: that is quick to tell, and rules out most of them. */
function open(s: WorldState, ch: Character, want: (n: ResourceNode) => boolean): ResourceNode | undefined {
  let best: ResourceNode | undefined, d = Infinity;
  for (const n of Object.values(s.nodes)) {
    const e = Math.abs(n.pos.x - ch.pos.x) + Math.abs(n.pos.y - ch.pos.y);
    if (e < d && n.amount > 0 && want(n) && mayUse(s, ch.id, n.id) && willing(s, ch, { type: 'gather', targetId: n.id })) { best = n; d = e; }
  }
  return best;
}
const gatherAt = (n: ResourceNode, times: number): Action[] =>
  Array.from({ length: Math.min(times, n.amount) }, () => ({ type: 'gather', targetId: n.id }));

/** Beasts are hunted one at a time, by someone sound and with a tool, and only while the meat still sells. */
function chase(s: WorldState, ch: Character): Action[] | null {
  if (!jobOf(ch).hunt || ch.hurtUntil !== undefined || ch.needs.health < FIT || holds(s, ch, HANDY) === 0) return null;
  if (products(s, ch).every(i => holds(s, ch, i) + listed(s, ch, i) >= ENOUGH_STOCK)) return null;
  const a = nearest(ch, Object.values(s.creatures).filter(x => x.ownerId === null && fierceness(s, x) > 0 && willing(s, ch, { type: 'hunt', targetId: x.id })));
  return a ? [{ type: 'hunt', targetId: a.id }] : null;
}

function work(s: WorldState, ch: Character): Action[] | null {
  const tool = jobTool(s, ch), prey = chase(s, ch);
  if (prey) return prey;
  if (!tool || holds(s, ch, tool) > 0) for (const kind of jobOf(ch).gather ?? []) {
    const item = own(s.rules.nodes, kind)?.item;
    // Whoever makes something of it takes only what the next few pieces need.
    const uses = (jobOf(ch).craft ?? []).filter(r => own(own(s.rules.recipes, r)?.in ?? {}, item ?? ''));
    if (uses.length > 0 && (!nextRecipe(s, ch) || holds(s, ch, item!) >= s.rules.recipes[uses[0]!]!.in[item!]! * 2)) continue;
    if (!item || holds(s, ch, item) + listed(s, ch, item) >= ENOUGH_STOCK) continue;
    const n = open(s, ch, x => x.kind === kind);
    if (n) return gatherAt(n, 4);
  }
  const recipe = nextRecipe(s, ch), order = [recipe, ...(jobOf(ch).craft ?? [])];
  for (const name of order) {
    const r = own(s.rules.recipes, name);
    if (!name || !r || holds(s, ch, r.out) + listed(s, ch, r.out) >= enough(r.out)) continue;
    if (!Object.entries(r.in).every(([i, n]) => holds(s, ch, i) >= n)) continue;
    const place = r.building === null ? null : nearest(ch, Object.values(s.buildings).filter(b => b.kind === r.building && usable(s, b) && mayUse(s, ch.id, b.id)));
    if (place !== undefined) return [{ type: 'craft', recipe: name, targetId: place?.id ?? null }];
  }
  return null;
}

function helpTown(s: WorldState, ch: Character): Action[] | null {
  if (s.treasury < num(s.rules, 'work.public_wage')) return null;
  const worst = Math.min(...Object.values(s.buildings).filter(b => b.ownerId === null).map(b => b.condition));
  return worst < (ch.coins < 10 ? 100 : 70) ? [{ type: 'work_for', employerId: 'treasury', wage: 1 }] : null;
}

const pause = (s: WorldState): Action => ({ type: 'wait', ticks: int(s.rng, 30, 120) });
/** Whoever has asked for something, or been asked, stays where the other can find them. */
const stay = (s: WorldState, ch: Character): Action[] | null =>
  Object.values(s.proposals).some(p => p.from === ch.id || p.to === ch.id) ? [pause(s)] : null;
const NEIGHBOURLY = 25;
/** Now and then, over to somebody who is up and about, to stand beside them for a while. */
function visit(s: WorldState, ch: Character): Action[] | null {
  if (int(s.rng, 0, 2) > 0) return null;
  const near = Object.values(s.characters).filter(c => c.id !== ch.id && c.status === 'awake' && !c.lodged && distance(ch.pos, tile(c.pos)) <= NEIGHBOURLY);
  if (near.length === 0) return null;
  const { x, y } = pick(s.rng, near).pos, beside = [{ x: x - 1, y }, { x: x + 1, y }, { x, y: y + 1 }].filter(p => isWalkable(s, p) && !atInn(s, p) && !isTucked(s, p) && !Object.values(s.characters).some(c => c.pos.x === p.x && c.pos.y === p.y));
  return beside.length > 0 ? [{ type: 'move', to: pick(s.rng, beside) }, pause(s)] : null;
}
/** Behind a building nobody can be seen or met, and against the side of one they would stand under its eaves. */
const HIDDEN = 3;
function isTucked(s: WorldState, p: Pos): boolean {
  for (const id in s.buildings) {
    const b = s.buildings[id]!, down = p.y - b.pos.y;
    if (Math.abs(b.pos.x - p.x) >= 16 || down < -HIDDEN || down >= 16) continue;
    const r = footprint(s.rules, b);
    if (r.h > 1 && down < r.h && p.x >= r.x - (down < 0 ? 0 : 1) && p.x < r.x + r.w + (down < 0 ? 0 : 1)) return true;
  }
  return false;
}
const SHORE = 20;
/** Now and then, straight over to the water, where there is some close to the houses. */
function shore(s: WorldState, ch: Character): Action[] | null {
  if (int(s.rng, 0, 2) > 0) return null;
  const banks: Pos[] = [];
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
    let p = ch.pos;
    for (let n = 0; n < SHORE; n++) {
      const q = { x: p.x + dx, y: p.y + dy };
      if (isWalkable(s, q)) { p = q; continue; }
      if (n > 0 && s.terrain[q.y * s.width + q.x] === 'water' && nearHouses(s, p) && !atInn(s, p) && !isTucked(s, p)) banks.push(p);
      break;
    }
  }
  return banks.length > 0 ? [{ type: 'move', to: pick(s.rng, banks) }, pause(s)] : null;
}
function stroll(s: WorldState): Action[] {
  const wait = pause(s);
  const buildings: Building[] = Object.values(s.buildings);
  if (buildings.length === 0) return [wait];
  const r = footprint(s.rules, pick(s.rng, buildings)), free: Pos[] = [];
  for (let y = r.y - 2; y < r.y + r.h + 2; y++) for (let x = r.x - 2; x < r.x + r.w + 2; x++) if (isWalkable(s, { x, y })) free.push({ x, y });
  // Looked at one by one, since most will do.
  while (free.length > 0) { const to = pick(s.rng, free); if (!atInn(s, to) && !isTucked(s, to)) return [{ type: 'move', to }, wait]; free.splice(free.indexOf(to), 1); }
  return [wait];
}
