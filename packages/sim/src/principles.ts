import { own, type Effect, type RuleSet, type WorldState } from '@metaville/shared';
import { onlyTaught } from './effects';
import { evalExpr } from './expr';

// What no law can change, whoever makes it: nothing comes from nothing, work takes time, skill is learned,
// and what people need can be had somewhere. Only what a law touches is looked at, so that a town whose
// rules are older than this can still make laws.

/** The least time a piece of work can take, and the least share of its usual time a law can leave. */
const QUICKEST = 20, LEAST_SHARE = 0.1;
/** Marking ground, a repair, a step of building, and furnishing. */
export const STEP_TICKS = 500;
const BUILD_TICKS = [200, 300, STEP_TICKS, 600];
/** The most a single event can teach. */
const LESSON = 1;
/** Work, whose time comes from what is worked on. */
const WORK = ['gather', 'craft', 'build'] as const;

/** The times a kind of work takes before the law has its say. */
const usual = (r: RuleSet, n: (typeof WORK)[number]): number[] => (n === 'build' ? BUILD_TICKS : Object.values<{ ticks: number }>(n === 'gather' ? r.nodes : r.recipes).map(x => x.ticks));
/** The least this can take, whatever the rules say: older worlds may hold rules that no law would pass today. */
export const leastTicks = (type: string, base: number): number => ((WORK as readonly string[]).includes(type) ? Math.ceil(base * LEAST_SHARE) : 1);

/** Everything wrong with `after` that a change from `before` brought in. */
export function unnatural(s: WorldState, before: RuleSet, after: RuleSet): string[] {
  const out: string[] = [], fresh = <T>(now: Record<string, T>, old: Record<string, T>): [string, T][] => Object.entries(now).filter(([k, v]) => JSON.stringify(own(old, k)) !== JSON.stringify(v));
  const rest = { ...s, rules: after }, recipes = fresh(after.recipes, before.recipes), buildings = fresh(after.buildings, before.buildings);
  for (const [k, r] of recipes) {
    if (Object.keys(r.in).length === 0) out.push(`recipes.${k}: everything is made of something`);
    if (onlyTaught(rest, r.skill)) out.push(`recipes.${k}: ${taughtHow(r.skill)}`);
    if (r.ticks < QUICKEST) out.push(`recipes.${k}: work takes time, at least ${QUICKEST} ticks`);
  }
  for (const [k, x] of fresh(after.nodes, before.nodes)) if (onlyTaught(rest, x.skill) && !(k === 'field' && x.skill === 'farming')) out.push(`nodes.${k}: ${taughtHow(x.skill)}`);
  for (const [k, b] of buildings) if (Object.keys(b.cost).length === 0) out.push(`buildings.${k}: everything is built of something`);
  if (recipes.length > 0) { const loop = gain(after); if (loop && !gain(before)) out.push(`recipes: ${loop} could be made into more ${loop}, round and round, from nothing`); }
  for (const n of WORK) {
    if (JSON.stringify(after.actions[n].ticks) === JSON.stringify(before.actions[n].ticks)) continue;
    const c = (base: number) => ({ state: { ...s, rules: after }, events: [], actorId: Object.keys(s.characters)[0], args: { base_ticks: base }, work: { left: 500 }, depth: 0 });
    // Tried on the times that this work really takes, short and long.
    if (!usual(after, n).every(base => evalExpr(c(base), after.actions[n].ticks) >= base * LEAST_SHARE)) out.push(`actions.${n}: work takes time, at least a tenth of what it takes now, for short pieces of work and long ones`);
  }
  for (const n of Object.keys(after.actions) as (keyof RuleSet['actions'])[]) if (JSON.stringify(after.actions[n].effects) !== JSON.stringify(before.actions[n].effects)) effects(rest, `actions.${n}`, after.actions[n].effects, out, n);
  lessons(before, after, out);
  for (const t of after.triggers) if (!before.triggers.some(o => JSON.stringify(o) === JSON.stringify(t))) effects(rest, `triggers.${t.id}`, t.effects, out, t.on);
  const can = obtainable(s, after), could = obtainable(s, before);
  const lost = new Set(Object.values(after.buildings).flatMap(b => Object.keys(b.cost)).filter(i => could.has(i) && !can.has(i)));
  for (const i of lost) out.push(`${i} is needed for building, and there would be nowhere left to get it`);
  if ([...could].some(i => (own(before.items, i)?.feeds ?? 0) > 0) && ![...can].some(i => (own(after.items, i)?.feeds ?? 0) > 0)) out.push('there would be nothing left to eat');
  for (const [k, needs] of [...recipes.map(([k, r]) => [`recipes.${k}`, Object.keys(r.in)] as const), ...buildings.map(([k, b]) => [`buildings.${k}`, Object.keys(b.cost)] as const)])
    for (const i of needs) if (!can.has(i) && !lost.has(i)) out.push(`${k} needs ${i}, which nobody can get anywhere`);
  return out;
}

const taughtHow = (skill: string): string => (skill === 'building' ? 'building is learned beside a builder at work, not in any other way' : 'farming is learned in a field beside a farmer, not in any other way');
/** What an event comes from: the action and all that follows from it are one piece of work. */
const FROM: Record<string, string> = { item_gathered: 'gather', item_crafted: 'craft', building_built: 'build' };
/** How much one piece of work teaches of each skill, over everything the law says about it. */
function taught(r: RuleSet): Map<string, number> {
  const sum = new Map<string, number>(), add = (work: string, list: Effect[]): void => { for (const f of list) if (f.do === 'change_skill') { const k = `${work}: ${f.skill}`; sum.set(k, (sum.get(k) ?? 0) + (typeof f.by === 'number' ? Math.max(0, f.by) : Infinity)); } };
  for (const [n, a] of Object.entries(r.actions)) add(n, a.effects);
  for (const t of r.triggers) add(own(FROM, t.on) ?? t.on, t.effects);
  return sum;
}
function lessons(before: RuleSet, after: RuleSet, out: string[]): void {
  const was = taught(before);
  for (const [k, n] of taught(after)) if (n > LESSON && n > (was.get(k) ?? 0)) out.push(`${k} is learned bit by bit, at most ${LESSON} in all for one piece of work`);
}

/** Doing any of these, or what comes of it, can teach a trade. */
const DOING = new Set<string>(['gather', 'craft', 'build', 'hunt', 'befriend', 'work_for', 'item_gathered', 'item_crafted', 'building_built']);
function effects(s: WorldState, at: string, list: Effect[], out: string[], /** The action, or for a trigger what sets it off. What the trigger is called says nothing. */ on: string): void {
  const n = (x: unknown): number | null => (typeof x === 'number' ? x : null);
  let made = 0, used = 0, short = false;
  for (const f of list) {
    if (f.do === 'destroy_item') used += n(f.qty) ?? 0;
    if (f.do === 'create_item' && (made += n(f.qty) ?? Infinity) > used) short = true;
    if (f.do === 'mint_coins' && f.to !== 'treasury') out.push(`${at}: new coins come from the town's treasury; pay people out of that`);
    if (f.do === 'change_skill' && onlyTaught(s, f.skill)) out.push(`${at}: ${taughtHow(f.skill)}`);
    else if (f.do === 'change_skill' && !DOING.has(on)) out.push(`${at}: a skill is learned by doing the work: change it in gather, craft, hunt or when something was gathered or made`);
  }
  if (short) out.push(`${at}: things cannot come from nothing; first use up as much as is made, or move what is there`);
}

/** Something that can be turned into more of itself with nothing else put in, or null. */
function gain(r: RuleSet): string | null {
  // How much of each thing one piece of another becomes, by the best way there is.
  const best = new Map<string, Map<string, number>>(), names = new Set<string>();
  for (const x of Object.values(r.recipes)) {
    const [from, more] = Object.entries(x.in); if (!from || more) continue;
    names.add(from[0]); names.add(x.out);
    const row = best.get(from[0]) ?? new Map<string, number>(); best.set(from[0], row);
    row.set(x.out, Math.max(row.get(x.out) ?? 0, x.qty / from[1]));
  }
  for (const via of names) for (const a of names) for (const b of names) {
    const n = (best.get(a)?.get(via) ?? 0) * (best.get(via)?.get(b) ?? 0);
    if (n > (best.get(a)?.get(b) ?? 0)) best.get(a)!.set(b, n);
  }
  for (const a of names) if ((best.get(a)?.get(a) ?? 0) > 1) return a;
  return null;
}

/** Everything people can get hold of: what grows, what creatures drop, and what can be made of those. */
function obtainable(s: WorldState, r: RuleSet): Set<string> {
  const have = new Set([...Object.values(r.nodes).map(n => n.item), ...Object.values(r.species).map(x => x.drops)]);
  // What stands already can be used, whatever it would cost to build now.
  const stands = new Set(Object.values(s.buildings).map(b => b.kind));
  for (let n = -1; have.size > n;) {
    n = have.size;
    for (const x of Object.values(r.recipes)) {
      const b = x.building ? own(r.buildings, x.building) : undefined;
      if (Object.keys(x.in).every(i => have.has(i)) && (!x.building || stands.has(x.building) || (b && Object.keys(b.cost).every(i => have.has(i))))) have.add(x.out);
    }
  }
  return have;
}

/** What the town keeps back when it goes shopping. */
export const RESERVE = 100;
