import type { Building, Pos, WorldState } from '@metaville/shared';
import { own } from '@metaville/shared';
import { gardenRect } from './garden';
import { takeRules } from './laws';
import { isNewLand } from './needs';
import { cutsOff, distance, footprint, isRoad, isWalkable, surveyAgain, type Rect } from './path';

type Size = [w: number, h: number];
/** What a house in a wild town measures when it is built. Larger ones left a third of a crowded village without any ground to build on. */
export const HOUSE: Size = [5, 4];
/** What everything else there measures, and what it did before it had room for all that belongs in it. */
export const ROOMS: Record<string, { was: Size; now: Size }> = {
  mill: { was: [5, 5], now: [6, 6] }, bakery: { was: [5, 4], now: [7, 5] }, healer: { was: [6, 4], now: [7, 6] },
  workshop: { was: [6, 4], now: [8, 5] }, inn: { was: [7, 5], now: [8, 6] }, market: { was: [6, 3], now: [8, 4] },
};
/** Free ground around a building that grows: people walk past it. */
const BETWEEN = 1;
/** What grows wild and can be dug up and planted again a little further on. */
const PLANTS = ['berry_bush', 'tree', 'herb_patch'], FURTHER = 6;

/** Gives a wild town of before the larger buildings: whatever is begun from now on, and of what stands, each that has free ground around it. Sizes that a law has changed are left alone. */
export function useRoomier(s: WorldState): void {
  if (s.roomier) return; s.roomier = true; if (!isNewLand(s)) return;
  const rules = structuredClone(s.rules), kinds = new Set<string>();
  for (const [kind, { was, now }] of Object.entries(ROOMS)) { const r = own(rules.buildings, kind); if (r?.w === was[0] && r.h === was[1]) { [r.w, r.h] = now; kinds.add(kind); } }
  if (kinds.size === 0) return;
  takeRules(s, rules);
  for (const b of Object.values(s.buildings)) if (kinds.has(b.kind) && !b.site && !b.garden && !b.flowers && !b.snowman && b.size?.w === ROOMS[b.kind]!.was[0] && b.size.h === ROOMS[b.kind]!.was[1]) { const to = groundFor(s, b, ROOMS[b.kind]!.now); if (to) grow(s, b, to); }
}
/** The ground it would cover at that size: all that it covers now, and more on the sides where nothing is in the way. */
export function groundFor(s: WorldState, b: Building, [w, h]: Size, /** The front has to stay where it is. */ front = false): Rect | undefined {
  const old = footprint(s.rules, b), at: Pos[] = []; if (w < old.w || h < old.h) return undefined;
  for (let y = old.y + old.h - h; y <= (front ? old.y + old.h - h : old.y); y++) for (let x = old.x + old.w - w; x <= old.x; x++) at.push({ x, y });
  // The front stays where it is if it can, for that is where people come and go. Then as evenly to both sides as may be.
  const off = (p: Pos): number => Math.abs(p.y + h - old.y - old.h) * 100 + Math.abs(2 * p.x + w - 2 * old.x - old.w), to = at.sort((p, q) => off(p) - off(q)).find(p => hasRoom(s, b, old, { ...p, w, h })); return to && { ...to, w, h };
}
/** Lets it cover that ground, which has to be free. */
export function grow(s: WorldState, b: Building, to: Rect): void {
  const rule = own(s.rules.buildings, b.kind); b.pos = { x: to.x, y: to.y }; if (rule?.w === to.w && rule.h === to.h) delete b.size; else b.size = { w: to.w, h: to.h }; surveyAgain(s);
  const r = footprint(s.rules, b), inside = (o: { pos: Pos }): boolean => distance(o.pos, r) === 0;
  for (const n of Object.values(s.nodes)) if (n.kind !== 'field' && inside(n)) { const to = beside(s, r, true); if (to) n.pos = to; else delete s.nodes[n.id]; surveyAgain(s); }
  // Whoever stands there steps aside, and looks again for what they were about to do.
  for (const c of [...Object.values(s.characters), ...Object.values(s.creatures)]) if (inside(c)) { c.pos = beside(s, r, false)!; if ('current' in c) c.current = null; }
}
/** The nearest free spot outside. What is planted stands clear of every wall, crop and way through. */
function beside(s: WorldState, r: Rect, plant: boolean): Pos | undefined {
  const at: Pos[] = []; for (let y = r.y - FURTHER; y < r.y + r.h + FURTHER; y++) for (let x = r.x - FURTHER; x < r.x + r.w + FURTHER; x++) if (distance({ x, y }, r) > (plant ? 1 : 0) && isWalkable(s, { x, y })) at.push({ x, y });
  const good = !plant ? at : at.filter(p => {
    if (!['grass', 'tall_grass'].includes(s.terrain[p.y * s.width + p.x]!) || isRoad(s, p.y * s.width + p.x)) return false;
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if (!isWalkable(s, { x: p.x + x, y: p.y + y })) return false;
    return ![...Object.values(s.characters), ...Object.values(s.piles)].some(o => o.pos.x === p.x && o.pos.y === p.y) && !Object.values(s.nodes).some(n => (n.kind === 'field' ? Math.abs(n.pos.x - p.x) <= 3 && p.y >= n.pos.y - 1 && p.y <= n.pos.y + 2 : distance(n.pos, { ...p, w: 1, h: 1 }) < 2)) && !Object.values(s.buildings).some(b => b.garden && distance(p, gardenRect(b.garden)) <= 1);
  });
  return good.sort((p, q) => distance(p, r) - distance(q, r))[0];
}
function hasRoom(s: WorldState, b: Building, old: Rect, r: Rect): boolean {
  if (r.x < 3 || r.y < 3 || r.x + r.w > s.width - 3 || r.y + r.h > s.height - 3) return false;
  const inside = (p: Pos): boolean => distance(p, r) === 0, fresh = (p: Pos): boolean => inside(p) && distance(p, old) > 0;
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) { const i = y * s.width + x; if (fresh({ x, y }) && (!['grass', 'tall_grass'].includes(s.terrain[i]!) || isRoad(s, i))) return false; }
  if ([...Object.values(s.piles), ...Object.values(s.characters).filter(c => c.status !== 'awake')].some(o => inside(o.pos)) || !beside(s, r, false)) return false;
  const busy = new Set(Object.values(s.characters).flatMap(c => { const a = c.current?.action; return a && 'targetId' in a ? [a.targetId] : []; })), plants = Object.values(s.nodes).filter(n => n.kind !== 'field' && inside(n.pos));
  if (plants.some(n => !PLANTS.includes(n.kind) || busy.has(n.id)) || (plants.length > 0 && !beside(s, r, true))) return false;
  for (const n of Object.values(s.nodes)) if (n.kind === 'field' ? n.pos.x - 2 <= r.x + r.w && n.pos.x + 2 >= r.x - 1 && n.pos.y <= r.y + r.h && n.pos.y + 1 >= r.y - 1 : false) return false;
  const near = (o: Rect, gap: number): boolean => o.x < r.x + r.w + gap && r.x < o.x + o.w + gap && o.y < r.y + r.h + gap && r.y < o.y + o.h + gap;
  for (const o of Object.values(s.buildings)) if ((o !== b && near(footprint(s.rules, o), BETWEEN)) || (o.garden && near(gardenRect(o.garden), 1)) || (o.snowman && inside(o.snowman.at))) return false;
  return !cutsOff(s, r);
}
