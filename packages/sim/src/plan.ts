import { AREA_USES, TICKS_PER_DAY, own, type Area, type AreaUse, type Character, type Id, type Pos, type WorldEvent, type WorldState } from '@metaville/shared';
import { note } from './effects';
import { RULE_WORK } from './expr';
import { countItem } from './inventory';
import { holderOf } from './kinds';
import { whyPlan } from './needs';
import { elector, officeWith } from './offices';
import { footprint, isRoad, isWalkable, type Rect } from './path';

// Ground set aside for one use, by whoever may plan the town. Whether anybody may is the world mind's to say.
// Without a plan people build where they like, and outside of what is set aside they still do.

/** Posts to mark the corners with, each a piece of wood. */
export const STAKES = 4;
export const SMALLEST = 6, LARGEST = 24;
/** What the town would not have is not marked out again for this long. */
const REST = 3 * TICKS_PER_DAY, FIELDS = 2, OPEN = 0.5;
/** What each kind of ground is for. */
const BELONGS: Record<AreaUse, string[]> = { square: ['market', 'well', 'inn', 'healer'], homes: ['house', 'hut'], works: ['mill', 'bakery', 'workshop'], farms: [] };
/** What may be built there, by name. A new kind that a law brought may as well, except in the fields. */
export const belongsIn = (s: WorldState, use: AreaUse): string[] => BELONGS[use].filter(k => own(s.rules.buildings, k));
export const useFor = (kind: string): AreaUse | undefined => AREA_USES.find(u => BELONGS[u].includes(kind));

const overlap = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const areasOf = (s: WorldState): [AreaUse, Area][] => AREA_USES.flatMap(u => { const a = s.plan?.areas[u]; return a ? [[u, a] as [AreaUse, Area]] : []; });
/** Ground that is meant for something else than this. What a law invented belongs anywhere but in the fields. */
export function meantFor(s: WorldState, kind: string, r: Rect): AreaUse | undefined {
  if (!s.plan) return undefined;
  const use = useFor(kind);
  return areasOf(s).find(([u, a]) => overlap(a, r) && u !== use && (use !== undefined || u === 'farms'))?.[0];
}
/** Ground set aside for something else that a home of theirs stands on, if only with a corner. */
export function homeOn(s: WorldState, ch: Character): AreaUse | undefined {
  const home = own(s.buildings, ch.homeId);
  return s.plan && home?.ownerId === ch.id ? meantFor(s, home.kind, footprint(s.rules, home)) : undefined;
}
/** The ground of a field that somebody works. */
export const fieldRect = (p: Pos): Rect => ({ x: p.x - 2, y: p.y, w: 5, h: 2 });
const within = (r: Rect, a: Rect): boolean => r.x >= a.x && r.y >= a.y && r.x + r.w <= a.x + a.w && r.y + r.h <= a.y + a.h;
const fields = (s: WorldState): Rect[] => Object.values(s.nodes).filter(n => n.kind === 'field').map(n => fieldRect(n.pos));

/** Whether a square is where people come together: around the market, with room before it. Until there is one, it may be anywhere. */
function holdsMarket(s: WorldState, r: Rect): boolean {
  const markets = Object.values(s.buildings).filter(b => b.kind === 'market').map(b => footprint(s.rules, b));
  return markets.length === 0 || markets.some(m => {
    if (!within(m, r)) return false;
    let free = 0, held = 0;
    const look = (x: number, y: number): void => { if (isWalkable(s, { x, y })) { free++; if (within({ x, y, w: 1, h: 1 }, r)) held++; } };
    for (let x = m.x; x < m.x + m.w; x++) { look(x, m.y - 1); look(x, m.y + m.h); }
    for (let y = m.y; y < m.y + m.h; y++) { look(m.x - 1, y); look(m.x + m.w, y); }
    return held * 2 >= free;
  });
}
/** Where there is room for this use. Paths, and what stands there for everyone, are part of a square; elsewhere they are in the way. */
function room(s: WorldState, use: AreaUse): (x: number, y: number) => boolean {
  const own = use === 'square' ? Object.values(s.buildings).filter(b => useFor(b.kind) === 'square').map(b => footprint(s.rules, b)) : [];
  return (x, y) => own.some(r => within({ x, y, w: 1, h: 1 }, r)) || ((use === 'square' || !isRoad(s, y * s.width + x)) && isWalkable(s, { x, y }));
}

type Marking = Rect & { use: AreaUse };
export function markRefusal(s: WorldState, ch: Character, m: Marking): 'invalid' | 'not_allowed' | 'no_reason' | 'planned' | 'bad_target' | 'no_item' | null {
  if (!officeWith(s, ch.id, 'plan')) return 'not_allowed';
  if ([m.w, m.h].some(n => n < SMALLEST || n > LARGEST) || m.x < 0 || m.y < 0 || m.x + m.w > s.width || m.y + m.h > s.height) return 'invalid';
  const now = s.plan?.areas[m.use];
  if (now && now.x === m.x && now.y === m.y && now.w === m.w && now.h === m.h) return 'invalid';
  if ((s.plan?.rest?.[m.use] ?? 0) > s.tick) return 'not_allowed';
  if (whyPlan(s, m.use) === null) return 'no_reason';
  if (areasOf(s).some(([u, a]) => u !== m.use && overlap(a, m))) return 'planned';
  if (m.use === 'farms') { if (fields(s).filter(f => within(f, m)).length < FIELDS) return 'bad_target'; }
  else {
    if (m.use === 'square' && !holdsMarket(s, m)) return 'bad_target';
    let open = 0; const fits = room(s, m.use);
    for (let y = m.y; y < m.y + m.h; y++) for (let x = m.x; x < m.x + m.w; x++) if (fits(x, y)) open++;
    if (open < m.w * m.h * OPEN) return 'bad_target';
  }
  return countItem(s, holderOf(ch), 'wood') >= STAKES ? null : 'no_item';
}
/** Those who speak against ground that has been set aside, and are still here to do so. */
export const opposed = (s: WorldState, a: Area): Id[] => a.against.filter(id => elector(own(s.characters, id)));

/** Why that ground: of fields, only those count that lie there. */
function whyThere(s: WorldState, m: Marking): string {
  const n = m.use === 'farms' ? new Set(Object.values(s.nodes).flatMap(x => (x.kind === 'field' && x.ownerId && within(fieldRect(x.pos), m) ? [x.ownerId] : []))).size : 0;
  return n > 0 ? `${n === 1 ? 'somebody has' : `${n} people have`} fields there, and anybody may build right beside them` : whyPlan(s, m.use)!;
}
export function setAside(s: WorldState, ch: Character, m: Marking): string {
  const why = whyThere(s, m), plan = (s.plan ??= { areas: {} }), was = plan.areas[m.use];
  // Moving it a little does not make anybody content.
  plan.areas[m.use] = { x: m.x, y: m.y, w: m.w, h: m.h, by: ch.id, why, against: was && overlap(was, m) ? was.against : [] };
  return why;
}
/** Takes one away again if more than half of the town is against it, or if whoever plans the town thinks better of it. */
export function settle(s: WorldState, use: AreaUse, tell: (type: string, data: WorldEvent['data']) => void, by?: Id): void {
  const a = s.plan?.areas[use]; if (!a) return;
  const here = Object.values(s.characters).filter(elector).length, many = opposed(s, a).length * 2 > here, back = by !== undefined && a.against.includes(by) && officeWith(s, by, 'plan') !== undefined;
  if (!many && !back) return;
  delete s.plan!.areas[use];
  if (many) (s.plan!.rest ??= {})[use] = s.tick + REST;
  tell('area_lifted', { use, by: many ? 'many' : 'planner' });
  tidy(s);
}
function tidy(s: WorldState): void {
  const p = s.plan!;
  for (const u of AREA_USES) if (p.rest?.[u] !== undefined && p.rest[u]! <= s.tick) delete p.rest[u];
  if (p.rest && Object.keys(p.rest).length === 0) delete p.rest;
  if (!p.rest && Object.keys(p.areas).length === 0) delete s.plan;
}
/** Once an hour: a plan lasts as long as the laws let somebody plan. */
export function runPlan(s: WorldState, events: WorldEvent[]): void {
  if (!s.plan) return;
  const tell = (type: string, data: WorldEvent['data']): void => note({ state: s, events, args: {}, work: { left: RULE_WORK }, depth: 0 }, type, data);
  if (!Object.values(s.rules.offices ?? {}).some(o => o.powers.includes('plan'))) {
    // What the town would not have stays refused, whoever may plan next.
    if (areasOf(s).length > 0) { s.plan.areas = {}; tell('plan_ended', {}); }
    return tidy(s);
  }
  for (const u of AREA_USES) settle(s, u, tell);
  if (s.plan) tidy(s);
}

/** The sizes each could have, the best first. */
const SIZES: Record<Exclude<AreaUse, 'farms'>, [w: number, h: number][]> = { square: [[18, 14], [14, 11]], homes: [[24, 20], [22, 16], [18, 16], [14, 14]], works: [[18, 12], [12, 10]] };
/** Around a market there may be room for no more than these. */
const SNUG: [w: number, h: number][] = [[12, 9], [10, 8], [8, 6], [6, 6]];
/** How far from the middle of the town a planner looks. */
const FAR = 36, MOSTLY = 0.8;
/** What whoever plans the town could mark out next, and where: the square first, the rest around it. */
export function nextArea(s: WorldState, ch: Character): (Marking & { why: string }) | null {
  if (!officeWith(s, ch.id, 'plan')) return null;
  for (const use of AREA_USES) {
    // One that was laid out before there was a market is moved to it.
    const now = s.plan?.areas[use], astray = use === 'square' && now && !holdsMarket(s, now);
    if ((now && !astray) || (s.plan?.rest?.[use] ?? 0) > s.tick) continue;
    const why = whyPlan(s, use), at = why && (use === 'farms' ? aroundFields(s) : spotFor(s, use));
    if (why && at) return { use, ...at, why: whyThere(s, { use, ...at }) };
  }
  return null;
}
function aroundFields(s: WorldState): Rect | undefined {
  const all = fields(s), taken = areasOf(s).filter(([u]) => u !== 'farms').map(([, a]) => a), homes = Object.values(s.buildings).filter(b => useFor(b.kind) === 'homes').map(b => footprint(s.rules, b));
  // As many fields as may be, but rather fewer of them than a home that somebody lives in.
  let best: Rect | undefined, worth = -Infinity;
  for (const side of [LARGEST - 1, 18, 12]) for (const i of all) for (const j of all) {
    const x = Math.max(0, i.x - 1), y = Math.max(0, j.y - 1), inside = all.filter(f => within(f, { x, y, w: side, h: side }));
    if (inside.length < FIELDS) continue;
    const r = { x, y, w: Math.min(s.width - x, Math.max(SMALLEST, Math.max(...inside.map(f => f.x + f.w)) + 1 - x)), h: Math.min(s.height - y, Math.max(SMALLEST, Math.max(...inside.map(f => f.y + f.h)) + 1 - y)) };
    const good = inside.length - 100 * homes.filter(h => overlap(h, r)).length;
    if (good > worth && !taken.some(t => overlap(t, r))) { best = r; worth = good; }
  }
  return best;
}
function spotFor(s: WorldState, use: Exclude<AreaUse, 'farms'>): Rect | undefined {
  const sum = new Int32Array((s.width + 1) * (s.height + 1)), W = s.width + 1, fits = room(s, use);
  // Not in the woods: that is where the beasts are.
  for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++)
    sum[(y + 1) * W + x + 1] = sum[y * W + x + 1]! + sum[(y + 1) * W + x]! - sum[y * W + x]! + (s.terrain[y * s.width + x] !== 'forest' && fits(x, y) ? 1 : 0);
  const all = Object.values(s.buildings), homes = all.filter(b => b.kind === 'house' || b.kind === 'hut'), heart = all.find(b => b.kind === 'market') ?? all.find(b => b.kind === 'well'), n = Math.max(1, homes.length);
  const mid = heart ? { x: heart.pos.x + 2, y: heart.pos.y + 1 } : homes.length > 0 ? { x: homes.reduce((t, b) => t + b.pos.x, 0) / n, y: homes.reduce((t, b) => t + b.pos.y, 0) / n } : { x: s.width / 2, y: s.height / 2 };
  const taken = [...areasOf(s).filter(([u]) => u !== use).map(([, a]) => a), ...fields(s), ...all.filter(b => useFor(b.kind) !== use).map(b => footprint(s.rules, b))];
  // A big place is worth a longer walk, but not any walk.
  let best: Rect | undefined, worth = 0;
  for (const [w, h] of use === 'square' && heart?.kind === 'market' ? [...SIZES.square, ...SNUG] : SIZES[use]) {
    const at = nearestSpot(w, h), good = at ? (w * h) / (at.d + 15) ** 2 : 0; if (at && good > worth) { best = at.r; worth = good; }
  }
  return best;
  function nearestSpot(w: number, h: number): { r: Rect; d: number } | undefined {
    const cx = Math.round(mid.x - w / 2), cy = Math.round(mid.y - h / 2);
    for (let d = 0; d <= FAR; d++) for (let y = -d; y <= d; y++) for (let x = -d; x <= d; x += Math.abs(y) === d ? 1 : Math.max(1, 2 * d)) {
      const r = { x: cx + x, y: cy + y, w, h };
      if (r.x < 0 || r.y < 0 || r.x + w > s.width || r.y + h > s.height || taken.some(t => overlap(t, r)) || (use === 'square' && !holdsMarket(s, r))) continue;
      if (sum[(r.y + h) * W + r.x + w]! - sum[r.y * W + r.x + w]! - sum[(r.y + h) * W + r.x]! + sum[r.y * W + r.x]! >= w * h * MOSTLY) return { r, d };
    }
    return undefined;
  }
}
