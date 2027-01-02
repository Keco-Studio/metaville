import type { MemoryStore } from '@metaville/minds';
import { atEase, called, pastime, whereto } from './pastime';
import { HANDY, worstPublicBuilding, atHearth, cooksAt, forAll, isLit, workThere, countItem, distance, footprint, holderOf, inSickbed, jobSite, marketStock, workStock, shelterOf, shopFronts, shopOf, sickbed, tile, WORK_TICKS, makingTicks, flowerWork, snowmanAt, fieldRect, gardenOf, gardenRect, gardenWork, nextTile, isGame, isTune, isOpen, isThere, keeps as sellsAt, mates, shopFor, shopGoods, yields } from '@metaville/sim';
import { AREA_NAMES, own, type Action, type Building, type Character, type CharacterView, type Detail, type Place, type Pos, type ResourceNode, type WorldState } from '@metaville/shared';

/** How near two people are when they talk. */
export const WITHIN_WORDS = 3;
const near = (a: Character, b: Character): boolean => a.status === 'awake' && b.status === 'awake' && distance(a.pos, tile(b.pos)) <= WITHIN_WORDS;
/** Whom somebody is speaking to now. Whoever has walked off, or gone to sleep, is not being spoken to. */
function speaksTo(s: WorldState, c: Character): Character | undefined { const a = c.current?.phase === 'doing' ? c.current.action : undefined, other = a?.type === 'talk' ? own(s.characters, a.targetId) : undefined; return other && near(c, other) ? other : undefined; }
const talksWith = (s: WorldState, c: Character): Character | undefined => (c.status !== 'awake' ? undefined : speaksTo(s, c) ?? Object.values(s.characters).find(o => o !== c && speaksTo(s, o) === c));

/** Whoever cuts a tree or breaks a rock, and from which side. On a stump there is nothing to cut. */
function felling(c: Character, tree: ResourceNode): Pick<CharacterView, 'felling'> {
  const { x, y } = tree.pos; const rock = tree.kind !== 'tree'; if (tree.amount < 1 || (c.pos.y === y && c.pos.x === x)) return {};
  return { felling: { tree: tree.id, ...(rock ? { rock: true as const } : {}), ...(c.pos.x === x ? {} : { side: c.pos.x < x ? 'left' as const : 'right' as const }) } };
}
/** The tile beside somebody that they work on, within a stretch of ground. */
const beside = (p: Pos, r: { x: number; y: number; w: number; h: number }): Pos => {
  const x = Math.max(r.x, Math.min(r.x + r.w - 1, p.x)), y = Math.max(r.y, Math.min(r.y + r.h - 1, p.y));
  return x === p.x && y === p.y ? { x: x + 1 < r.x + r.w ? x + 1 : x - 1, y } : { x, y };
};
/** What somebody has their hands on out of doors, so that they are shown at it. A tree or a rock is told by `felling`. */
function worksAt(s: WorldState, c: Character, a: Action | undefined, spot: ResourceNode | undefined): Pick<CharacterView, 'works'> {
  if (spot) return ['tree', 'rock', 'ore_vein'].includes(spot.kind) || (!spot.tilled && spot.amount < 1) ? {} : { works: spot.kind === 'field' ? beside(c.pos, fieldRect(spot.pos)) : { ...spot.pos, node: spot.id } };
  if (a?.type === 'hunt') return own(s.creatures, a.targetId) ? { works: { creature: a.targetId } } : {};
  if (a?.type === 'work_for' && a.employerId === 'treasury') { const b = worstPublicBuilding(s); return b ? { works: { building: b.id } } : {}; }
  if (a?.type !== 'build') return {};
  if ('flowersId' in a) return own(s.buildings, a.flowersId)?.flowers && !c.posy ? { works: { building: a.flowersId, flowers: true } } : {};
  if ('enlargeId' in a) return { works: { building: a.enlargeId } };
  if ('repairId' in a) return own(s.buildings, a.repairId) ? { works: { building: a.repairId } } : {};
  if ('siteId' in a) return !a.inviteId && own(s.buildings, a.siteId)?.site ? { works: { building: a.siteId } } : {};
  if ('gardenId' in a) { const b = own(s.buildings, a.gardenId), g = b && gardenOf(s, b); return { works: beside(c.pos, g ? gardenRect(g) : { x: c.pos.x, y: c.pos.y, w: 2, h: 1 }) }; }
  if ('pave' in a) { const p = nextTile(s); return p ? { works: { ...p } } : {}; }
  return {};
}
/** Without the tool that others have for this it takes longer, and there is none to be seen in their hands. */
const bareHanded = (s: WorldState, c: Character, n: ResourceNode): boolean => countItem(s, holderOf(c), own(s.rules.nodes, n.kind)?.tool ?? HANDY) === 0;
/** Where a guest was put to bed: the house by whose door they are. Another inn may have opened since, on the other side of town. */
const lodgedAt = (s: WorldState, c: Character): Building | undefined => { const near = Object.values(s.buildings).filter(b => (b.kind === 'inn' || b.kind === 'healer') && !b.site && distance(c.pos, footprint(s.rules, b)) <= 1); return near.find(b => b.kind === 'inn') ?? near[0]; };
/** Where somebody buys or fetches something, from the last steps of the way there. Whoever is steered by a person goes where that person likes. */
function buysAt(s: WorldState, c: Character): string | undefined {
  const a = c.current?.action, o = a?.type === 'take_offer' ? own(s.offers, a.offerId) : undefined;
  if (!o || c.status !== 'awake' || c.driver === 'human' || o.side === 'buy' || (o.side === 'sell' && o.by === c.id) || (c.current!.phase === 'walking' && c.current!.path.length > NEARLY)) return undefined;
  const b = shopOf(s, o, c); return b && !b.site && b.condition > 0 && (c.current!.phase === 'walking' || distance(c.pos, footprint(s.rules, b)) <= 2) && isOpen(s, o, c) ? b.id : undefined;
}
/** The shop of their own that somebody at rest beside it sees to, because a customer comes. Whoever is busy, making something or steered by a person is left to it. */
function calledTo(s: WorldState, c: Character): string | undefined {
  const a = c.current?.action;
  if (c.status !== 'awake' || c.driver === 'human' || (a && (c.current!.phase !== 'doing' || a.type !== 'wait' || a.shopId || a.flute || a.skittles))) return undefined;
  const b = shopFor(s, c); if (!b || b.kind === 'market' || b.ownerId !== c.id || !isThere(s, c, b)) return undefined;
  return Object.values(s.characters).some(o => o !== c && buysAt(s, o) === b.id) ? b.id : undefined;
}
/** How many steps from a shop somebody is almost there. */
const NEARLY = 12;
export function characterView(s: WorldState, c: Character): CharacterView {
  const home = inSickbed(s, c) ? sickbed(s) : c.status === 'asleep' ? (c.lodged ? lodgedAt(s, c) : own(s.buildings, c.homeId)) : undefined, a = c.status === 'awake' && c.current?.phase === 'doing' ? c.current.action : undefined;
  const site = a?.type === 'work_for' ? jobSite(s, c, a.employerId) : null, job = site && 'building' in site ? site : undefined,
    // Whoever is paid to sell stands in front of the shop, as its owner does, and does not sit inside.
    called = calledTo(s, c), sells = !!job && job.recipe === null && c.driver !== 'human' && sellsAt(s, c, job.building), shop = sells ? undefined : job;
  const recipe = a?.type === 'craft' ? own(s.rules.recipes, a.recipe) : shop ? own(s.rules.recipes, shop.recipe) : undefined,
    spot = site && 'node' in site ? site.node : a?.type === 'gather' ? own(s.nodes, a.targetId) : undefined,
    // A house has its hearth inside, a hut its fire in front.
    hearth = a?.type === 'craft' ? atHearth(s, c, a) : undefined, place = called ? undefined : home ?? shelterOf(s, c) ?? (hearth?.kind === 'house' && hearth.condition > 0 ? hearth : undefined) ?? shop?.building ?? (recipe?.building && a?.type === 'craft' ? own(s.buildings, a.targetId) : a?.type === 'eat' ? Object.values(s.buildings).find(b => b.kind === 'inn' && !b.site && b.condition > 0 && distance(c.pos, footprint(s.rules, b)) <= 1) : undefined);
  // Use the time for this worker. A hand recipe on wild land can take
  // several times its listed duration, even before a law changes the pace.
  const span = a?.type === 'craft' && recipe ? makingTicks(s, c, a.recipe) * (c.illUntil !== undefined || c.hurtUntil !== undefined ? 1.5 : 1) : WORK_TICKS;
  // Whoever plants or waters flowers is turned along the front of the house, to where they stand.
  const heap = a?.type === 'build' && 'snowmanId' in a ? snowmanAt(s, a.snowmanId) : null;
  const keeps = sells ? job!.building.id : called ?? (a?.type === 'wait' ? a.shopId : undefined), buys = buysAt(s, c), serves = !!keeps && c.driver !== 'human', idle = pastime(s, c), front = a?.type === 'build' && 'flowersId' in a ? own(s.buildings, a.flowersId) : undefined;
  return { id: c.id, name: c.name, look: c.look, pos: c.pos, ...(c.visit ? { visiting: true as const } : {}), ...(isTune(a) && c.flute ? { plays: true as const } : {}), ...(c.posy ? { posy: true as const } : {}), ...(idle?.skips && (c.current || atEase(c)) ? { skips: true as const } : {}), ...(keeps ? { serves: keeps } : {}), ...(buys ? { buys } : {}), ...(idle?.gazes ? { gazes: true as const } : {}), ...(isGame(a) && c.skittles && c.current?.phase === 'doing' ? { bowls: true as const, ...(c.current.held ? { laneHeld: true as const } : {}) } : {}), ...(talksWith(s, c) ? { talks: talksWith(s, c)!.id } : {}),
    // Right on top of it they turn to whoever is watching, or their back would hide the work.
    facing: heap && c.current?.phase === 'doing' ? (heap.x < c.pos.x ? 'left' : heap.x > c.pos.x ? 'right' : heap.y < c.pos.y ? 'up' : 'down') : (spot && distance(c.pos, tile(spot.pos)) === 0) || (a?.type === 'build' && 'gardenId' in a) || isTune(a) || serves ? 'down' : a?.type === 'build' && 'flowersId' in a && c.current?.phase === 'doing' && front ? (c.pos.x < front.pos.x + footprint(s.rules, front).w / 2 ? 'right' : 'left') : isGame(a) ? 'right' : idle?.facing ?? c.facing, status: c.status, driver: c.driver, job: c.job, thought: c.thought, doing: seen(s, c, idle),
    ...(place && (c.status !== 'asleep' || place.condition > 0) && distance(c.pos, footprint(s.rules, place)) <= 1 ? { indoors: place.id } : {}), ...(hearth?.kind === 'hut' ? { atFire: hearth.id } : {}), ...(spot && ['tree', 'rock', 'ore_vein'].includes(spot.kind) ? felling(c, spot) : {}), ...worksAt(s, c, a, spot), ...(a?.type === 'gather' && own(s.piles, a.targetId) ? { takes: a.targetId } : {}), ...(a?.type === 'gather' && spot && !spot.tilled && bareHanded(s, c, spot) ? { bare: true as const } : {}),
    ...(recipe ? { making: { item: recipe.out, part: Math.max(0, Math.min(2, Math.floor((1 - c.current!.ticksLeft / Math.max(1, span)) * 3))) as 0 | 1 | 2 } } : {}), ...(c.illUntil !== undefined ? { ill: true as const } : {}), ...(c.hurtUntil !== undefined ? { hurt: true as const } : {}) };
}

const FEELINGS = 6, DAYS = 3, PAST = 10, LOOK_BACK = 200;
/** Too small to be worth a line in someone's life. */
const SMALL = new Set(['item_gathered', 'item_crafted', 'item_eaten', 'action_failed', 'picked_up', 'offer_posted', 'offer_expired', 'offer_withdrawn', 'trade_proposed', 'work_proposed', 'character_day']);
const feeling = (n: number): string => (n >= 30 ? 'a friend' : n >= 8 ? 'liked' : n <= -30 ? 'an enemy' : 'disliked');

/** What they mean to do next. The same thing several times over is said once. */
function intentions(s: WorldState, c: Character): string[] {
  const all: { aim: string; stone: boolean; n: number }[] = [];
  const at = (a: Action | undefined): string => (a?.type === 'gather' ? a.targetId : ''), gone = [at(c.current?.action)];
  // Whoever has dug some up plants them next.
  const blooms = (a: Action | undefined): boolean => a?.type === 'build' && 'flowersId' in a, digs = flowerWork(s, c, own(s.buildings, c.homeId ?? undefined) ?? {}) === 'dig'; let dug = digs && blooms(c.current?.action);
  for (const a of c.plan) { const to = at(a), aim = blooms(a) && dug ? 'plant flowers by their home' : describe(s, a, c.id, to ? gone.filter(x => x === to).length : 0)[0], last = all.at(-1); if (last?.aim === aim) last.n++; else all.push({ aim, stone: a.type === 'build' && 'pave' in a, n: 1 }); gone.push(to); if (blooms(a)) dug = !dug && digs; }
  return all.map(({ aim, stone, n }) => (n === 1 ? aim : stone ? `lay ${n} stones for the road` : `${aim} ${n === 2 ? 'twice' : `${n} times`}`));
}

export function detailOf(s: WorldState, c: Character, book: MemoryStore): Detail {
  const { id, name, job, driver, status, needs, items, coins, skills, goals, thought, personality } = c;
  return {
    character: { id, name, job, driver, status, needs, items, coins, skills, goals, thought, ...(personality ? { personality } : {}), ...(c.illUntil !== undefined ? { ill: true as const } : {}), ...(c.hurtUntil !== undefined ? { hurt: true as const } : {}) },
    plan: intentions(s, c), waiting: Object.values(s.offers).flatMap(o => { if (o.side !== 'kept' || o.by !== id) return []; const kind = shopOf(s, o, c)?.kind ?? 'market'; return [{ item: o.item, qty: o.qty, at: (own(s.rules.buildings, kind)?.name ?? kind).toLowerCase(), ...(o.gift ? { gift: true as const } : {}) }]; }),
    feelings: Object.entries(c.relationships).flatMap(([who, n]) => { const other = own(s.characters, who); return other && Math.abs(n) >= 8 ? [{ n, name: other.name }] : []; })
      .sort((a, b) => Math.abs(b.n) - Math.abs(a.n)).slice(0, FEELINGS).map(x => ({ name: x.name, how: feeling(x.n) })),
    // Days that no AI wrote about are notes for its next thought ("You sold..."), not a diary. The events say the same.
    diary: book.days(id, DAYS).map(m => m.text).filter(t => !/^Day \d+\. (You\b|Nothing much)/.test(t)),
    past: book.eventsAbout(id, 0, LOOK_BACK).filter(e => !SMALL.has(e.type)).slice(-PAST),
  };
}

/** What the card and the camera say somebody is doing: where they rest, what they look at while they do. */
export const seen = (s: WorldState, c: Character, idle = pastime(s, c)): string => ((c.current || atEase(c)) && idle?.doing) || doing(s, c);
/** Follows "is". */
export function doing(s: WorldState, c: Character): string {
  if (c.status === 'collapsed') return 'collapsed';
  if (c.status === 'asleep') return inSickbed(s, c) ? 'sleeping in the healer\'s bed' : 'sleeping';
  const inside = c.current ? c.current.action.type === 'wait' && !c.current.action.flute && !c.current.action.skittles : atEase(c);
  if (inside && shelterOf(s, c)) return s.weather.kind === 'clear' || s.weather.kind === 'drought' ? 'spending the evening at the inn' : `waiting for the ${s.weather.kind} to stop`;
  if (!c.current) return c.driver === 'human' ? 'looking around' : c.driver === 'routine' ? 'pausing' : 'thinking';
  const what = describe(s, c.current.action, c.id), a = c.current.action;
  // They stand still for it, unless someone else is steering them.
  const speaker = c.current.phase === 'walking' && c.driver !== 'human' ? Object.values(s.characters).find(o => o.current?.phase === 'doing' && o.current.action.type === 'talk' && o.current.action.targetId === c.id && near(o, c)) : undefined;
  if (speaker && a.type !== 'talk' && a.type !== 'give' && a.type !== 'trade') return `listening to ${speaker.name}`;
  if (a.type === 'work_for' && a.employerId !== 'treasury' && c.current.phase === 'doing') {
    const boss = own(s.characters, a.employerId)?.name ?? 'someone', site = jobSite(s, c, a.employerId);
    if (!site) return `asking ${boss} for work`;
    return `${'node' in site ? describe(s, { type: 'gather', targetId: site.node.id })[1] : site.recipe === null ? 'selling' : describe(s, { type: 'craft', recipe: site.recipe, targetId: site.building.id })[1]} for ${boss}`;
  }
  if (a.type === 'talk' && c.current.phase === 'doing' && !speaksTo(s, c)) return `looking for ${own(s.characters, a.targetId)?.name ?? 'someone'}`;
  // Nobody and nothing is there: they stroll.
  if (a.type === 'move' && c.driver !== 'human' && c.plan[0]?.type === 'wait' && !whereto(s, c, a.to)) return 'out for a walk';
  return c.current.phase === 'walking' && c.current.action.type !== 'move' ? `on the way to ${what[0]}` : what[1];
}

/** What people speak of one by one. */
const COUNTED = new Set(['meal', 'tool', 'plank', 'pie']);
const kindName = (kind: string): string => (kind === 'healer' ? "healer's house" : kind.replaceAll('_', ' ')), withA = (x: string): string => `${/^[aeiou]/.test(x) ? 'an' : 'a'} ${x}`;
const itemName = (s: WorldState, id: string | undefined): string => (own(s.rules.items, id)?.name ?? 'something').toLowerCase();
/** What they do at a site, and for whom. */
function raises(s: WorldState, id: string, by?: string): [aim: string, now: string] {
  const b = own(s.buildings, id); if (!b) return ['look for the building site', 'looking for the building site'];
  const everyone = forAll(b) || b.ownerId === null, whose = everyone ? 'the' : b.ownerId === by ? 'their own' : `${own(s.characters, b.ownerId)?.name ?? 'someone'}'s`, x = `${whose} ${kindName(b.kind)}`, c = own(s.characters, by), all = everyone ? `${x} for everyone` : x;
  // Anybody may bring what is needed. To do the next step takes a builder, enough of everything, and the wage.
  // Somebody else may have finished it in the meantime.
  if (!b.site) { const done = `${whose} finished ${kindName(b.kind)}`; return [`look at ${done}`, `looking at ${done}`]; }
  const { brings, steps } = c ? workThere(s, b, c) : { brings: [], steps: false }; if (steps) return [`build ${all}`, `building ${all}`];
  const goods = brings.map(([i]) => (COUNTED.has(i) ? `${itemName(s, i)}s` : itemName(s, i))), last = goods.pop(), what = goods.length ? `${goods.join(', ')} and ${last}` : last;
  return what ? [`bring ${what} for ${x}`, `bringing ${what} for ${x}`] : [`see to ${all}`, `seeing to ${all}`];
}
function repairs(s: WorldState, id: string, by?: string): [aim: string, now: string] {
  const b = own(s.buildings, id), x = !b ? 'a building' : own(s.characters, by)?.homeId === b.id ? 'their home' : called(s, b); return [`repair ${x}`, `repairing ${x}`];
}
/** The next piece of work in a garden. */
const blossoms = (s: WorldState, c: Character | undefined, b: Building | undefined): [aim: string, now: string] => ({ dig: ['dig up wild flowers', 'digging up wild flowers'], plant: ['plant flowers by their home', 'planting flowers by their home'], water: ['water the flowers by their home', 'watering the flowers by their home'] } as const)[c ? flowerWork(s, c, b ?? {}) : 'dig'].slice() as [string, string];
const gardening = (s: WorldState, b: Building | undefined): [aim: string, now: string] => { const w = b ? gardenWork(s, b) : 'tend'; return w === 'dig' ? ['dig a garden', 'digging a garden'] : w === 'sow' ? ['sow their garden', 'sowing their garden'] : ['tend their garden', 'tending their garden']; };
/** The same action as an aim ("buy bread") and as something under way ("buying bread"). */
function describe(s: WorldState, a: Action, by?: string, /** How often they go to the same place before that. */ before = 0): [aim: string, now: string] {
  const item = (id: string | undefined): string => itemName(s, id);
  const some = (id: string | undefined, qty: number): string => (id && COUNTED.has(id) ? (qty === 1 ? `a ${item(id)}` : `${item(id)}s`) : item(id));
  const who = (id: string): string => own(s.characters, id)?.name ?? 'someone';
  switch (a.type) {
    case 'move': { const c = own(s.characters, by), to = c ? whereto(s, c, a.to) : ''; return [to ? `walk${to}` : 'go somewhere', `walking${to}`]; }
    case 'gather': {
      const n = own(s.nodes, a.targetId), x = n ? item(yields(s, a)) : 'things left on the ground';
      const stage = n?.tilled ? (n.tilled === 'grass' ? 0 : 1) + before : 2;
      return stage === 0 ? ['dig over their plot', 'digging over their plot'] : stage === 1 ? [`sow ${x}`, `sowing ${x}`] : [`gather ${x}`, n && !n.tilled && n.amount < 1 ? `finding no ${x} left` : `gathering ${x}`];
    }
    case 'craft': { const r = own(s.rules.recipes, a.recipe), x = some(r?.out, r?.qty ?? 1); const c = own(s.characters, by), home = c && (c.current?.action === a && c.current.phase === 'doing' ? atHearth(s, c, a) : cooksAt(s, c, a)); if (home) { const over = `${x} over ${isLit(home) ? 'the fire' : 'a fire of twigs'} at home`; return [`bake ${over}`, `baking ${over}`]; } return [`make ${x}`, `making ${x}`]; }
    case 'build': return 'pave' in a ? ['lay a road', 'laying a road'] : 'roadTo' in a ? ['mark out a road', 'marking out a road'] : 'repairId' in a ? repairs(s, a.repairId, by) : 'furnishId' in a ? ['furnish their home', 'furnishing their home'] : 'enlargeId' in a ? ['build on to their house', 'building on to their house'] : 'gardenId' in a ? gardening(s, own(s.buildings, a.gardenId)) : 'snowmanId' in a ? ['make a snowman', 'making a snowman'] : 'flowersId' in a ? blossoms(s, own(s.characters, by), own(s.buildings, a.flowersId)) : 'area' in a ? [`mark out ground for ${AREA_NAMES[a.area]}`, `marking out ground for ${AREA_NAMES[a.area]}`] : 'inviteId' in a && a.inviteId ? [`ask ${who(a.inviteId)} to build`, `asking ${who(a.inviteId)} to build`] : 'siteId' in a ? raises(s, a.siteId, by) : 'kind' in a ? [`mark out ${withA(kindName(a.kind))}`, `marking out ${withA(kindName(a.kind))}`] : ['build', 'building'];
    case 'eat': { const x = some(a.item, 1), cure = !own(s.rules.items, a.item)?.feeds; return cure ? [`take ${x}`, `taking ${x}`] : [`eat ${x}`, `eating ${x}`]; }
    case 'sleep': return ['sleep', 'sleeping'];
    case 'give': return [`give ${who(a.targetId)} ${some(a.item, a.qty)}`, `giving ${who(a.targetId)} ${some(a.item, a.qty)}`];
    case 'trade': if ('buildingId' in a) { const b = own(s.buildings, a.buildingId), x = b ? `${who(b.ownerId ?? '')} for the ${(own(s.rules.buildings, b.kind)?.name ?? b.kind).toLowerCase()}` : 'about a building'; return [`ask ${x}`, `asking ${x}`]; } return ['trade', 'trading'];
    case 'post_offer': return a.side === 'sell' ? [`sell ${some(a.item, a.qty)}`, `selling ${some(a.item, a.qty)}`] : [`ask for ${some(a.item, a.qty)}`, `asking for ${some(a.item, a.qty)}`];
    case 'take_offer': {
      const o = own(s.offers, a.offerId), x = some(o?.item, a.qty);
      if (!o) return ['see what is at the market', 'looking over the market'];
      if (o.side === 'kept') { const why = o.gift ? 'the town paid for' : 'they ordered'; return [`fetch ${x} ${why}`, `fetching ${x} ${why}`]; }
      if (o.by === by) return [`take back ${x}`, `taking back ${x}`];
      return o.side === 'buy' ? [`sell ${x}`, `selling ${x}`] : [`buy ${x}`, `buying ${x}`];
    }
    case 'talk': return [`talk to ${who(a.targetId)}`, `talking to ${who(a.targetId)}`];
    case 'work_for': return a.employerId === 'treasury' ? ['work for the town', 'working for the town'] : [`work for ${who(a.employerId)}`, `working for ${who(a.employerId)}`];
    case 'befriend': return ['befriend a creature', 'befriending a creature'];
    case 'hunt': { const x = `hunt a ${(own(s.rules.species, own(s.creatures, a.targetId)?.species)?.name ?? 'beast').toLowerCase()}`; return [x, x.replace('hunt', 'hunting')]; }
    case 'petition': { const whom = 'choiceId' in a ? `${who(a.choiceId)} as ${own(s.rules.offices, a.officeId)?.name ?? 'leader'}` : ''; return whom ? [`speak for ${whom}`, `speaking for ${whom}`] : 'area' in a ? [`speak ${a.stance} the ground for ${AREA_NAMES[a.area]}`, `speaking ${a.stance} the ground for ${AREA_NAMES[a.area]}`] : 'road' in a ? [`speak ${a.stance} the road`, `speaking ${a.stance} the road`] : ['petition', 'petitioning']; }
    case 'wait': if (a.flute) return own(s.characters, by)?.flute ? ['play the flute', 'playing the flute'] : ['carve a flute', 'carving a flute']; else if (a.skittles) { const host = own(s.characters, by), mate = host && mates(s, host)[0]; return !host?.skittles ? ['carve skittles', 'carving skittles'] : host.current?.held ? ['play skittles', 'waiting for a clear lane'] : mate ? [`play skittles with ${mate.name}`, `playing skittles with ${mate.name}`] : ['play skittles', 'playing skittles']; } else { const b = own(s.buildings, a.shopId ?? null); return !b ? ['rest', 'resting'] : b.kind === 'market' ? ['keep the market stall', 'keeping the market stall'] : ['mind the shop', 'minding the shop']; }
  }
}

/** The buildings, with what is for sale in them. */
/** The home over whose fire somebody is making something. */
const cooking = (s: WorldState, c: Character): string | undefined => { const a = c.current?.phase === 'doing' ? c.current.action : undefined; return a?.type === 'craft' ? atHearth(s, c, a)?.id : undefined; };
export const placesOf = (s: WorldState): Place[] => {
  const fronts = shopFronts(s), shops = shopGoods(s), stalls = marketStock(s), lit = new Set(Object.values(s.characters).map(c => cooking(s, c)));
  return Object.values(s.buildings).map(b => { const sale = own(fronts, b.id), goods = own(shops, b.id), fire = b.fire ?? (lit.has(b.id) ? 0 : undefined); const lost = !!b.garden && !gardenOf(s, b); if (lost) { const { garden: _, ...rest } = b; b = rest; } const stock = own(stalls, b.id) ?? workStock(s, b); const grade = s.homesGrow && b.kind === 'house' ? b.grade ?? 0 : undefined; return sale || goods || stock || grade !== undefined || fire !== b.fire ? { ...b, ...(grade !== undefined ? { grade } : {}), ...(sale ? { sale } : {}), ...(goods ? { goods } : {}), ...(stock ? { stock } : {}), ...(fire !== undefined ? { fire } : {}) } : b; });
};
