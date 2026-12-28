import { RESERVE } from './town';
import { TICKS_PER_DAY, own, type Action, type Building, type Character, type Id, type Pos, type RoadWork, type WorldEvent, type WorldState } from '@metaville/shared';
import { note } from './effects';
import { RULE_WORK } from './expr';
import { countItem, destroyItem, moveCoins } from './inventory';
import { holderOf, usable } from './kinds';
import { officeWith } from './offices';
import { distance, footprint, isWalkable, pathTo, paved, stepTicks, tile } from './path';
import { fee } from './sites';

// A road is called for by the ways people really go to work and to trade, chosen by whoever may plan the town, and laid
// a tile at a time by anybody who brings a stone. The town pays for the stone and the work of each tile once it lies there.

/** For how long a journey counts, how many are kept, and how short a way is no journey. */
const COUNTED = 3 * TICKS_PER_DAY, KEPT = 600, SHORT = 6;
/** What it takes for a road: how many different people it would help, how often, by how many ticks each time, and how long it may be. */
const PEOPLE = 4, TIMES = 15, WORTH = 6, LONG = 45, LEAST = 5;
/** A tile takes this long to lay. */
export const PAVE_TICKS = 300;
/** How many steps a laid stone bears before it has worked loose: about a month where most people walk, which is what a small town can pay to mend. */
export const BEARS = 15_000;
/** The most the town gives for a stone, what it reckons one is worth where none is for sale, and what it keeps back. */
const DEAREST = 8, USUAL = 5, REST = 3 * TICKS_PER_DAY;

const USEFUL = new Set<Action['type']>(['gather', 'craft', 'trade', 'take_offer', 'post_offer', 'work_for', 'give', 'build']);
/** To take back what one had for sale is none of it. */
const TRADING = new Set<Action['type']>(['trade', 'take_offer', 'post_offer']);
const mayPlan = (s: WorldState): boolean => Object.values(s.rules.offices ?? {}).some(o => o.powers.includes('plan'));
/** Whether the way somebody sets out on is one to remember: only where somebody may do something about it. */
export const counts = (s: WorldState, a: Action): boolean => USEFUL.has(a.type) && mayPlan(s);
/** Someone went a way and did there what they went for. Walks for their own sake never come here. */
export function remember(s: WorldState, ch: Character, from: Pos, a: Action): void {
  if (distance(ch.pos, tile(from)) < SHORT) return;
  const all = (s.journeys ??= []); all.push({ by: ch.id, from: { ...from }, to: { ...ch.pos }, tick: s.tick, ...(TRADING.has(a.type) && !(a.type === 'take_offer' && own(s.offers, a.offerId)?.by === ch.id) ? { trade: true as const } : {}) });
  while (all.length > KEPT || (all[0] && all[0].tick <= s.tick - COUNTED)) all.shift();
}

/** The ground a road may take: not a field, nor what lies or stands in the way. */
function clearOfFields(s: WorldState): WorldState {
  const land: WorldState = { ...s, terrain: s.terrain.slice() };
  for (const n of Object.values(s.nodes)) for (let y = n.pos.y; y < n.pos.y + (n.kind === 'field' ? 2 : 1); y++) for (let x = n.pos.x - (n.kind === 'field' ? 2 : 0); x <= n.pos.x + (n.kind === 'field' ? 2 : 0); x++)
    if (x >= 0 && y >= 0 && x < s.width && y < s.height) land.terrain[y * s.width + x] = 'wall';
  return land;
}
const isLaid = (s: WorldState, p: Pos): boolean => s.roads?.laid.includes(p.y * s.width + p.x) ?? false;

/** How many ticks a journey would take: straight there, or onto this way, along it, and off again, with stones on these of its tiles. */
function takes(path: Pos[], stones: (p: Pos) => boolean, from: Pos, to: Pos, pace: { on: number; off: number }): number {
  const straight = (a: Pos, b: Pos): number => pace.off * (Math.abs(a.x - b.x) + Math.abs(a.y - b.y));
  let best = straight(from, to);
  for (const way of [path, [...path].reverse()]) { let here = Infinity; for (const p of way) { here = Math.min(here + (stones(p) ? pace.on : pace.off), straight(from, p)); best = Math.min(best, here + straight(p, to)); } }
  return best;
}
export type Road = { to: Id; tiles: Pos[]; why: string };
const found = new WeakMap<WorldState, { tick: number; all: Road[] }>();
/** The roads that are called for, the most useful first: from the market towards some other place, as far as the town can pay, or on from what has been laid. A hut is no place to pave a way to: it will be gone. */
export function roadsWanted(s: WorldState): Road[] {
  const hit = found.get(s); if (hit?.tick === s.tick) return hit.all;
  const all: (Road & { good: number })[] = [], recent = (s.journeys ?? []).filter(j => j.tick > s.tick - COUNTED && own(s.characters, j.by)), market = Object.values(s.buildings).find(b => b.kind === 'market' && usable(s, b)), purse = Math.floor((s.treasury - RESERVE) / tilePay(s));
  if (market && purse >= LEAST && recent.length >= TIMES) {
    const land = clearOfFields(s), door = (b: Building): Pos | undefined => { const r = footprint(s.rules, b), mid = r.x + (r.w >> 1); return [...Array(r.w).keys()].map(i => ({ x: r.x + i, y: r.y + r.h })).sort((p, q) => Math.abs(p.x - mid) - Math.abs(q.x - mid)).find(p => isWalkable(land, p)); };
    const start = door(market), pace = stepTicks(s, 1);
    if (start) for (const b of Object.values(s.buildings)) {
      if (b === market || b.kind === 'hut' || !usable(s, b)) continue;
      const end = door(b); if (!end || distance(start, tile(end)) > LONG) continue;
      const way = pathTo(land, start, tile(end), 0); if (!way) continue;
      const whole = [start, ...way], fresh = whole.filter(p => !isLaid(s, p)); if (fresh.length < LEAST) continue;
      const tiles = fresh.slice(0, purse), path = whole.slice(0, whole.indexOf(tiles.at(-1)!) + 1);
      const helped = recent.map(j => ({ by: j.by, n: takes(path, p => isLaid(s, p), j.from, j.to, pace) - takes(path, () => true, j.from, j.to, pace) })).filter(x => x.n >= WORTH), who = new Set(helped.map(x => x.by)).size;
      if (who < PEOPLE || helped.length < TIMES) continue;
      all.push({ to: b.id, tiles, why: `${who} people went this way ${helped.length} times in the last 3 days`, good: helped.reduce((n, x) => n + x.n, 0) / tiles.length });
    }
  }
  all.sort((a, b) => b.good - a.good);
  const square = market && purse >= LEAST ? squareWanted(s, market, recent, purse) : null; if (square) all.unshift({ ...square, good: Infinity });
 found.set(s, { tick: s.tick, all }); return all;
}

/** How far the ground round the market is paved. */
const ROUND = 2;
/** Once there is a first road, the ground where many people come to trade: round the market, as far as the square was set aside for it. */
function squareWanted(s: WorldState, market: Building, recent: NonNullable<WorldState['journeys']>, purse: number): Road | null {
  const area = s.plan?.areas.square, r = footprint(s.rules, market); if (!area || !s.roads?.laid.length) return null;
  const came = recent.filter(j => j.trade && distance(j.to, r) <= ROUND), who = new Set(came.map(j => j.by)).size; if (who < PEOPLE || came.length < TIMES) return null;
  const land = clearOfFields(s), tiles: Pos[] = [], front = { x: r.x + (r.w >> 1), y: r.y + r.h }, far = (p: Pos): number => Math.abs(p.x - front.x) + Math.abs(p.y - front.y);
  for (let y = r.y - ROUND; y < r.y + r.h + ROUND; y++) for (let x = r.x - ROUND; x < r.x + r.w + ROUND; x++) { const p = { x, y }; if (distance(p, r) > 0 && distance(p, r) <= ROUND && distance(p, area) === 0 && isWalkable(land, p) && s.terrain[y * s.width + x] !== 'path' && !isLaid(s, p)) tiles.push(p); }
  return tiles.length < LEAST ? null : { to: market.id, tiles: tiles.sort((a, b) => far(a) - far(b)).slice(0, purse), why: `${who} people came here to trade ${came.length} times in the last 3 days` };
}
export function roadRefusal(s: WorldState, ch: Character, to: Id): 'not_allowed' | 'busy' | 'bad_target' | 'no_reason' | null {
  if (!officeWith(s, ch.id, 'plan') || (s.roads?.rest ?? 0) > s.tick) return 'not_allowed';
  if (s.roads?.going) return 'busy';
  return !own(s.buildings, to) ? 'bad_target' : roadsWanted(s).some(r => r.to === to) ? null : 'no_reason';
}
/** What whoever plans the town could have laid next, if anything calls for it and the town can pay for it. */
export function nextRoad(s: WorldState, ch: Character): Road | null {
  if (!officeWith(s, ch.id, 'plan') || s.roads?.going || (s.roads?.rest ?? 0) > s.tick) return null;
  return roadsWanted(s)[0] ?? null;
}
export function beginRoad(s: WorldState, ch: Character, to: Id): Road {
  const r = roadsWanted(s).find(x => x.to === to)!;
  (s.roads ??= { laid: [] }).going = { to, tiles: r.tiles.map(p => ({ ...p })), of: r.tiles.length, by: ch.id, why: r.why, against: [] };
  return r;
}

/** What a stone is worth now: what the cheapest on offer costs, within reason. */
function stoneWorth(s: WorldState): number {
  let least = Infinity; for (const id in s.offers) { const o = s.offers[id]!; if (o.side === 'sell' && o.item === 'stone' && o.unitPrice < least) least = o.unitPrice; }
  // In whole coins: several sold together may have cost a part of one each.
  return Math.max(1, Math.round(Math.min(DEAREST, least < Infinity ? least : s.sales.findLast(x => x.item === 'stone')?.unitPrice ?? USUAL)));
}
/** What the town pays for one tile: the stone, and the time it takes at the wage for town work. */
export const tilePay = (s: WorldState): number => stoneWorth(s) + Math.max(1, Math.ceil((fee(s) * PAVE_TICKS) / 500));
/** A road was only begun if there was money for all of it. Should some have gone elsewhere since, this many last stones may be paid for out of the reserve. */
const LAST = 3;
export const canPay = (s: WorldState): boolean => { const left = toLay(s).length; return s.treasury >= tilePay(s) + (left > 0 && left <= LAST && !s.roads?.worn?.length ? 0 : RESERVE); };
/** Whether a stone can go here now. What has since been built or dug there is passed over. */
const free = (s: WorldState, p: Pos): boolean => isWalkable(s, p) && s.terrain[p.y * s.width + p.x] !== 'soil' && !isLaid(s, p);
/** What of the road under way may still be laid. Round the market that is only what lies in the square, for as long as there is one. */
function toLay(s: WorldState): Pos[] {
  const g = s.roads?.going; if (!g) return [];
  const area = s.plan?.areas.square, round = own(s.buildings, g.to)?.kind === 'market';
  return g.tiles.filter(p => free(s, p) && (!round || (area !== undefined && distance(p, area) === 0)));
}
/** Where the next stone goes: what has come loose is mended before anything new is laid. */
export const nextTile = (s: WorldState): Pos | undefined => (s.roads?.worn ?? []).map(i => ({ x: i % s.width, y: Math.floor(i / s.width) })).find(p => free(s, p)) ?? toLay(s)[0];
/** How many stones are wanted for the roads now. */
export const stonesWanted = (s: WorldState): number => (s.roads?.worn?.length ?? 0) + toLay(s).length;
/** Somebody has stepped on a stone. */
export function tread(s: WorldState, to: Pos): void {
  const i = to.y * s.width + to.x, r = s.roads; if (!r || !paved(s)?.[i]) return;
  const n = (own(r.steps, String(i)) ?? 0) + 1; if (n < BEARS) { (r.steps ??= {})[i] = n; return; }
  // A new list, so that whoever keeps a map of the old one looks again.
  delete r.steps![i]; r.laid = r.laid.filter(x => x !== i); (r.worn ??= []).push(i);
}
export const paveRefusal = (s: WorldState, ch: Character): 'bad_target' | 'no_item' | 'no_coins' | null =>
  !nextTile(s) ? 'bad_target' : countItem(s, holderOf(ch), 'stone') < 1 ? 'no_item' : canPay(s) ? null : 'no_coins';
/** Lays the next tile and is paid for it. True once the road is finished. */
export function pave(s: WorldState, ch: Character): boolean {
  const r = s.roads!, g = r.going, p = nextTile(s)!, pay = tilePay(s);
  if (!moveCoins(s, { kind: 'treasury' }, holderOf(ch), pay)) return false;
  destroyItem(s, holderOf(ch), 'stone', 1);
  const i = p.y * s.width + p.x; r.laid.push(i);
  if (r.worn?.includes(i)) { r.worn = r.worn.filter(x => x !== i); if (r.worn.length === 0) delete r.worn; return false; }
  if (!g) return false;
  g.tiles = toLay(s);
  if (g.tiles.length > 0) return false;
  delete r.going; return true;
}

export const againstRoad = (s: WorldState, g: RoadWork): Id[] => g.against.filter(id => own(s.characters, id)?.lodged === false);
/** Stops it if more than half of the town is against it, or if whoever plans the town thinks better of it. What lies there stays. */
export function settleRoad(s: WorldState, tell: (type: string, data: WorldEvent['data']) => void, by?: Id): void {
  const g = s.roads?.going; if (!g) return;
  const many = againstRoad(s, g).length * 2 > Object.values(s.characters).filter(c => !c.lodged).length, back = by !== undefined && g.against.includes(by) && officeWith(s, by, 'plan') !== undefined;
  if (!many && !back) return;
  delete s.roads!.going; if (many) s.roads!.rest = s.tick + REST;
  tell('road_stopped', { by: many ? 'many' : 'planner' }); if (s.roads!.laid.length === 0 && !s.roads!.worn && !s.roads!.rest) delete s.roads;
}
/** Once an hour: a road is worked on for as long as the laws let somebody plan, and there is anything left to lay. */
export function runRoads(s: WorldState, events: WorldEvent[]): void {
  if (s.journeys && !mayPlan(s)) delete s.journeys;
  if (!s.roads) return;
  if ((s.roads.rest ?? Infinity) <= s.tick) delete s.roads.rest;
  const tell = (type: string, data: WorldEvent['data']): void => note({ state: s, events, args: {}, work: { left: RULE_WORK }, depth: 0 }, type, data);
  if (s.roads.going && (!mayPlan(s) || toLay(s).length === 0)) { const by = mayPlan(s) && own(s.buildings, s.roads.going.to)?.kind === 'market' ? 'square' : 'nobody'; delete s.roads.going; tell('road_stopped', { by }); }
  settleRoad(s, tell);
  if (!s.roads.going && !s.roads.rest && !s.roads.worn && s.roads.laid.length === 0) delete s.roads;
}
/** Ground where a road is about to be laid. */
export const roadComing = (s: WorldState, r: { x: number; y: number; w: number; h: number }): boolean => [...(s.roads?.going?.tiles ?? []), ...(s.roads?.worn ?? []).map(i => ({ x: i % s.width, y: Math.floor(i / s.width) }))].some(p => distance(p, r) === 0);
