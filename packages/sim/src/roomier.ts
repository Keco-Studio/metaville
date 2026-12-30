import type { Building, Character, Pos, ResourceNode, WorldState } from '@metaville/shared';
import { own } from '@metaville/shared';
import { gardenRect } from './garden';
import { takeRules } from './laws';
import { isNewLand } from './needs';
import { cutsOff, distance, footprint, isRoad, isWalkable, surveyAgain, type Rect } from './path';
import { areasOf, meantFor } from './plan';
import { roadComing } from './roads';

type Size = [w: number, h: number];
/** What a house in a wild town measures when it is built. Larger ones left a third of a crowded village without any ground to build on. */
export const HOUSE: Size = [5, 4];
/** What everything else there measures, what it did before it had room for all that belongs in it, and what it did in the very first wild towns. */
export const ROOMS: Record<string, { first: Size; was: Size; now: Size }> = {
  mill: { first: [4, 3], was: [5, 5], now: [6, 6] }, bakery: { first: [4, 3], was: [5, 4], now: [7, 5] }, healer: { first: [4, 3], was: [6, 4], now: [7, 6] },
  workshop: { first: [5, 3], was: [6, 4], now: [8, 5] }, inn: { first: [5, 3], was: [7, 5], now: [8, 6] }, market: { first: [4, 2], was: [6, 3], now: [8, 4] },
};
/** Free ground around a building that grows: people walk past it. */
const BETWEEN = 1;
/** What grows wild and can be dug up and planted again a little further on. */
const same = (a: { w: number; h: number } | undefined, [w, h]: Size): boolean => a?.w === w && a.h === h;
const GRASS = ['grass', 'tall_grass'];
const PLANTS = ['berry_bush', 'tree', 'herb_patch'], FURTHER = 6;

/** Gives a wild town of before the larger buildings: whatever is begun from now on, and of what stands, each that has free ground around it. Sizes that a law has changed are left alone. */
export function useRoomier(s: WorldState): void {
  if (s.roomier) return; s.roomier = true; if (!isNewLand(s)) return;
  const rules = structuredClone(s.rules), kinds = new Set<string>();
  // All were of one age when the town began. One that measures what was usual in the other age was made so by a law. If it cannot be told, all stay as they are.
  const of = (age: 'first' | 'was'): string[] => Object.entries(ROOMS).filter(([kind, r]) => same(own(rules.buildings, kind), r[age])).map(([kind]) => kind), first = of('first'), was = of('was'), house = own(rules.buildings, 'house'), older = first.length - was.length + (same(house, [4, 3]) ? 0.5 : same(house, HOUSE) ? -0.5 : 0);
  for (const kind of older > 0 ? first : older < 0 ? was : []) { const r = rules.buildings[kind]!; [r.w, r.h] = ROOMS[kind]!.now; kinds.add(kind); }
  if (kinds.size === 0) return;
  takeRules(s, rules);
  const small = Object.values(s.buildings).filter(b => kinds.has(b.kind) && b.size && (same(b.size, ROOMS[b.kind]!.was) || same(b.size, ROOMS[b.kind]!.first))).map(b => b.id);
  if (small.length > 0) { s.toGrow = small; growOn(s); }
}
/** Once an hour: what is still small grows if it can now. Nobody is put out of their work for it, so it may take until the evening. */
export function growOn(s: WorldState): void {
  if (!s.toGrow) return;
  s.toGrow = s.toGrow.filter(id => {
    const b = own(s.buildings, id), now = b && own(ROOMS, b.kind)?.now; if (!b?.size || !now || !same(own(s.rules.buildings, b.kind), now)) return false;
    const to = b.site || b.garden || b.flowers || b.snowman ? undefined : groundFor(s, b, now); if (to) grow(s, b, to); return !to;
  });
  if (s.toGrow.length === 0) delete s.toGrow;
}
/** The ground it would cover at that size: all that it covers now, and more on the sides where nothing is in the way. */
export function groundFor(s: WorldState, b: Building, [w, h]: Size, /** The front has to stay where it is. */ front = false): Rect | undefined {
  const old = footprint(s.rules, b), at: Pos[] = []; if (w < old.w || h < old.h || w * h === old.w * old.h) return undefined;
  for (let y = old.y + old.h - h; y <= (front ? old.y + old.h - h : old.y); y++) for (let x = old.x + old.w - w; x <= old.x; x++) at.push({ x, y });
  // The front stays where it is if it can, for that is where people come and go. Then as evenly to both sides as may be.
  const off = (p: Pos): number => Math.abs(p.y + h - old.y - old.h) * 100 + Math.abs(2 * p.x + w - 2 * old.x - old.w), to = at.sort((p, q) => off(p) - off(q)).find(p => hasRoom(s, b, old, { ...p, w, h })); return to && { ...to, w, h };
}
/** Lets it cover that ground, which has to be free. */
export function grow(s: WorldState, b: Building, to: Rect): void {
  const rule = own(s.rules.buildings, b.kind), inside = (o: { pos: Pos }): boolean => distance(o.pos, to) === 0, plants = replanted(s, to) ?? [];
  for (const [n, at] of plants) n.pos = at;
  if (b.pos.x !== to.x || b.pos.y !== to.y) b.first ??= b.pos;
  b.pos = { x: to.x, y: to.y }; if (rule?.w === to.w && rule.h === to.h) delete b.size; else b.size = { w: to.w, h: to.h }; surveyAgain(s);
  // Whoever stands there steps aside, and those on their way look for another one from there.
  for (const c of Object.values(s.creatures)) if (inside(c)) c.pos = aside(s, to)!;
  for (const c of Object.values(s.characters)) if (inside(c)) { c.pos = aside(s, to)!; if (c.current?.phase === 'walking') c.current.path = []; }
}
const around = (r: Rect): Pos[] => { const at: Pos[] = []; for (let y = r.y - FURTHER; y < r.y + r.h + FURTHER; y++) for (let x = r.x - FURTHER; x < r.x + r.w + FURTHER; x++) at.push({ x, y }); return at.sort((p, q) => distance(p, r) - distance(q, r)); };
const aside = (s: WorldState, r: Rect): Pos | undefined => around(r).find(p => distance(p, r) > 0 && isWalkable(s, p));
/** Where each plant on that ground goes, or null if there is no place for one of them. It stands clear of every wall, crop and way through, and of ground that is meant for something else. */
function replanted(s: WorldState, r: Rect): [ResourceNode, Pos][] | null {
  const move = Object.values(s.nodes).filter(n => n.kind !== 'field' && distance(n.pos, r) === 0); if (move.length === 0) return [];
  const stay = Object.values(s.nodes).filter(n => !move.includes(n)), there = [...Object.values(s.characters), ...Object.values(s.piles)], beds = Object.values(s.buildings).flatMap(b => (b.garden ? [gardenRect(b.garden)] : []));
  const good = around(r).filter(p => {
    const one = { ...p, w: 1, h: 1 }; if (distance(p, r) < 2 || !isWalkable(s, p) || !GRASS.includes(s.terrain[p.y * s.width + p.x]!) || isRoad(s, p.y * s.width + p.x) || roadComing(s, one) || areasOf(s).some(([, a]) => distance(p, a) === 0)) return false;
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if (!isWalkable(s, { x: p.x + x, y: p.y + y })) return false;
    return !there.some(o => o.pos.x === p.x && o.pos.y === p.y) && !beds.some(g => distance(p, g) <= 1) && !stay.some(n => (n.kind === 'field' ? Math.abs(n.pos.x - p.x) <= 3 && p.y >= n.pos.y - 1 && p.y <= n.pos.y + 2 : distance(n.pos, one) < 2));
  }), out: [ResourceNode, Pos][] = [];
  for (const n of move) { const at = good.find(p => out.every(([, q]) => distance(q, { ...p, w: 1, h: 1 }) >= 2)); if (!at) return null; out.push([n, at]); }
  return out;
}
/** Whether they can be asked to step aside without losing what they are at. */
const mayStep = (c: Character, b: Building): boolean => { const cur = c.current, a = cur?.action; return c.status === 'awake' && (!cur || cur.phase === 'walking' || c.id === b.ownerId && a!.type === 'build' && 'enlargeId' in a! || /* Whoever keeps a shop would begin their hours again. */ (a!.type === 'wait' && !a!.shopId)); };
function hasRoom(s: WorldState, b: Building, old: Rect, r: Rect): boolean {
  if (r.x < 3 || r.y < 3 || r.x + r.w > s.width - 3 || r.y + r.h > s.height - 3) return false;
  const inside = (p: Pos): boolean => distance(p, r) === 0, fresh = (p: Pos): boolean => inside(p) && distance(p, old) > 0;
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) { const i = y * s.width + x, one = { x, y, w: 1, h: 1 }; if (fresh(one) && (!GRASS.includes(s.terrain[i]!) || isRoad(s, i) || roadComing(s, one) || meantFor(s, b.kind, one))) return false; }
  if ([...Object.values(s.piles), ...Object.values(s.characters).filter(c => !mayStep(c, b))].some(o => inside(o.pos)) || !aside(s, r)) return false;
  const busy = new Set(Object.values(s.characters).flatMap(c => { const a = c.current?.action; return a && 'targetId' in a ? [a.targetId] : []; })), plants = Object.values(s.nodes).filter(n => n.kind !== 'field' && inside(n.pos));
  if (plants.some(n => !PLANTS.includes(n.kind) || busy.has(n.id)) || replanted(s, r) === null) return false;
  for (const n of Object.values(s.nodes)) if (n.kind === 'field' ? n.pos.x - 2 <= r.x + r.w && n.pos.x + 2 >= r.x - 1 && n.pos.y <= r.y + r.h && n.pos.y + 1 >= r.y - 1 : false) return false;
  const near = (o: Rect, gap: number): boolean => o.x < r.x + r.w + gap && r.x < o.x + o.w + gap && o.y < r.y + r.h + gap && r.y < o.y + o.h + gap;
  for (const o of Object.values(s.buildings)) if ((o !== b && near(footprint(s.rules, o), BETWEEN)) || (o.garden && near(gardenRect(o.garden), 1)) || (o.snowman && inside(o.snowman.at))) return false;
  return !cutsOff(s, r);
}
