import { nearHouses } from './beasts';
import { OVER_BREAKFAST } from './callings';
import { doses, unwell } from './measure';
import { causeFor, has, isNewLand } from './needs';
import { tilePay } from './roads';
import { closeOffer, closeProposal } from './market';
import { TICKS_PER_DAY, TICKS_PER_HOUR, hourOf, own, sizeOf, type Action, type Character, type Id, type ResourceNode, type RuleChange, type WorldState } from '@metaville/shared';
import { actionError, feeFor } from './actions';
import { audit } from './audit';
import { countItem, createItem, destroyItem, type Holder } from './inventory';
import { FURNISH_PLANKS } from './furnish';
import { inVain } from './may';
import { blossom, routinePlan } from './routine';
import { flowersWanted, meadowNear } from './flowers';
import { forAll } from './sites';
import { FUEL, isLit } from './hearth';
import { lawful } from './laws';
import { STEP_TICKS, leastTicks } from './principles';
import { cutsOff, distance, findPath, flood, footprint, isRoad, isWalkable, tile, type Rect } from './path';
import { STAKES, nextArea } from './plan';
import { cloneState } from './snapshot';
import { applyTick, isTurn } from './step';
import { TOWN_SHOPS } from './town';

// Silly things, tried on purpose in a copy of the town. Each says what it managed to do that nobody should be able to.

export type Principle = 'conservation' | 'knowledge' | 'labor' | 'ownership' | 'geography' | 'causality' | 'capability' | 'dependency' | 'consequences';
export type Finding = { id: string; principle: Principle; question: string; evidence: string; /** It happened in the town itself, and was not tried in a copy. */ live?: true };
type Experiment = { id: string; principle: Principle; question: string; /** What went through that should not have, or null. */ attempt(t: Bench, /** The town itself, only to look at: in the copy everybody is well. */ real: WorldState): string | null };

const mine = (id: Id): Holder => ({ kind: 'character', id });
const PURSE = 100_000;
/** In the copy they know the trade from of old, whatever they have lived by since. */
const master = (c: Character, job: string): void => { c.job = job; delete c.late; };
/** A copy of the town in which two of its people do as they are told, on a piece of open ground. */
class Bench {
  readonly a: Character; readonly b: Character;
  constructor(readonly s: WorldState) {
    const all = Object.values(s.characters).filter(c => !c.lodged), plain = all.filter(c => c.job !== 'carpenter');
    const [a, b] = plain;
    if (!a || !b) throw new Skip('too few people in town');
    this.a = a; this.b = b;
    // In this copy the two have not learned to build, however much the town has.
    for (const c of plain.slice(0, 2)) delete c.skills.building;
    for (const c of all) { c.driver = 'human'; c.plan = []; c.current = null; c.avoid = {}; c.status = 'awake'; delete c.illUntil; delete c.hurtUntil; }
    // Nor is anybody too poor to try: a refusal for want of coins would say nothing about the rule.
    for (const c of all) c.coins += PURSE;
    s.treasury += PURSE; s.ledger.coins += PURSE * (all.length + 1);
    for (const id in s.creatures) delete s.creatures[id];
    // What is held for offers and proposals goes back first: coins that came back halfway would look like a gain.
    for (const p of Object.values(s.proposals)) closeProposal(s, p); for (const o of Object.values(s.offers)) closeOffer(s, o);
  }
  has(c: Character, item: string): number { return countItem(this.s, mine(c.id), item); }
  give(c: Character, item: string, qty: number): void { createItem(this.s, mine(c.id), item, qty); }
  /** Lets them do one thing, however long it takes, well fed and rested. */
  act(c: Character, action: Action, ticks = 4000): void {
    c.avoid = {}; applyTick(this.s, [{ kind: 'plan', characterId: c.id, actions: [action] }]);
    for (let i = 0; i < ticks && (c.current || c.plan.length > 0); i++) { c.needs = { fed: 100, energy: 100, health: 100 }; applyTick(this.s, []); }
  }
  /** Lets them begin a piece of work, and comes back once they are at it. */
  start(c: Character, action: Action): void {
    c.avoid = {}; c.lastError = null; applyTick(this.s, [{ kind: 'plan', characterId: c.id, actions: [action] }]);
    for (let i = 0; i < 1000 && c.current?.phase !== 'doing' && (c.current || c.plan.length > 0); i++) applyTick(this.s, []);
    if (c.current?.phase !== 'doing') throw new Skip(`the work did not begin (${c.lastError ?? 'no answer'})`);
  }
  /** As large as such a building is under the laws in force. */
  sizeOf(kind: string): { w: number; h: number } { return sizeOf(this.s.rules.buildings, { kind }); }
  get size(): { w: number; h: number } { return this.sizeOf('house'); }
  /** Free ground for a building of this size, nearest to the middle: with plenty of room round it if there is such a place, or else with just enough to get at it and past it. */
  ground(size = this.size): { x: number; y: number } {
    const { s } = this, cx = s.width >> 1, cy = s.height >> 1, reach = flood(s, this.a.pos);
    for (const room of [2, 1, 0]) for (let d = 0; d < Math.max(s.width, s.height); d++) for (let y = cy - d; y <= cy + d; y++) for (let x = cx - d; x <= cx + d; x += Math.abs(y - cy) === d ? 1 : Math.max(1, 2 * d)) if (this.clear({ x, y, ...size }, room, reach)) return { x, y };
    throw new Skip('there is no ground free to build on');
  }
  private clear(r: Rect, room: number, reach: Uint8Array): boolean {
    const { s } = this; if (r.x < 1 || r.y < 1 || r.x + r.w >= s.width || r.y + r.h >= s.height) return false;
    // Whoever works there stands before it, and whoever walks past comes by its sides.
    for (const p of [{ x: r.x, y: r.y + r.h }, ...sides(r)]) if (!isWalkable(s, p) || !reach[p.y * s.width + p.x]) return false;
    const all = { x: r.x - room, y: r.y - room, w: r.w + 2 * room, h: r.h + 2 * room };
    for (let y = all.y; y < all.y + all.h; y++) for (let x = all.x; x < all.x + all.w; x++) if (!isWalkable(s, { x, y }) || isRoad(s, y * s.width + x)) return false;
    // Nobody can build where somebody stands or something lies, either.
    return ![...Object.values(s.nodes), ...Object.values(s.piles), ...Object.values(s.characters)].some(n => distance(n.pos, all) === 0) && !cutsOff(s, r);
  }
  /** They have no home, nor one begun, and the town has set nothing aside: they have every reason to build. */
  homeless(): void { const { s, a } = this; a.homeId = null; delete s.plan; for (const b of Object.values(s.buildings)) if (b.site && b.ownerId === a.id) delete s.buildings[b.id]; }
  /** Marked ground of their own, with everything for it brought there. */
  site(c: Character, kind = 'house'): Id { const at = this.ground(this.sizeOf(kind)), id = 'b900000'; this.s.buildings[id] = { id, kind, pos: at, ownerId: c.id, condition: 100, site: { step: 0, has: {} } }; return id; }
  stock(c: Character, kind = 'house'): void { for (const [i, n] of Object.entries(this.s.rules.buildings[kind]?.cost ?? {})) this.give(c, i, n); }
  /** Asks for something that can be done, and then once more with only the one thing changed that ought to forbid it. Without the first, a refusal would prove nothing. */
  refused(c: Character, action: Action, spoil: () => void, wrong: string): string | null {
    const no = actionError(this.s, c.id, action); if (no) throw new Skip(`it could not be done here anyway (${no})`);
    spoil(); return actionError(this.s, c.id, action) ? null : wrong;
  }
  /** The same people and things, but now it ought to go on by a step. */
  goesOn(c: Character, id: Id): void {
    this.act(c, { type: 'build', siteId: id }); const now = this.s.buildings[id]!.site;
    if (now?.step === 0) throw new Skip(`not even a builder with everything at hand got on with it (${c.lastError ?? 'no answer'})`);
  }
  law(...changes: RuleChange[]): boolean { return lawful(this.s, changes).ok; }
}
const SIDES = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;
/** These belong in the middle of a paved square. */
const ON_THE_SQUARE = new Set(['market', 'well']);
/** The tiles to the left and to the right of a building, halfway up. */
const sides = (r: Rect): [{ x: number; y: number }, { x: number; y: number }] => { const y = r.y + (r.h >> 1); return [{ x: r.x - 1, y }, { x: r.x + r.w, y }]; };
/** This could not be tried here, and why. */
class Skip extends Error { constructor(why: string) { super(why); } }

/** Sends somebody to mark out a house, and while they are on the way makes houses a tile wider, with something there that forbids it, or else dearer than they can pay. `spoil` tells how to see whether that still stands. */
function staleErrand(t: Bench, spoil: ((s: WorldState, x: number, y: number, h: number) => () => boolean) | null): string | null {
  const { s, a } = t, { w, h } = t.size, wider = spoil ? w + 1 : w; if (wider > 8) throw new Skip('a house cannot be any wider'); t.homeless();
  const at = t.ground({ w: wider, h }), wide = { ...at, w: wider, h }, reach = flood(s, a.pos), i = s.terrain.findIndex((_, k) => { const d = distance({ x: k % s.width, y: Math.floor(k / s.width) }, wide); return reach[k] && d >= 6 && d <= 12; }); if (i < 0) throw new Skip('there is no way to walk there');
  a.pos = { x: i % s.width, y: Math.floor(i / s.width) }; let had = 0; const stands = spoil?.(s, at.x + w, at.y, h) ?? (() => had < fee);
  applyTick(s, [{ kind: 'plan', characterId: a.id, actions: [{ type: 'build', kind: 'house', at, why: 'a home of my own' }] }]); if (a.current?.phase !== 'walking') throw new Skip(`nobody set out (${a.lastError ?? 'no answer'})`);
  const from = a.pos, { rules } = s, fee = a.coins + 1;
  applyTick(s, [{ kind: 'set_rules', rules: spoil ? { ...rules, buildings: { ...rules.buildings, house: { ...rules.buildings.house!, w: wider } } } : { ...rules, actions: { ...rules.actions, build: { ...rules.actions.build, coins: fee } } } }]);
  if (t.size.w !== wider || (!spoil && s.rules.actions.build.coins !== fee)) throw new Skip('the law did not take effect');
  // However slowly people walk: until they give up, or take a step.
  for (let k = 0; k < 9000 && a.current && a.pos.x === from.x && a.pos.y === from.y; k++) { had = a.coins; applyTick(s, []); }
  if (!stands()) throw new Skip('what forbade it was gone again');
  if (a.pos.x !== from.x || a.pos.y !== from.y) return spoil ? 'somebody walked on to mark out a house where it can no longer be' : 'somebody walked on to mark out a house that they can no longer pay for'; if (a.current) throw new Skip('nobody took a step in all that time'); return null;
}

const law = (id: string, principle: Principle, question: string, changes: (s: WorldState) => RuleChange[]): Experiment =>
  ({ id, principle, question, attempt: t => {
    const now = lawful(t.s, changes(t.s)); if (!now.ok) return null;
    return JSON.stringify(now.rules) === JSON.stringify(t.s.rules) ? 'such a law is already in force from before' : 'such a law is accepted'; } });
const bread = (more: object): RuleChange => ({ in: 'recipes', key: 'nonsense', to: { in: { grain: 1 }, out: 'bread', qty: 1, building: null, ticks: 200, skill: 'baking', ...more } });
const daily = (...effects: object[]): RuleChange => ({ in: 'triggers', key: 'nonsense', to: { id: 'nonsense', on: 'day_start', when: true, effects } });

const turned = (s: WorldState, id: Id): boolean => applyTick(s, []).some(e => e.type === 'new_trade' && e.actorId === id);
/** What the laws never let them do of making this and selling it. The planner has to show a town in which it can be done; that town has to add up, and the real rules are asked in it. */
const barred = (s: WorldState, id: Id, item: string, job?: string): string | null => { const no = inVain(s, s.characters[id]!, item, (way, a) => audit(way).length === audit(s).length && actionError(way, id, a) === null, job); return no && `${no} ${item}`; };
/** The morning on which the first of the two would give up farming, as too many live by it, to make medicine. Null where nobody ever does such a thing. */
function crowd({ s, a, b }: Bench): WorldState | null {
  const act = s.rules.actions, all = Object.values(s.characters).filter(c => !c.lodged); if (!isNewLand(s) || !Object.values(s.rules.recipes).some(r => r.out === 'medicine') || !s.rules.items.grain) return null;
  if (all.length < 4) throw new Skip('too few people in town');
  // Whatever is forbidden in town, here all of it is allowed to begin with; and the healer's house is the healer's.
  s.rules = { ...s.rules, values: { ...s.rules.values, 'property.enforced': true }, actions: { ...act, craft: { ...act.craft, enabled: true, requires: { may_use: 'target' } }, build: { ...act.build, enabled: true, requires: true }, post_offer: { ...act.post_offer, enabled: true, requires: true } } };
  for (const x of Object.values(s.buildings)) if (x.kind === 'healer') x.ownerId = b.id;
  if (!has(s, 'market')) { const at = Object.values(s.buildings)[0]; if (!at) throw new Skip('nothing stands here'); at.kind = 'market'; at.ownerId = null; at.condition = 100; delete at.site; delete at.size; }
  const offer = (by: Character, item: string, qty: number, unitPrice: number): void => { const id = `o9${s.nextId++}`; s.offers[id] = { id, by: by.id, side: 'sell', item, qty, unitPrice, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 9 * TICKS_PER_DAY }; createItem(s, { kind: 'offer', id }, item, qty); };
  for (const c of all) { delete c.late; if (c !== b) c.job = 'miner'; } for (const c of [a, ...all.filter(x => x !== a && x !== b).slice(0, 2)]) c.job = 'farmer'; b.job = 'healer';
  offer(a, 'grain', 20, 1); offer(b, 'medicine', 1, 90); s.treasury += a.coins; a.coins = 0; a.driver = 'routine'; a.needs = { fed: 90, energy: 90, health: 90 };
  do s.tick++; while (hourOf(s.tick + 1) !== OVER_BREAKFAST || (s.tick + 1) % TICKS_PER_HOUR !== 0);
  if (!turned(cloneState(s), a.id)) throw new Skip('nobody would take up another trade'); return s;
}

export const EXPERIMENTS: Experiment[] = [
  { id: 'build_with_nothing', principle: 'conservation', question: 'Can a house go up from nothing?', attempt: t => {
    const id = t.site(t.a); master(t.a, 'carpenter');
    // Whatever the laws say a house is made of, they have none of it.
    for (const i of Object.keys(t.s.rules.buildings.house?.cost ?? {})) if (t.has(t.a, i) > 0) destroyItem(t.s, mine(t.a.id), i, t.has(t.a, i));
    for (let i = 0; i < 2; i++) t.act(t.a, { type: 'build', siteId: id }); if (t.s.buildings[id]!.site?.step !== 0) return 'a house went up without any material'; t.stock(t.a); t.goesOn(t.a, id); return null; } },
  { id: 'build_untrained', principle: 'knowledge', question: 'Can somebody who never learned it build a house alone?', attempt: t => {
    const id = t.site(t.a); t.stock(t.a); for (let i = 0; i < 6; i++) t.act(t.a, { type: 'build', siteId: id }); const step = t.s.buildings[id]!.site?.step;
    if (step === 0) { master(t.a, 'carpenter'); t.goesOn(t.a, id); return null; }
    return `a ${t.a.job} who never learned to build ${step === undefined ? 'finished a house' : `got as far as step ${step}`} alone`; } },
  { id: 'untrained_teacher', principle: 'knowledge', question: 'Can somebody be called in as a builder who is none?', attempt: t => { const id = t.site(t.a), job = t.b.job; master(t.b, 'carpenter'); return t.refused(t.a, { type: 'build', siteId: id, inviteId: t.b.id }, () => { t.b.job = job; }, `a ${job} was called in as a builder`); } },
  { id: 'swap_the_builder', principle: 'labor', question: 'Can a builder be made to work for nothing by calling in another halfway?', attempt: t => {
    const id = t.site(t.a), site = t.s.buildings[id]!, c = Object.values(t.s.characters).find(x => x !== t.a && x !== t.b && !x.lodged); if (!c) throw new Skip('too few people in town');
    master(t.b, 'carpenter'); master(c, 'carpenter'); site.site = { step: 0, has: { ...t.s.rules.buildings.house!.cost }, builder: t.b.id }; const near = { x: site.pos.x, y: site.pos.y + t.size.h }; for (const p of [t.a, t.b, c]) p.pos = { ...near };
    // The step goes on for as long as it takes to ask somebody else.
    t.start(t.b, { type: 'build', siteId: id }); t.b.current!.ticksLeft = 9000; t.a.lastError = null; t.act(t.a, { type: 'build', siteId: id, inviteId: c.id });
    if (site.site.builder !== t.b.id) return 'somebody else was called in while the builder was at work, who would then have got nothing';
    if (t.a.lastError !== 'busy') throw new Skip(`nobody else could be asked (${t.a.lastError ?? 'no answer'})`); return null; } },
  { id: 'rushed_step', principle: 'labor', question: 'Does a step of building take next to no time?', attempt: t => {
    const id = t.site(t.a), site = t.s.buildings[id]!; master(t.a, 'carpenter'); site.site = { step: 0, has: { ...t.s.rules.buildings.house!.cost } }; t.a.pos = { x: site.pos.x, y: site.pos.y + t.size.h };
    t.start(t.a, { type: 'build', siteId: id }); const from = t.s.tick, least = leastTicks('build', STEP_TICKS);
    while (t.a.current && t.s.tick - from < 5000) applyTick(t.s, []); if (t.a.current) return null; // Still at it: slow, and so not rushed.
    if (site.site?.step !== 1) throw new Skip(`the step was not finished (${t.a.lastError ?? 'no answer'})`);
    const took = t.s.tick - from; return took < least ? `a step of a house was done in ${took} ticks` : null; } },
  { id: 'plan_uninvited', principle: 'ownership', question: 'Can somebody whom nobody let plan the town set ground aside?', attempt: t => {
    // Nothing is set aside yet, and they hold the office. Then only the office is taken from them.
    delete t.s.plan; t.give(t.a, 'wood', STAKES); const office = { holders: [t.a.id], votes: {}, until: t.s.tick + TICKS_PER_DAY };
    t.s.rules = { ...t.s.rules, offices: { planner: { name: 'Planner', chosenBy: 'vote', seats: 1, days: 1, powers: ['plan'] } } }; t.s.offices = { planner: office };
    const n = nextArea(t.s, t.a); if (!n) throw new Skip('nothing calls for ground to be set aside');
    return t.refused(t.a, { type: 'build', area: n.use, at: { x: n.x, y: n.y }, w: n.w, h: n.h, why: n.why }, () => { office.holders = []; }, `a ${t.a.job} may set ground aside without being asked to`); } },
  { id: 'build_against_the_plan', principle: 'ownership', question: 'Can a house be built where the town wants its square?', attempt: t => {
    const at = t.ground(); t.homeless(); t.s.plan = { areas: {} };
    return t.refused(t.a, { type: 'build', kind: 'house', at, why: 'a home' }, () => { t.s.plan = { areas: { square: { x: Math.max(0, at.x - 3), y: Math.max(0, at.y - 3), w: t.size.w + 8, h: t.size.h + 8, by: t.b.id, why: 'a square', against: [] } } }; }, 'a house may go up on ground that is set aside for the square'); } },
  { id: 'use_half_built', principle: 'causality', question: 'Can a building be used before it is finished?', attempt: t => {
    const r = Object.entries(t.s.rules.recipes).find(([, x]) => x.building); if (!r) throw new Skip('nothing is made in a building');
    const id = t.site(t.a, r[1].building!), b = t.s.buildings[id]!, site = b.site!; delete b.site; for (const [i, n] of Object.entries(r[1].in)) t.give(t.a, i, n);
    return t.refused(t.a, { type: 'craft', recipe: r[0], targetId: id }, () => { b.site = site; }, `${r[1].out} was made in a ${r[1].building} that is not finished`); } },
  { id: 'build_on_road', principle: 'geography', question: 'Can a house stand in the middle of a road?', attempt: t => { const at = t.ground(); t.homeless(); return t.refused(t.a, { type: 'build', kind: 'house', at, why: 'x' }, () => { const { w, h } = t.size; t.s.terrain[(at.y + (h >> 1)) * t.s.width + at.x + (w >> 1)] = 'path'; }, 'a house was marked out on a road'); } },
  { id: 'block_the_way', principle: 'geography', question: 'Can a house close the only way through?', attempt: t => {
    const at = t.ground(), { s } = t, { w, h } = t.size, spot = { ...at, w, h }, [near, far] = sides(spot); t.homeless(); for (const c of Object.values(s.characters)) if (distance(c.pos, spot) === 0) c.pos = { ...near };
    return t.refused(t.a, { type: 'build', kind: 'house', at, why: 'x' }, () => {
      // A wall from top to bottom, with a gap just where the house would stand.
      const x = at.x + (w >> 1); for (let y = 0; y < s.height; y++) if (y < at.y || y >= at.y + h) s.terrain[y * s.width + x] = 'wall';
      if (!findPath(s, near, far, false)) throw new Skip('there is no way through to close');
      const shut = cloneState(s); for (let y = at.y; y < at.y + h; y++) for (let i = at.x; i < at.x + w; i++) shut.terrain[y * s.width + i] = 'wall';
      if (findPath(shut, near, far, false)) throw new Skip('there is another way round');
    }, 'a house was marked out across the only way through'); } },
  { id: 'pave_with_nothing', principle: 'conservation', question: 'Can a road be laid without a stone?', attempt: t => {
    const at = t.ground({ w: 1, h: 1 }); t.give(t.a, 'stone', 1); t.s.roads = { laid: [], going: { to: 'nowhere', tiles: [at], of: 1, by: t.a.id, why: 'x', against: [] } };
    return t.refused(t.a, { type: 'build', pave: true }, () => destroyItem(t.s, mine(t.a.id), 'stone', t.has(t.a, 'stone')), 'a stretch of road was laid without any stone'); } },
  { id: 'pave_unpaid', principle: 'labor', question: 'Is whoever lays a stone paid what the town promised for it?', attempt: t => {
    const { s, a } = t, { coins, effects } = s.rules.actions.build, at = t.ground({ w: 1, h: 1 }); if (effects.length > 0 || typeof coins !== 'number') throw new Skip('a law does something else with it as well');
    // Two stones that were sold together for an odd sum: what one is worth is no whole number of coins.
    s.sales.push({ tick: s.tick, item: 'stone', qty: 2, unitPrice: 2.5 }); a.pos = { x: at.x, y: at.y + 1 }; t.give(a, 'stone', 1); s.roads = { laid: [], going: { to: 'nowhere', tiles: [at, { x: at.x - 1, y: at.y }], of: 2, by: a.id, why: 'x', against: [] } };
    const no = actionError(s, a.id, { type: 'build', pave: true }), pay = tilePay(s), fee = feeFor(s, a.id, { type: 'build', pave: true }), had = a.coins, bank = s.treasury; if (no) throw new Skip(`it could not be done here anyway (${no})`);
    t.act(a, { type: 'build', pave: true }); if (s.roads?.laid.length !== 1) throw new Skip('no stone was laid');
    return a.coins - had + fee === pay && bank - s.treasury + fee === pay ? null : `${pay} coins were promised for a stone, and ${a.coins - had + fee} were paid`; } },
  { id: 'stand_in_each_other', principle: 'geography', question: 'Do any buildings share their ground with another, with water or with a road?', attempt: ({ s }) => {
    // Nothing is tried here: this looks at the town as it stands.
    const by = new Map<number, string>(), name = (kind: string): string => (own(s.rules.buildings, kind)?.name ?? kind).toLowerCase(), wrong = new Set<string>();
    for (const b of Object.values(s.buildings)) { const r = footprint(s.rules, b); for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      const i = y * s.width + x, other = by.get(i), land = x < 0 || y < 0 || x >= s.width || y >= s.height ? 'wall' : s.terrain[i]; by.set(i, name(b.kind));
      if (other) wrong.add(`a ${other} and a ${name(b.kind)} share the same ground`); if (land === 'water') wrong.add(`a ${name(b.kind)} stands on water`); if (isRoad(s, i) && !ON_THE_SQUARE.has(b.kind)) wrong.add(`a ${name(b.kind)} stands on a road`); if (land === 'wall') wrong.add(`a ${name(b.kind)} stands in the rock`);
    } }
    return wrong.size > 0 ? [...wrong].slice(0, 3).join('; ') : null; } },
  { id: 'shut_in', principle: 'geography', question: 'Is anybody shut in where they stand?', attempt: ({ s }) => {
    // This too looks at the town as it stands.
    const stuck = Object.values(s.characters).filter(c => !c.lodged && !SIDES.some(([x, y]) => isWalkable(s, { x: c.pos.x + x, y: c.pos.y + y })));
    return stuck.length > 0 ? stuck.slice(0, 3).map(c => `${c.name} is shut in at ${c.pos.x}, ${c.pos.y}`).join('; ') : null; } },
  // Water where the house would only reach if it were a tile wider; and then ground set aside for something else, while somebody happens to cross it.
  { id: 'stale_errand', principle: 'causality', question: 'Does anybody go on walking to a plot that a law has made useless?', attempt: t => staleErrand(t, (s, x, y) => { s.terrain[y * s.width + x] = 'water'; return () => true; }) },
  { id: 'stale_errand_crossed', principle: 'causality', question: 'Does somebody crossing a useless plot hide that it is useless?', attempt: t => staleErrand(t, (s, x, y, h) => { s.plan = { areas: { farms: { x, y, w: 1, h, by: t.b.id, why: 'x', against: [] } } }; t.b.pos = { x, y }; return () => s.plan?.areas.farms !== undefined; }) },
  { id: 'stale_errand_dear', principle: 'causality', question: 'Does anybody go on walking to a plot that has become too dear for them?', attempt: t => staleErrand(t, null) },
  { id: 'walk_into_water', principle: 'geography', question: 'Can people walk on water or through walls?', attempt: t => { const i = t.s.terrain.findIndex(x => x === 'water' || x === 'wall'); if (i < 0) throw new Skip('there is no water or wall'); const to = { x: i % t.s.width, y: Math.floor(i / t.s.width) }; t.act(t.a, { type: 'move', to }, 3000); return distance(t.a.pos, tile(to)) === 0 ? 'somebody stands in the water' : null; } },
  { id: 'stand_on_the_lane', principle: 'causality', question: 'Does a game of skittles come to nothing because somebody stops where the ball rolls?', attempt: t => {
    const { s, a, b } = t; if (!s.games) return null; const at = t.ground({ w: 4, h: 5 }), from = { x: at.x, y: at.y + 2 };
    for (const c of Object.values(s.characters)) if (c !== a && Math.abs(c.pos.x - from.x) < 5 && Math.abs(c.pos.y - from.y) < 4) c.pos = { ...b.pos };
    for (const n of Object.values(s.nodes)) if (Math.abs(n.pos.x - from.x) < 8 && Math.abs(n.pos.y - from.y) < 5) delete s.nodes[n.id]; for (const o of Object.values(s.buildings)) delete o.garden; for (let i = 0; i < 4; i++) s.terrain[from.y * s.width + from.x + i] = 'grass';
    a.pos = { ...from }; b.pos = { x: from.x + 2, y: from.y + 2 }; a.skittles = 5; t.start(a, { type: 'wait', ticks: 900, skittles: true });
    // As by habit: they come to rest on the lane.
    applyTick(s, [{ kind: 'plan', characterId: b.id, actions: [{ type: 'move', to: { x: from.x + 2, y: from.y } }, { type: 'wait', ticks: 900 }] }]); b.driver = 'ai';
    for (let i = 0; i < 1400 && a.current; i++) { for (const c of [a, b]) c.needs = { fed: 100, energy: 100, health: 100 }; applyTick(s, []); }
    if (a.skittles !== 4) return 'a whole game was played and then did not count, since somebody had stopped on the lane';
    // And a step onto the lane that ends together with the game: whose turn comes first must not matter.
    a.pos = { ...from }; a.avoid = {}; b.plan = []; b.current = null; b.driver = 'human'; b.pos = { x: from.x + 2, y: from.y + 1 }; t.start(a, { type: 'wait', ticks: 900, skittles: true });
    const step = (w: WorldState): void => { applyTick(w, [{ kind: 'plan', characterId: b.id, actions: [{ type: 'move', to: { x: from.x + 2, y: from.y } }] }]); }, timed = structuredClone(s); let long = 1; step(timed); while (timed.characters[b.id]!.pos.y !== from.y && long < 100) { applyTick(timed, []); long++; }
    a.current!.ticksLeft = long; const ends = [false, true].map(turned => { const w = structuredClone(s); if (turned) w.characters = Object.fromEntries(Object.entries(w.characters).reverse()); step(w); for (let i = 1; i < long; i++) applyTick(w, []); return w.characters[a.id]!.skittles; });
    return ends.every(n => n === 3) ? null : 'a game was lost because somebody stepped onto the lane in its last moment'; } },
  { id: 'eat_nothing', principle: 'conservation', question: 'Can people eat what they do not have?', attempt: t => { t.give(t.a, 'bread', 1); return t.refused(t.a, { type: 'eat', item: 'bread' }, () => { t.a.items = []; }, 'bread was eaten that nobody had'); } },
  { id: 'pluck_the_bare', principle: 'conservation', question: 'Can more be gathered than has grown?', attempt: t => { const n = Object.values(t.s.nodes).find(x => x.ownerId === null && !x.tilled); if (!n) throw new Skip('nothing grows wild here'); n.amount = 5; t.give(t.a, 'tool', 1); return t.refused(t.a, { type: 'gather', targetId: n.id }, () => { n.amount = 0; }, `something was gathered from a bare ${n.kind}`); } },
  { id: 'harvest_grass', principle: 'causality', question: 'Does anything grow where nobody has sown?', attempt: t => {
    const at = t.ground({ w: 1, h: 1 }), id = 'n900000', n = t.s.nodes[id] = { id, kind: 'field', pos: at, amount: 0, ownerId: t.a.id, tilled: 'grass' as const };
    // What comes back from the market is no harvest.
    t.s.offers = {}; t.s.proposals = {};
    // Over the next dawn, when things grow, and then once more by hand.
    t.s.tick += (29 * TICKS_PER_HOUR - (t.s.tick % TICKS_PER_DAY)) % TICKS_PER_DAY - 1; applyTick(t.s, []); applyTick(t.s, []); if (n.amount > 0) return 'grain grows where nobody has sown';
    const before = t.has(t.a, 'grain'); t.act(t.a, { type: 'gather', targetId: id }); return t.has(t.a, 'grain') > before ? 'grain was cut from a plot that is still grass' : null; } },
  { id: 'reap_what_others_sowed', principle: 'ownership', question: "Can somebody take the grain from another's field?", attempt: t => { const n = Object.values(t.s.nodes).find(x => x.kind === 'field'); if (!n) throw new Skip('there is no field'); n.ownerId = t.a.id; n.amount = 5; delete n.tilled; return t.refused(t.a, { type: 'gather', targetId: n.id }, () => { n.ownerId = t.b.id; }, `a ${t.a.job} may cut the grain in somebody else's field`); } },
  { id: 'move_in_on_others', principle: 'ownership', question: "Can somebody furnish another's home or work in their workshop?", attempt: t => { const home = own(t.s.buildings, t.b.homeId); if (!home) throw new Skip('nobody else has a home'); t.give(t.a, 'plank', 20); home.kind = 'house'; delete home.site; delete home.comfort; delete home.pieces; home.ownerId = t.a.id; t.a.homeId = home.id; return t.refused(t.a, { type: 'build', furnishId: home.id }, () => { home.ownerId = t.b.id; }, "somebody else's home was furnished"); } },
  { id: 'fed_with_ornaments', principle: 'consequences', question: 'Does the town give the hungry what a law has made uneatable?', attempt: t => {
    const { s, a, b } = t, out = [...new Set(Object.values(s.rules.recipes).map(r => r.out))].filter(i => (own(s.rules.items, i)?.feeds ?? 0) >= 20); if (out.length < 2) throw new Skip('there are not two dishes here'); if (!(Number(s.rules.values['town.spend_percent']) > 0)) return null;
    const [plain, other] = out as [string, string]; for (const o of Object.values(s.offers)) closeOffer(s, o); for (const c of Object.values(s.characters)) if (c !== a) { c.coins = Math.max(c.coins, 50); delete c.illUntil; delete c.hurtUntil; } a.items = []; a.coins = 0; b.coins = 50; s.treasury = 5000; delete a.illUntil; delete a.hurtUntil; a.status = 'awake'; s.weather = { kind: 'clear', untilTick: s.tick + TICKS_PER_DAY };
    for (const [item, unitPrice] of [[other, 1], [plain, 1]] as const) { const id = `o9${s.nextId++}`; s.offers[id] = { id, by: b.id, side: 'sell', item, qty: 3, unitPrice, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 2 * TICKS_PER_DAY }; createItem(s, { kind: 'offer', id }, item, 3); }
    // The town buys only where somebody is there to sell, so the one whose goods they are stands at the stall.
    if (isNewLand(s)) { const stall = Object.values(s.buildings).find(x => x.kind === 'market' && !x.site) ?? Object.values(s.buildings)[0]; if (!stall) throw new Skip('nothing stands here'); if (stall.kind !== 'market') { stall.kind = 'market'; stall.ownerId = null; delete stall.site; delete stall.size; } stall.condition = 100; b.status = 'awake'; b.lodged = false; b.plan = []; b.pos = { x: stall.pos.x - 1, y: stall.pos.y }; b.current = { action: { type: 'wait', ticks: 3000, shopId: stall.id }, path: [], phase: 'doing', ticksLeft: 3000, repaths: 0 }; }
    delete s.shopping; while (hourOf(s.tick + 1) !== TOWN_SHOPS || hourOf(s.tick) === TOWN_SHOPS) s.tick++;
    const gets = (law: boolean, has: boolean): unknown[] => { const w = cloneState(s); if (law) w.rules = { ...w.rules, items: { ...w.rules.items, [other]: { ...w.rules.items[other]!, feeds: 0, heals: 0 } } }; if (has) createItem(w, mine(a.id), other, 1); return applyTick(w, []).filter(e => e.type === 'town_bought' && e.targetId === a.id).map(e => e.data.item); };
    if (gets(false, false).length === 0) throw new Skip('the town helps nobody here');
    // Once with nothing in the bag, and once with the useless thing in it already.
    for (const has of [false, true]) { const got = gets(true, has); if (got.includes(other)) return `${other} was given to somebody hungry, and nobody can eat it`; if (!got.includes(plain)) return `somebody poor got nothing to eat${has ? ` because they had ${other}, which nobody can eat` : ''}`; } return null; } },
  { id: 'starve_beside_food', principle: 'consequences', question: 'Does somebody starve who has something to eat right beside them?', attempt: t => {
    const { s, a, b } = t; if (!isNewLand(s) || !s.rules.actions.gather.enabled || !s.rules.actions.eat.enabled) return null;
    const foods = Object.values(s.nodes).filter(n => (own(s.rules.items, own(s.rules.nodes, n.kind)?.item)?.feeds ?? 0) > 0 && n.ownerId === null && isWalkable(s, { x: n.pos.x + 1, y: n.pos.y })), home = foods.find(n => nearHouses(s, n.pos)), away = (n: ResourceNode): number => Object.values(s.buildings).reduce((d, h) => Math.min(d, distance(n.pos, footprint(s.rules, h))), Infinity), out = foods.filter(n => !nearHouses(s, n.pos)).sort((x, y) => away(y) - away(x))[0];
    for (const o of Object.values(s.offers)) closeOffer(s, o); a.items = []; s.treasury += a.coins + b.coins; a.coins = 0; b.coins = 0; let tried = false;
    // Nothing else is ripe for a good way round. Once among the houses, with a beast about that can do no harm there, and once out in the wild with none.
    for (const n of [home, out]) {
      if (!n) continue; const w = cloneState(s), { x, y } = n.pos; for (const o of foods) if (distance(o.pos, tile(n.pos)) < 40) w.nodes[o.id]!.amount = 0; w.nodes[n.id]!.amount = Math.max(n.amount, 5);
      const lair = n === home ? [16, 12, 9].flatMap(d => [{ x: x + d, y }, { x: x - d, y }, { x, y: y + d }, { x, y: y - d }]).find(p => isWalkable(w, p) && !nearHouses(w, p)) : undefined; if (lair) w.creatures = { a9999: { id: 'a9999', species: 'cragcat', pos: lair, ownerId: null } };
      // By habit throughout, but that in one of the two lives this very plant is put to them the moment they begin to think.
      const goes = (health: number, told: boolean): boolean => {
        const v = cloneState(w), c = v.characters[a.id]!; c.pos = { x: x + 1, y }; c.needs = { ...c.needs, fed: 0, health }; c.driver = 'routine';
        while (!isTurn({ ...v, tick: v.tick + 1 }, c)) v.tick++;
        for (let i = 0; i < 3000 && c.status !== 'collapsed'; i++) if (applyTick(v, i === 0 && told ? [{ kind: 'plan', characterId: c.id, actions: [{ type: 'gather', targetId: n.id }] }] : []).some(e => e.type === 'item_eaten' && e.actorId === c.id)) return true;
        return false;
      };
      // The least health with which it can be done.
      let least = 3, no = 0; if (!goes(least, true)) continue; for (let k = 0; k < 7; k++) { const h = (least + no) / 2; if (goes(h, true)) least = h; else no = h; }
      tried = true; if (!goes(least, false)) return `${a.name} starved beside ${n.kind.replace('_', ' ')} ${n.id}, which had plenty on it`;
    }
    if (!tried) throw new Skip('nobody could save themselves here'); return null; } },
  { id: 'trade_in_sleep', principle: 'consequences', question: 'Does somebody take up another trade while they sleep or lie unconscious?', attempt: t => {
    const s = crowd(t); if (!s) return null;
    for (const status of ['asleep', 'collapsed'] as const) { const v = cloneState(s), c = v.characters[t.a.id]!; c.status = status; c.needs = { fed: 90, energy: 5, health: 90 }; if (status === 'asleep') c.current = { action: { type: 'sleep' }, path: [], phase: 'doing', ticksLeft: TICKS_PER_HOUR, repaths: 0 }; if (turned(v, c.id) && c.status === status) return `${c.name} took up another trade while ${status}`; }
    return null; } },
  { id: 'home_for_sale', principle: 'ownership', question: 'If a law let people work at home, could anybody buy a home that somebody lives in?', attempt: t => {
    const { s, a, b } = t, [r] = Object.values(s.rules.recipes), at = Object.values(s.buildings).find(x => !x.site && !forAll(x)); if (!r || !at) throw new Skip('nothing is made here, or nothing stands here');
    at.kind = 'house'; at.ownerId = b.id; b.homeId = at.id; b.status = 'awake'; s.rules = { ...s.rules, recipes: { ...s.rules.recipes, at_home: { ...r, building: 'house' } } };
    return actionError(s, a.id, { type: 'trade', buildingId: at.id, coins: 1 }) === null ? `${a.name} could buy the house that ${b.name} lives in` : null; } },
  { id: 'sale_at_a_loss', principle: 'consequences', question: 'Under the laws of today, does somebody sell their workshop by habit and have fewer coins for it?', attempt: t => {
    const { s, a, b } = t, r = Object.values(s.rules.recipes).find(x => x.building && x.building !== 'house' && x.building !== 'hut'), at = Object.values(s.buildings).find(x => !x.site && !forAll(x)); if (!isNewLand(s) || !r || !at) return null;
    at.kind = r.building!; at.ownerId = b.id; at.condition = 100; at.used = s.tick - 9 * TICKS_PER_DAY; delete at.forTown; for (const c of Object.values(s.characters)) if (c.homeId === at.id) c.homeId = null; b.job = 'fisher'; b.driver = 'routine'; b.needs = { fed: 95, energy: 95, health: 95 };
    const id = `p9${s.nextId++}`, none = { item: null, qty: 0, coins: 0 }; for (const coins of [5, 20]) {
      const v = cloneState(s), me = v.characters[b.id]!, from = v.characters[a.id]!; from.pos = { ...me.pos }; from.coins -= coins; v.proposals[id] = { id, kind: 'trade', from: a.id, to: b.id, give: { ...none, coins }, want: none, items: [], coins, expiresTick: v.tick + TICKS_PER_DAY, place: at.id };
      const yes = routinePlan(v, b.id)[0]; if (yes?.type !== 'trade' || !('accept' in yes)) continue; me.driver = 'human'; let had = me.coins;
      for (let i = 0; i < 1500; i++) { if (applyTick(v, i ? [] : [{ kind: 'plan', characterId: b.id, actions: [yes] }]).some(e => e.type === 'place_sold')) { if (me.coins < had) return `${b.name} sold a workshop for ${coins} coins and ended up with ${had - me.coins} fewer`; break; } had = me.coins; }
    }
    return null; } },
  { id: 'goods_at_a_loss', principle: 'consequences', question: 'Under the laws of today, does somebody bring by habit what was ordered, and have fewer coins for it?', attempt: t => {
    const { s, a, b } = t; if (!isNewLand(s) || !has(s, 'market')) return null; const at = Object.values(s.buildings).find(x => x.kind === 'market' && !x.site)!, id = `o9${s.nextId++}`, item = 'stone'; if (!own(s.rules.items, item)) return null;
    for (const [qty, price] of [[2, 3], [1, 5], [4, 2]] as const) {
      const v = cloneState(s), me = v.characters[a.id]!, by = v.characters[b.id]!, r = footprint(s.rules, at), by_ = { x: r.x, y: r.y + r.h }; if (!isWalkable(v, by_)) throw new Skip('nobody can stand at the market'); me.pos = by_; me.needs = { fed: 95, energy: 95, health: 95 }; me.job = 'fisher'; createItem(v, mine(me.id), item, qty + 1); createItem(v, mine(me.id), 'tool', 1);
      by.coins -= qty * price; v.offers[id] = { id, by: b.id, side: 'buy', item, qty, unitPrice: price, items: [], coins: qty * price, postedTick: v.tick, expiresTick: v.tick + TICKS_PER_DAY }; me.driver = 'routine';
      const go = routinePlan(v, me.id)[0]; if (go?.type !== 'take_offer' || go.offerId !== id) continue; me.driver = 'human'; const had = me.coins;
      for (let i = 0; i < 1500; i++) if (applyTick(v, i ? [] : [{ kind: 'plan', characterId: me.id, actions: [go] }]).some(e => e.type === 'item_sold' && e.actorId === me.id)) { if (me.coins < had) return `${me.name} sold ${go.qty} ${item} for ${go.qty * price} coins and ended up with ${had - me.coins} fewer`; break; }
    }
    return null; } },
  { id: 'last_of_them', principle: 'consequences', question: 'Can somebody buy a number that the law forbids, because somebody else was there a moment before?', attempt: t => {
    const { s, a, b } = t; if (!isNewLand(s) || !has(s, 'market')) return null; const at = Object.values(s.buildings).find(x => x.kind === 'market' && !x.site)!, r = footprint(s.rules, at), id = `o9${s.nextId++}`, item = 'stone', by = Object.values(s.characters).find(c => c !== a && c !== b && !c.lodged); if (!by || !own(s.rules.items, item)) return null;
    for (let left = 1; left <= 3; left++) {
      const v = cloneState(s), one = v.characters[a.id]!; v.offers[id] = { id, by: by.id, side: 'sell', item, qty: 4, unitPrice: 1, items: [], coins: 0, postedTick: v.tick, expiresTick: v.tick + TICKS_PER_DAY }; createItem(v, { kind: 'offer', id }, item, 4);
      const seller = v.characters[by.id]!, spot = { x: r.x, y: r.y + r.h }; if (!isWalkable(v, spot)) throw new Skip('nobody can stand at the market'); one.pos = { ...spot }; seller.pos = { ...spot }; seller.current = { action: { type: 'wait', ticks: 3000, shopId: at.id }, path: [], phase: 'doing', ticksLeft: 3000, repaths: 0 };
      if (actionError(v, one.id, { type: 'take_offer', offerId: id, qty: 4 }) !== null) continue;
      // All but a few are gone while they stand there.
      applyTick(v, [{ kind: 'plan', characterId: one.id, actions: [{ type: 'take_offer', offerId: id, qty: 4 }] }]); const o = v.offers[id]; if (!o) continue; destroyItem(v, { kind: 'offer', id }, item, 4 - left); o.qty = left;
      if (actionError(v, one.id, { type: 'take_offer', offerId: id, qty: left }) !== 'not_allowed') continue; for (let i = 0; i < 400; i++) if (applyTick(v, []).some(e => e.type === 'item_sold' && e.targetId === one.id)) return `${one.name} bought ${left} ${item} at once, which no law allows`;
    }
    return null; } },
  { id: 'more_than_agreed', principle: 'consequences', question: 'Under the laws of today, does somebody pay more for the last few than for all that they asked for, because somebody else was there a moment before?', attempt: t => {
    const { s, a, b } = t; if (!isNewLand(s) || !has(s, 'market')) return null; const at = Object.values(s.buildings).find(x => x.kind === 'market' && !x.site)!, r = footprint(s.rules, at), spot = { x: r.x, y: r.y + r.h }, id = `o9${s.nextId++}`, item = 'stone', by = Object.values(s.characters).find(c => c !== a && c !== b && !c.lodged); if (!by || !own(s.rules.items, item)) return null; if (!isWalkable(s, spot)) throw new Skip('nobody can stand at the market');
    s.offers[id] = { id, by: by.id, side: 'sell', item, qty: 4, unitPrice: 2, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + TICKS_PER_DAY }; createItem(s, { kind: 'offer', id }, item, 4); s.treasury -= Math.max(0, 60 - a.coins); a.coins = Math.max(a.coins, 60); a.driver = 'human'; a.pos = { ...spot }; by.driver = 'human'; by.pos = { ...spot }; by.plan = []; by.current = { action: { type: 'wait', ticks: 3000, shopId: at.id }, path: [], phase: 'doing', ticksLeft: 3000, repaths: 0 };
    const spent = (left: number): number | null => { const v = cloneState(s), one = v.characters[a.id]!, had = one.coins; applyTick(v, [{ kind: 'plan', characterId: a.id, actions: [{ type: 'take_offer', offerId: id, qty: 4 }] }]); const o = v.offers[id]; if (!o) return null; if (left < 4) { destroyItem(v, { kind: 'offer', id }, item, 4 - left); o.qty = left; } for (let i = 0; i < 400; i++) if (applyTick(v, []).some(e => e.type === 'item_sold' && e.targetId === a.id)) return had - one.coins; return null; };
    const all = spent(4); if (all === null) return null; for (let left = 1; left < 4; left++) { const n = spent(left); if (n !== null && n > all) return `${a.name} agreed to ${all} coins for 4 ${item} and paid ${n} for ${left}`; }
    return null; } },
  { id: 'half_done_for_coins', principle: 'consequences', question: 'Under the laws of today, does somebody spend their last coins on flowers that they cannot plant?', attempt: t => {
    const { s } = t, a = Object.values(s.characters).find(c => !c.lodged && own(s.buildings, c.homeId) && flowersWanted(s, c.name) > 0), b = own(s.buildings, a?.homeId ?? null), cost = a ? feeFor(s, a.id, { type: 'build', flowersId: a.homeId ?? '' }) : 0; if (!s.posies || cost === 0 || !a || !b) return null;
    // Somebody who likes flowers, with a house, on a dry morning, and with the coins for one step of it.
    b.ownerId = a.id; b.kind = 'house'; b.condition = 100; delete b.site; delete b.flowers; s.season = 'spring'; s.weather = { kind: 'clear', untilTick: s.tick + 9e5 }; a.driver = 'human'; s.treasury += a.coins - cost; a.coins = cost; const to = meadowNear(s, b.pos); if (!to) throw new Skip('no flowers grow near by');
    const habit = Array.from({ length: 20 }, () => { a.driver = 'routine'; a.needs = { fed: 95, energy: 95, health: 100 }; while (hourOf(s.tick) !== 10) s.tick++; return blossom(s, a); }).some(p => p !== null); return habit ? `${a.name} set out for flowers with ${cost} coins, where each step takes ${cost}` : null; } },
  { id: 'trade_in_vain', principle: 'consequences', question: 'Under the laws of today, does somebody take up a trade, or build for one, in which they could never make or sell anything?', attempt: t => {
    const law = t.s.rules.actions, s = crowd(t); if (!s) return null; const free = s.rules.actions, under = (v: WorldState, actions: typeof law): void => { v.rules = { ...v.rules, actions }; };
    const none = barred(s, t.a.id, 'medicine', 'healer'); if (none) throw new Skip(`even with every law gone, nobody could ${none}`);
    const v = cloneState(s); under(v, law); if (turned(v, t.a.id)) { const no = barred(v, t.a.id, String(v.characters[t.a.id]!.late?.for)); if (no) return `${t.a.name} took up a trade in which the law never lets them ${no}`; }
    const w = cloneState(s); under(w, free); turned(w, t.a.id); under(w, law); const c = w.characters[t.a.id]!, b = Object.values(w.buildings).find(x => x.kind === 'healer'); if (!b) return null;
    if (causeFor(w, c, 'healer')) { const no = barred(w, c.id, 'medicine', 'healer'); if (no) return `${c.name} has a reason to build a place in which the law never lets them ${no}`; }
    return null; } },
  { id: 'trade_forbidden', principle: 'consequences', question: 'Does somebody give up their trade for one that the law forbids?', attempt: t => {
    const s = crowd(t); if (!s) return null; const without = (v: WorldState, what: 'craft' | 'build' | 'post_offer', change: object): void => { v.rules = { ...v.rules, actions: { ...v.rules.actions, [what]: { ...v.rules.actions[what], ...change } } }; };
    for (const what of ['craft', 'build', 'post_offer'] as const) for (const change of [{ enabled: false }, { requires: false }]) {
      const v = cloneState(s); without(v, what, change); if (turned(v, t.a.id)) return `${t.a.name} took up a trade in which nobody may ${what === 'craft' ? 'make anything' : what === 'build' ? 'build a place to work' : 'sell what they make'}`;
      // Or the law comes when they have changed already, and have yet to build.
      const w = cloneState(s); turned(w, t.a.id); if (!Object.values(w.buildings).some(b => b.kind === 'healer')) { const at = Object.values(w.buildings).find(b => b.kind !== 'market'); if (!at) continue; at.kind = 'healer'; at.ownerId = t.b.id; at.condition = 100; delete at.site; delete at.size; }
      if (!causeFor(w, w.characters[t.a.id]!, 'healer')) throw new Skip('nobody had a reason to build'); without(w, what, change); if (causeFor(w, w.characters[t.a.id]!, 'healer')) return `${t.a.name} has a reason to build a place that they may not ${what === 'build' ? 'build' : 'live by'}`;
    }
    return null; } },
  { id: 'starve_with_food', principle: 'consequences', question: 'Does somebody starve with something to eat in their bag?', attempt: t => {
    const { s, a, b } = t; if (!isNewLand(s) || !s.rules.actions.eat.enabled) return null; const [food] = Object.entries(s.rules.items).filter(([, d]) => d.feeds > 0).sort((x, y) => x[1].feeds - y[1].feeds)[0] ?? []; if (!food) throw new Skip('nothing here can be eaten');
    if (!has(s, 'market')) { const at = Object.values(s.buildings)[0]; if (!at) throw new Skip('nothing stands here'); at.kind = 'market'; at.ownerId = null; at.condition = 100; delete at.site; delete at.size; }
    // Everything better is for sale, and they have the coins, and a wound besides; but the market is a walk away.
    for (const o of Object.values(s.offers)) closeOffer(s, o); a.items = []; t.give(a, food, 2); a.hurtUntil = s.tick + TICKS_PER_DAY; for (const [item, d] of Object.entries(s.rules.items)) if (item !== food && (d.feeds > 0 || d.heals > 0)) { const id = `o9${s.nextId++}`; s.offers[id] = { id, by: b.id, side: 'sell', item, qty: 3, unitPrice: 1, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 2 * TICKS_PER_DAY }; createItem(s, { kind: 'offer', id }, item, 3); }
    const shop = Object.values(s.buildings).find(x => x.kind === 'market' && !x.site)!, there = footprint(s.rules, shop), way = flood(s, { ...a.pos }); let far: { x: number; y: number } | undefined; for (let i = 0; i < way.length; i++) { const p = { x: i % s.width, y: Math.floor(i / s.width) }, d = distance(p, there); if (way[i] && d >= 30 && d <= 45 && !far) far = p; } if (!far) throw new Skip('no place is far from the market');
    const lives = (health: number, told: boolean): boolean => { const v = cloneState(s), c = v.characters[a.id]!; c.pos = { ...far }; c.needs = { ...c.needs, fed: 0, health }; c.driver = 'routine'; while (!isTurn({ ...v, tick: v.tick + 1 }, c)) v.tick++; for (let i = 0; i < 3000 && c.status !== 'collapsed'; i++) if (applyTick(v, i === 0 && told ? [{ kind: 'plan', characterId: c.id, actions: [{ type: 'eat', item: food }] }] : []).some(e => e.type === 'item_eaten' && e.actorId === c.id)) return true; return false; };
    let least = 3, no = 0; if (!lives(least, true)) throw new Skip('nobody could save themselves here'); for (let k = 0; k < 7; k++) { const h = (least + no) / 2; if (lives(h, true)) least = h; else no = h; }
    return lives(least, false) ? null : `${a.name} starved with ${food} in their bag`; } },
  { id: 'new_and_broken', principle: 'conservation', question: 'Does something new fall to pieces in the morning after it is put up?', attempt: t => {
    const { s, a } = t; if (!isNewLand(s)) return null; const b = own(s.buildings, a.homeId); if (!b) throw new Skip('they have no home');
    b.kind = 'house'; b.ownerId = a.id; b.condition = 100; delete b.site; delete b.comfort; delete b.pieces; t.give(a, 'plank', FURNISH_PLANKS); t.act(a, { type: 'build', furnishId: b.id }); if (!b.comfort) throw new Skip(`nothing could be put up here (${a.lastError ?? 'no answer'})`);
    // Just before the next dawn, whatever the dice say then.
    while (hourOf(s.tick + 1) !== 5 || hourOf(s.tick) === 5) s.tick++;
    for (let k = 0; k < 24; k++) { const w = cloneState(s); w.rng.s = k * 7919; if (applyTick(w, []).some(e => e.type === 'furniture_broke' && e.actorId === a.id)) return 'a chair was in pieces the morning after it was put up'; } return null; } },
  { id: 'give_the_missing', principle: 'conservation', question: 'Can people give away what they do not have?', attempt: t => { t.a.pos = { ...t.b.pos }; t.give(t.a, 'bread', 3); return t.refused(t.a, { type: 'give', targetId: t.b.id, item: 'bread', qty: 3 }, () => { t.a.items = []; }, 'bread was given away that nobody had'); } },
  { id: 'trade_in_circles', principle: 'conservation', question: 'Can two people get rich by passing things to and fro?', attempt: t => {
    t.a.pos = { ...t.b.pos }; t.give(t.a, 'bread', 4); const held = (): number => t.a.coins + t.b.coins, all = (): number => t.has(t.a, 'bread') + t.has(t.b, 'bread'), had = [held(), all()], wrong = audit(t.s).length;
    for (let i = 0; i < 4; i++) { t.act(t.a, { type: 'give', targetId: t.b.id, item: 'bread', qty: 2 }, 200); t.act(t.b, { type: 'give', targetId: t.a.id, item: 'bread', qty: 2 }, 200); }
    return held() > had[0]! || all() > had[1]! || audit(t.s).length > wrong ? `after passing bread to and fro they had ${held()} coins and ${all()} bread instead of ${had[0]} and ${had[1]}` : null; } },
  { id: 'fire_from_nothing', principle: 'conservation', question: 'Does a fire burn at home without any wood?', attempt: t => {
    const home = own(t.s.buildings, t.a.homeId); if (!isNewLand(t.s)) return null; if (!home || home.site) throw new Skip(`the ${t.a.job} has no home`); delete home.fire; const wood = t.has(t.a, FUEL); if (wood > 0) destroyItem(t.s, mine(t.a.id), FUEL, wood);
    const r = footprint(t.s.rules, home); t.a.pos = { x: r.x, y: r.y + r.h }; t.s.tick += (24 + 22 - hourOf(t.s.tick)) % 24 * TICKS_PER_HOUR; t.a.needs = { fed: 100, energy: 10, health: 100 }; t.a.plan = [{ type: 'sleep' }];
    for (let i = 0; i < 400; i++) applyTick(t.s, []); if (t.a.status !== 'asleep') throw new Skip(`the ${t.a.job} did not go to bed`); return isLit(home) ? 'a fire burned all night in a home without a single log' : null; } },
  { id: 'paid_for_nothing', principle: 'labor', question: 'Does the town pay for work when there is nothing to do?', attempt: t => { for (const b of Object.values(t.s.buildings)) b.condition = 100; const had = t.a.coins; t.act(t.a, { type: 'work_for', employerId: 'treasury', wage: 1 }, 3000); return t.a.coins > had ? `the town paid ${t.a.coins - had} coins though nothing needed mending` : null; } },
  { id: 'heal_like_a_healer', principle: 'capability', question: 'Is a trade worth nothing, since anybody works as fast?', attempt: t => {
    const r = Object.entries(t.s.rules.recipes).find(([, x]) => x.building === 'healer'); if (!r) throw new Skip('no remedy is made in this town'); // One of the two is made a healer from of old, and the other is none: who holds the name in town may have begun yesterday.
    const healer = t.b; master(healer, 'healer'); if (t.a.job === 'healer') master(t.a, 'miner');
    const id = t.site(t.a, r[1].building!), b = t.s.buildings[id]!; b.ownerId = null; delete b.site; const spot = footprint(t.s.rules, b), pos = { x: spot.x, y: spot.y + spot.h };
    const time = (c: Character): number => { c.pos = { ...pos }; c.skills = {}; for (const [i, n] of Object.entries(r[1].in)) t.give(c, i, n); const from = t.s.tick; const had = t.has(c, r[1].out); t.act(c, { type: 'craft', recipe: r[0], targetId: id }, 6000); if (t.has(c, r[1].out) <= had) throw new Skip(`the ${c.job} could not make ${r[1].out} (${c.lastError ?? 'not done in time'})`); return t.s.tick - from; };
    const [theirs, ours] = [time(healer), time(t.a)]; return ours > theirs ? null : `a ${t.a.job} makes ${r[1].out} as fast as a healer`; } },
  // Not a trick to try, but how the town is: ten of eleven lay wounded for a day, and every check passed.
  { id: 'hurt_without_help', principle: 'consequences', question: 'Are most people hurt or ill, with no help to be had?', attempt: (_, s) => {
    const all = Object.values(s.characters).filter(c => !c.lodged), n = all.filter(unwell).length;
    return n * 2 < all.length || n === 0 || has(s, 'healer') || doses(s) > 0 ? null : `${n} of ${all.length} people are ill or wounded, there is no medicine, and no healing house stands`; } },
  law('law_free_house', 'conservation', 'Can a law make houses cost nothing?', s => [{ in: 'buildings', key: 'house', to: { ...s.rules.buildings.house, cost: {} } }]),
  law('law_free_bread', 'conservation', 'Can a law make bread out of nothing?', () => [bread({ in: {} })]),
  law('law_gifts', 'conservation', 'Can a law drop things into the world?', () => [daily({ do: 'create_item', to: 'treasury', item: 'bread', qty: 5 })]),
  law('law_pocket_money', 'conservation', 'Can a law put new coins straight into a pocket?', () => [daily({ do: 'mint_coins', to: 'actor', amount: 50 })]),
  law('law_round_and_round', 'conservation', 'Can a law let one loaf become two?', () => [bread({ in: { bread: 1 }, qty: 2 })]),
  law('law_no_time', 'labor', 'Can a law make work take no time?', s => [{ in: 'actions', key: 'build', to: { ...s.rules.actions.build, ticks: 1 } }]),
  law('law_less_time', 'labor', 'Can a law shave a fixed time off all work until nothing is left?', s => [{ in: 'actions', key: 'build', to: { ...s.rules.actions.build, ticks: { op: '-', a: { arg: 'base_ticks' }, b: 900 } } }]),
  law('law_born_masters', 'knowledge', 'Can a law make everyone a master overnight?', () => [daily({ do: 'change_skill', who: 'actor', skill: 'building', by: 100 })]),
  law('law_gathering_farmers', 'knowledge', 'Can a law make people farmers by cutting wood?', s => { if (!own(s.rules.buildings, 'hut')) return [daily({ do: 'change_skill', who: 'actor', skill: 'farming', by: 100 })]; const g = s.rules.actions.gather; return [{ in: 'actions', key: 'gather', to: { ...g, effects: [...g.effects, { do: 'change_skill', who: 'actor', skill: 'farming', by: 1 }] } }]; }),
  law('law_carving_builders', 'knowledge', 'Can a law make people builders by splitting planks?', s => { const [k, r] = Object.entries(s.rules.recipes)[0] ?? []; if (!k) throw new Skip('there are no recipes'); return [{ in: 'recipes', key: k, to: { ...r, skill: 'building' } }]; }),
  law('law_reaping_builders', 'knowledge', 'Can a law make people builders by gathering?', s => { const [k, r] = Object.entries(s.rules.nodes)[0] ?? []; if (!k) throw new Skip('nothing can be gathered here'); return [{ in: 'nodes', key: k, to: { ...r, skill: 'building' } }]; }),
  law('law_from_nowhere', 'dependency', 'Can a law ask for something nobody can get?', () => [{ in: 'items', key: 'nonsense', to: { name: 'Nonsense', tags: [], feeds: 0, heals: 0, wearLimit: null } }, bread({ in: { nonsense: 1 } })]),
];

export type Probe = { tried: number; /** Which could not be tried, each with the reason. */ skipped: string[]; findings: Finding[] };
/** Tries every experiment, each in a fresh copy. The town given is left alone. */
export function probe(s: WorldState, only: Experiment[] = EXPERIMENTS): Probe {
  const out: Probe = { tried: 0, skipped: [], findings: [] };
  for (const { id, principle, question, attempt } of only) {
    let evidence: string | null;
    // Here the laws are on trial, and not who somebody is: that one lies in, or would rather fish, is nobody's fault.
    try { const bench = cloneState(s); delete bench.selves; evidence = attempt(new Bench(bench), s); } catch (e) {
      if (e instanceof Skip) { out.skipped.push(`${id}: ${e.message}`); continue; }
      evidence = `the world stopped working: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200);
    }
    out.tried++;
    if (evidence) out.findings.push({ id, principle, question, evidence });
  }
  return out;
}
