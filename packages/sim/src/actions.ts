import { TUNE, finishTune, fluteRefusal } from './music';
import { GAME, finishGame, skittlesRefusal } from './skittles';
import { type Building, TICKS_PER_DAY, isNight, own, type Action, type ActionError, type ActionName, type Character, type Id, type Offer, type Pos, type Proposal, type WorldEvent, type WorldState } from '@metaville/shared';
import { GARDEN_TICKS, clearBeds, gardenAt, gardenRefusal, workGarden } from './garden';
import { leaveBare } from './bare';
import { hunt } from './beasts';
import { INVITE_TICKS, MARK_TICKS, inFact, makingTicks, unrestricted, allowed, isSmall, mayChat, number, price, isGift } from './costs';
import { befriend, helpFactor } from './creatures';
import { inSickbed, poorly, sickbedFor } from './sickbed';
import { answer, oneRoof, shelterOf, spokenLately, stillSo } from './shelter';
import { byHand, cooksAt, needsFire } from './hearth';
import { liesIn } from './ways';
import { buildOn, homeToRaise, nextStage, restful, stageLacks, stageTakes } from './homes';
import { PIECES, lacking, namePieces, materials, nextPiece, plainHome, setPiece, sleepShare, usefulIn } from './furnish';
import { CURES, HANDIER, HANDY, teach, learnFarm, trained, UNTRAINED, learn, mendsWith } from './trades';
import { clampNeed, emit, limitNote, note, onlyTaught, relate, runEffects } from './effects';
import { RULE_WORK, WorkLimit, num, type RuleContext } from './expr';
import { countItem, createItem, destroyItem, moveCoins, moveItem, newId, wearTool } from './inventory';
import { officeWith, townSite } from './offices';
import { keeperOf } from './shops';
import { SITE_STEPS, forAll, isBuilder, isShared, pullDown, siteRefusal, workOn } from './sites';
import { causeFor, feel, has, isNewLand } from './needs';
import { AVOID_TICKS, avoidKey, buildingReach, frontReach, holderOf, inFront, isWhole, personReach, usable, type ActionKind, type Reach } from './kinds';
import { petition } from './laws';
import { allOf, coinsAfter, gainFrom, moreToPay, saleTax } from './foresee';
import { moveOn } from './residents';
import { STAKES, markRefusal, meantFor, setAside } from './plan';
import { STEP_TICKS, leastTicks } from './principles';
import { agreement, closeProposal, postOffer, takeOffer, trade, workFor } from './market';
import { moveOver } from './elbow';
import { haveSeen } from './sights';
import { SNOW_TICKS, snowmanRefusal, snowmanSide, workSnowman } from './snowman';
import { FLOWER_TICKS, flowerRefusal, flowerWork, workFlowers } from './flowers';
import { besideField, cutsOff, distance, footprint, inField, isRoad, mayDetour, isWalkable, pathTo, paved, stepTicks, tile, wayOff, type Rect } from './path';
import { PAVE_TICKS, beginRoad, counts, nextTile, pave, paveRefusal, remember, roadComing, roadRefusal, tread } from './roads';

// Every action goes: check it, walk into reach, do it for a while, check again, finish.
// Nothing changes hands until the finish, so an interrupted action costs nothing.

const UNREACHABLE_REST = 25;
/** In towns that begin with nothing, gathering takes this many times as long as the rules say. A fish took four minutes, and a day's work an hour. */
const GATHERING = 3;
const MAX_REPATHS = 10;
/** Whether the builder who was asked is doing a step there, or on the way to it: they are paid for that one before anybody takes their place. */
const atWork = (s: WorldState, b: Building): boolean => { const a = own(s.characters, b.site?.builder ?? null)?.current?.action; return a?.type === 'build' && 'siteId' in a && a.siteId === b.id && !a.inviteId; };
export const WALKING = 'walking';
/** How much one plank or stone mends. */
export const REPAIR = 25;

/** The ground a field covers, turned over. */
function dig(s: WorldState, p: Pos): void {
  for (let y = p.y; y < p.y + 2; y++) for (let x = p.x - 2; x <= p.x + 2; x++) { const i = y * s.width + x; if (x >= 0 && x < s.width && ['grass', 'tall_grass', 'path'].includes(s.terrain[i] ?? '') && !s.roads?.laid.includes(i)) s.terrain[i] = 'soil'; }
}
function buildingAt(s: WorldState, p: Pos): Rect | undefined {
  for (const id in s.buildings) { const r = footprint(s.rules, s.buildings[id]!); if (distance(p, r) === 0) return r; }
  return undefined;
}
function siteFree(s: WorldState, r: Rect, builder: Id, later = false): boolean {
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++)
    if (!isWalkable(s, { x, y }) || isRoad(s, y * s.width + x)) return false;
  const taken = [...(later ? [] : Object.values(s.characters).filter(c => c.id !== builder)), ...Object.values(s.nodes), ...Object.values(s.piles)];
  return !taken.some(t => distance(t.pos, r) === 0);
}

/** How much longer it takes to pick up fallen branches and loose stones than to cut them. */
const BARE_HANDS = 4;
const KINDS: { [T in ActionName]: ActionKind<T> } = {
  move: {
    // Nobody can stand in a wall: a walk to a building ends in front of it.
    reach: (s, _ch, a) => { const b = buildingAt(s, a.to); return b ? inFront(s, b) : { rect: tile(a.to), range: 0 }; },
    check: (s, _ch, a) => (isWalkable(s, a.to) || buildingAt(s, a.to) ? null : 'unreachable'),
    finish: () => {},
  },
  gather: {
    reach: (s, _ch, a) => {
      const t = own(s.nodes, a.targetId) ?? own(s.piles, a.targetId);
      return t ? { rect: tile(t.pos), range: 1 } : null;
    },
    check: (s, ch, a) => {
      if (own(s.piles, a.targetId)) return a.stone ? 'invalid' : null;
      const n = own(s.nodes, a.targetId), rule = n && own(s.rules.nodes, n.kind); if (a.stone && n && (!s.quarries || n.kind !== VEIN || !own(s.rules.items, 'stone'))) return 'invalid';
      if (!n || !rule) return 'bad_target';
      if (n.tilled) return n.tilled === 'dug' && countItem(s, holderOf(ch), rule.item) === 0 ? 'no_item' : null;
      if (rule.tool && !isNewLand(s) && countItem(s, holderOf(ch), rule.tool) === 0) return 'no_tool';
      return n.amount < 1 ? 'empty' : null;
    },
    baseTicks: (s, ch, a) => {
      const rule = own(s.rules.nodes, own(s.nodes, a.targetId)?.kind);
      return rule ? rule.ticks * (isNewLand(s) ? GATHERING : 1) * helpFactor(s, ch.id, rule.skill) * (countItem(s, holderOf(ch), rule.tool ?? HANDY) > 0 ? (rule.tool ? 1 : HANDIER) : rule.tool ? BARE_HANDS : 1) : 20;
    },
    finish: (c, ch, a) => {
      const s = c.state, me = holderOf(ch), pile = own(s.piles, a.targetId);
      if (pile) {
        for (const item of new Set(pile.items.map(k => k.item)))
          moveItem(s, { kind: 'pile', id: pile.id }, me, item, countItem(s, { kind: 'pile', id: pile.id }, item));
        delete s.piles[pile.id];
        note(c, 'picked_up');
        return 'reported';
      }
      const n = s.nodes[a.targetId]!, rule = s.rules.nodes[n.kind]!, item = yields(s, a)!, practise = (): void => { if (n.kind === 'field' && rule.skill === 'farming') learnFarm(s, ch); else if (!onlyTaught(s, rule.skill)) learn(ch, rule.skill); };
      if (n.tilled === 'grass') { n.tilled = 'dug'; dig(s, n.pos); practise(); note(c, 'plot_dug'); return 'reported'; }
      if (n.tilled === 'dug') { destroyItem(s, me, rule.item, 1); delete n.tilled; practise(); note(c, 'plot_sown', { item: rule.item }); return 'reported'; }
      const qty = Math.min(n.amount, (own(ch.skills, rule.skill) ?? 0) >= 10 ? 2 : 1);
      n.amount -= qty; leaveBare(s, n);
      createItem(s, me, item, qty);
      const tool = rule.tool ?? HANDY;
      if (countItem(s, me, tool) > 0) wearTool(s, me, tool, own(s.rules.items, tool)?.wearLimit ?? null);
      practise();
      c.args = { item, qty };
    },
  },
  craft: {
    // Food by hand over the fire at home, and other things anywhere, but not in the middle of somebody's crop.
    reach: (s, ch, a) => { const fire = cooksAt(s, ch, a); if (fire) return frontReach(s, fire.id); const here = a.targetId === null || needsFire(s, a.recipe), p = here && inField(s, ch.pos) ? besideField(s, ch.pos) : null; return p ? { rect: tile(p), range: 0 } : here ? null : buildingReach(s, a.targetId); },
    check: (s, ch, a) => {
      const r = own(s.rules.recipes, a.recipe);
      if (!r) return 'invalid';
      if (r.building) {
        const b = own(s.buildings, a.targetId);
        if (!b || b.kind !== r.building) return 'bad_target';
        if (!usable(s, b)) return 'not_allowed';
      }
      return Object.entries(r.in).every(([i, n]) => countItem(s, holderOf(ch), i) >= n) ? null : 'no_item';
    },
    baseTicks: (s, ch, a) => makingTicks(s, ch, a.recipe),
    finish: (c, ch, a) => {
      const r = c.state.rules.recipes[a.recipe]!;
      for (const [i, n] of Object.entries(r.in)) destroyItem(c.state, holderOf(ch), i, n);
      if (a.recipe.endsWith('_by_hand')) feel(ch, a.recipe);
      createItem(c.state, holderOf(ch), r.out, r.qty);
      for (const t of teach(c.state, { ...ch, current: { action: a, path: [], phase: 'doing', ticksLeft: 0, repaths: 0 } })) note({ ...c, actorId: t.id, targetId: ch.id }, 'learned_trade', { skill: t.skill });
      if (!onlyTaught(c.state, r.skill)) learn(ch, r.skill);
      const room = r.building && isNewLand(c.state) ? own(c.state.buildings, a.targetId) : undefined; if (room) room.used = c.state.tick;
      c.args = { item: r.out, qty: r.qty, recipe: a.recipe };
    },
  },
  build: {
    reach: (s, ch, a) => ('snowmanId' in a ? (r => (r ? { rect: r, range: 0 } : null))(snowmanSide(s, a.snowmanId)) : 'siteId' in a ? (a.inviteId ? personReach(s, a.inviteId, 2) : frontReach(s, a.siteId)) : 'repairId' in a ? frontReach(s, a.repairId) : 'enlargeId' in a ? frontReach(s, a.enlargeId) : 'furnishId' in a ? buildingReach(s, a.furnishId) : 'flowersId' in a ? (s.buildings[a.flowersId] && flowerWork(s, ch, s.buildings[a.flowersId]!) !== 'dig' ? frontReach(s, a.flowersId) : null) : 'gardenId' in a ? (r => (r ? { rect: r, range: 0 } : null))(gardenAt(s, a.gardenId)) : 'roadTo' in a ? frontReach(s, a.roadTo) : 'pave' in a ? (p => (p ? { rect: tile(p), range: 1 } : null))(nextTile(s)) : 'area' in a ? { rect: { ...a.at, w: a.w, h: a.h }, range: 1 } : { rect: footprint(s.rules, { kind: a.kind, pos: a.at }), range: 1 }),
    check: (s, ch, a, later) => {
      if ('siteId' in a) { const b = own(s.buildings, a.siteId); if (!b?.site) return 'bad_target';
        if (!a.inviteId) return siteRefusal(s, b, ch);
        const guest = own(s.characters, a.inviteId);
        return !guest || guest === ch || !isBuilder(guest) ? 'bad_target' : guest.status === 'asleep' ? 'asleep' : b.ownerId !== ch.id && !forAll(b) ? 'not_allowed' : guest.id !== b.site.builder && atWork(s, b) ? 'busy' : null; }
      if ('repairId' in a) {
        const b = own(s.buildings, a.repairId);
        if (!b || b.site) return 'bad_target';
        if (b.condition >= 100) return 'invalid';
        return mendsWith(s, b).some(i => countItem(s, holderOf(ch), i) > 0) ? null : 'no_item';
      }
      if ('enlargeId' in a) {
        const home = a.enlargeId === ch.homeId ? homeToRaise(s, ch) : undefined; if (a.enlargeId !== ch.homeId || own(s.buildings, a.enlargeId)?.ownerId !== ch.id) return 'bad_target';
        return !home ? 'invalid' : stageLacks(home.stage, i => countItem(s, holderOf(ch), i)).length === 0 ? null : 'no_item';
      }
      if ('furnishId' in a) {
        if (a.furnishId !== ch.homeId || own(s.buildings, a.furnishId)?.ownerId !== ch.id) return 'bad_target';
        const b = plainHome(s, ch); if (!b) return 'invalid';
        // They come in order. If something broke since this one was chosen, it is no longer its turn, and nothing is spent.
        if (a.piece !== undefined && a.piece !== nextPiece(b)) return 'bad_target';
        return lacking(s, b, i => countItem(s, holderOf(ch), i)).length === 0 ? null : 'no_item';
      }
      if ('gardenId' in a) return gardenRefusal(s, ch, a.gardenId);
      if ('flowersId' in a) return flowerRefusal(s, ch, a.flowersId);
      if ('snowmanId' in a) return snowmanRefusal(s, ch, a.snowmanId);
      if ('roadTo' in a) return roadRefusal(s, ch, a.roadTo);
      if ('pave' in a) return paveRefusal(s, ch);
      if ('area' in a) return markRefusal(s, ch, { ...a.at, w: a.w, h: a.h, use: a.area });
      const r = own(s.rules.buildings, a.kind);
      if (!r || (isNewLand(s) && !a.why)) return 'invalid';
      if (a.town) { if (a.kind === 'house' || a.kind === 'hut') return 'invalid'; if (!officeWith(s, ch.id, 'build')) return 'not_allowed'; if (townSite(s)) return 'invalid'; }
      const site = footprint(s.rules, { kind: a.kind, pos: a.at });
      // The builder may be standing on the site; they step off it before starting.
      return !siteFree(s, site, ch.id, later) ? 'bad_target' : meantFor(s, a.kind, site) || roadComing(s, site) ? 'planned' : cutsOff(s, site) ? 'blocks_way' : isNewLand(s) && causeFor(s, ch, a.kind) === null ? 'no_reason' : null;
    },
    baseTicks: (s, ch, a) => ('snowmanId' in a ? SNOW_TICKS : 'flowersId' in a ? FLOWER_TICKS[flowerWork(s, ch, own(s.buildings, a.flowersId) ?? {})] : 'repairId' in a ? 300 : 'furnishId' in a ? 600 : 'enlargeId' in a ? STEP_TICKS : 'gardenId' in a ? GARDEN_TICKS : 'pave' in a ? PAVE_TICKS : 'siteId' in a ? (a.inviteId ? INVITE_TICKS : STEP_TICKS) : MARK_TICKS),
    finish: (c, ch, a) => {
      const s = c.state;
      if ('siteId' in a) {
        const b = s.buildings[a.siteId]!;
        if (a.inviteId) { b.site!.builder = a.inviteId; note({ ...c, targetId: a.inviteId }, 'builder_invited', { kind: b.kind }); return 'reported'; }
        const { goods, brought, stepped, learned } = workOn(s, b, ch);
        for (const id of learned) note({ ...c, actorId: id, targetId: ch.id }, 'learned_building', {});
        if (b.site!.step < SITE_STEPS) { note(c, 'site_worked', { kind: b.kind, step: b.site!.step, brought, stepped: stepped ? 1 : 0, goods: goods.join(' ') }); return 'reported'; }
        delete b.site; if (isNewLand(s)) b.used = s.tick;
        moveOn(Object.values(s.characters), b.kind, b.ownerId);
        const owner = own(s.characters, b.ownerId);
        const before = own(s.buildings, owner?.homeId ?? null);
        if (b.kind === 'house' && owner && (before?.ownerId !== owner.id || before.kind === 'hut')) { owner.homeId = b.id; if (before?.ownerId === owner.id) pullDown(s, before); }
        // Whoever had no home of their own has one now, however plain. A bed at the inn is not theirs.
        if (b.kind === 'hut' && owner && before?.ownerId !== owner.id) owner.homeId = b.id;
        // What everyone uses belongs to nobody, unless a town of the old kind has it otherwise.
        if (isNewLand(s) && isShared(b.kind)) b.ownerId = null;
        delete b.forTown;
        c.targetId = b.id; c.args = { kind: b.kind, goods: goods.join(' ') };
        return;
      }
      if ('repairId' in a) {
        const b = s.buildings[a.repairId]!, have = (i: string): number => countItem(s, holderOf(ch), i);
        const with_ = mendsWith(s, b).sort((x, y) => have(y) - have(x))[0]!; destroyItem(s, holderOf(ch), with_, 1);
        b.condition = Math.min(100, b.condition + REPAIR);
        note(c, 'repaired', { kind: b.kind, goods: with_ });
        return 'reported';
      }
      if ('enlargeId' in a) {
        const b = s.buildings[a.enlargeId]!, stage = nextStage(s, b)!; for (const [item, n] of stageTakes(stage)) destroyItem(s, holderOf(ch), item, n);
        note(c, 'built_on', buildOn(s, b, stage));
        return 'reported';
      }
      if ('furnishId' in a) {
        const b = s.buildings[a.furnishId]!, had = nextPiece(b); for (const [item, n] of materials(s, had)) destroyItem(s, holderOf(ch), item, n);
        // Where nothing wears out they come in order, and nobody asks how old they are.
        if (isNewLand(s)) setPiece(b, had, s.tick); else b.comfort = had + 1;
        note(c, 'furnished', { comfort: b.comfort!, thing: PIECES[had]! });
        return 'reported';
      }
      if ('snowmanId' in a) { const done = workSnowman(s, s.buildings[a.snowmanId]!); if (done) note(c, 'snowman', done); return 'reported'; }
      if ('flowersId' in a) { note(c, 'flowers', workFlowers(s, ch, s.buildings[a.flowersId]!)); return 'reported'; }
      if ('gardenId' in a) { note(c, 'garden_worked', { step: workGarden(s, ch, s.buildings[a.gardenId]!) }); return 'reported'; }
      if ('roadTo' in a) { const r = beginRoad(s, ch, a.roadTo); clearBeds(s); note(c, 'road_begun', { to: s.buildings[a.roadTo]!.kind, tiles: r.tiles.length, why: r.why }); return 'reported'; }
      if ('pave' in a) { const g = s.roads!.going, done = pave(s, ch); clearBeds(s); if (done && g) note(c, 'road_finished', { to: own(s.buildings, g.to)?.kind ?? 'house', tiles: g.of }); return 'reported'; }
      if ('area' in a) {
        destroyItem(s, holderOf(ch), 'wood', STAKES);
        const why = setAside(s, ch, { ...a.at, w: a.w, h: a.h, use: a.area });
        note(c, 'area_marked', { use: a.area, why, office: s.rules.offices![officeWith(s, ch.id, 'plan')!]!.name });
        return 'reported';
      }
      // What really happened is written down, rather than what they say about it.
      const id = newId(s, 'b'), why = (isNewLand(s) && causeFor(s, ch, a.kind)) || a.why;
      s.buildings[id] = { id, kind: a.kind, pos: { ...a.at }, ownerId: a.town ? null : ch.id, condition: 100, site: { step: 0, has: {} }, ...(why ? { why } : {}), ...(a.town ? { forTown: true as const } : {}) }; clearBeds(s);
      note({ ...c, targetId: id }, 'site_marked', { kind: a.kind, ...(a.town ? { office: s.rules.offices![officeWith(s, ch.id, 'build')!]!.name } : {}), ...(why ? { why } : {}) });
      return 'reported';
    },
  },
  eat: {
    reach: (s, ch, a) => ifPaid(s, ch, a, table(s, ch, a)),
    check: (s, ch, a) => {
      const i = own(s.rules.items, a.item);
      if (!i || (i.feeds === 0 && i.heals === 0)) return 'invalid';
      return countItem(s, holderOf(ch), a.item) > 0 ? null : 'no_item';
    },
    finish: (c, ch, a) => {
      const i = c.state.rules.items[a.item]!;
      destroyItem(c.state, holderOf(ch), a.item, 1);
      ch.needs.fed = clampNeed(ch.needs.fed + i.feeds * (ch.ate && ch.ate !== a.item ? CHANGE : 1));
      if (i.feeds > 0 && ch.ate === a.item && isNewLand(c.state) && !has(c.state, 'inn')) feel(ch, 'same_meal');
      if (i.feeds > 0) ch.ate = a.item;
      ch.needs.health = clampNeed(ch.needs.health + i.heals);
      if (i.heals >= CURES && ch.illUntil !== undefined) { delete ch.illUntil; note(c, 'got_well', { by: a.item }); }
      if (i.heals >= CURES && ch.hurtUntil !== undefined) { delete ch.hurtUntil; note(c, 'healed', { by: a.item }); }
      if (i.feeds > 0 && i.feeds < 20 && isNewLand(c.state) && !has(c.state, 'inn')) feel(ch, 'cold_meal');
      c.args = { item: a.item, qty: 1 };
    },
  },
  sleep: { reach: (s, ch, a) => ifPaid(s, ch, a, bed(s, ch)), check: () => null, finish: () => {} },
  give: {
    reach: (s, _ch, a) => personReach(s, a.targetId, 1),
    check: (s, ch, a) => {
      if (!own(s.characters, a.targetId) || a.targetId === ch.id) return 'bad_target';
      if (!isWhole(a.qty)) return 'invalid';
      return countItem(s, holderOf(ch), a.item) >= a.qty ? null : 'no_item';
    },
    finish: (c, ch, a) => {
      moveItem(c.state, holderOf(ch), { kind: 'character', id: a.targetId }, a.item, a.qty);
      relate(c.state.characters[a.targetId]!.relationships, ch.id, 3);
      note(c, 'gave', { item: a.item, qty: a.qty });
    },
  },
  talk: {
    // Beside each other, unless they are under one roof already.
    reach: (s, ch, a) => { const other = own(s.characters, a.targetId); return personReach(s, a.targetId, isNewLand(s) && !(other && oneRoof(s, ch, other)) ? 1 : 3); },
    check: (s, ch, a) => { const other = own(s.characters, a.targetId); return !other || other === ch ? 'bad_target' : other.status === 'asleep' ? 'asleep' : null; },
    finish: (c, ch, a) => {
      const other = c.state.characters[a.targetId]!, idle = isSmall(a);
      // A passing word by habit makes nobody a friend. An evening together at the inn does, once and not with every sentence, and so do words of their own.
      const habit = idle && isNewLand(c.state), before = spokenLately(c.state, ch, other), text = habit ? stillSo(c.state, ch, other, a.text) : a.text;
      if (!habit || (!before && (shelterOf(c.state, other)?.kind === 'inn' || shelterOf(c.state, ch)?.kind === 'inn'))) { for (const [x, y] of [[other, ch], [ch, other]] as const) { const by = habit ? Math.min(AN_EVENING, ACQUAINTED - (own(x.relationships, y.id) ?? 0)) : 1; if (by > 0) relate(x.relationships, y.id, by); } }
      if (habit) { (ch.spoke ??= {})[other.id] = c.state.tick; (other.spoke ??= {})[ch.id] = c.state.tick; }
      if (idle) answer(c.state, ch, other, text);
      // Said by habit: seen and heard, but no news to anyone.
      c.args = { text, ...(idle ? { smalltalk: 1 } : {}) };
    },
  },
  wait: {
    reach: (s, _ch, a) => (a.shopId ? frontReach(s, a.shopId) : null),
    check: (s, ch, a) => {
      if (!isWhole(a.ticks)) return 'invalid'; if (a.flute) return a.shopId || a.skittles || a.ticks < TUNE ? 'invalid' : fluteRefusal(s, ch); if (a.skittles) return a.shopId || a.ticks < GAME ? 'invalid' : skittlesRefusal(s, ch); if (!a.shopId) return null;
      const b = own(s.buildings, a.shopId), by = b && keeperOf(s, b);
      return !b || !usable(s, b) || !isNewLand(s) ? 'bad_target' : b.kind !== 'market' && b.ownerId !== ch.id ? 'not_allowed' : by && by !== ch ? 'busy' : null;
    },
    // By habit they do something else for a while, so that others get a turn.
    finish: (c, ch, a) => { if (!a.shopId && !a.flute && !a.skittles) haveSeen(c.state, ch); if (a.flute) note(c, 'flute', { what: finishTune(c.state, ch) }); if (a.skittles) note(c, 'skittles', { what: finishGame(c.state, ch) }); if ((a.shopId || a.flute || a.skittles) && ch.driver === 'routine') ch.avoid[avoidKey(a)] = c.state.tick + (c.state.minds && own(c.state.buildings, a.shopId ?? null)?.ownerId === ch.id ? AVOID_TICKS / 5 : 2 * AVOID_TICKS); },
  },
  trade, post_offer: postOffer, take_offer: takeOffer, work_for: workFor, befriend, hunt, petition,
};

/** How much closer a talk at the inn brings two people. It counts once in a while and not with every sentence. */
const AN_EVENING = 2;
/** So far small talk brings them, and no further. To be friends takes something they did for each other, or words of their own. */
const ACQUAINTED = 20;

/** What finishing each action tells the rest of the world. */
const EVENTS: Partial<Record<ActionName, string>> = {
  gather: 'item_gathered', craft: 'item_crafted', eat: 'item_eaten', talk: 'talked', build: 'building_built',
};

const kindOf = (a: Action): ActionKind<any> => KINDS[a.type];

function context(s: WorldState, events: WorldEvent[], ch: Character, a: Action): RuleContext {
  const args: Record<string, string | number> = { base_ticks: kindOf(a).baseTicks?.(s, ch, a) ?? 1 };
  for (const [k, v] of Object.entries(inFact(s, a))) if (typeof v === 'string' || typeof v === 'number') args[k] = v;
  const targetId = 'targetId' in a ? a.targetId ?? undefined : 'repairId' in a ? a.repairId : 'furnishId' in a ? a.furnishId : 'enlargeId' in a ? a.enlargeId : 'gardenId' in a ? a.gardenId : 'flowersId' in a ? a.flowersId : 'snowmanId' in a ? a.snowmanId : undefined;
  return { state: s, events, actorId: ch.id, targetId, args, work: { left: RULE_WORK }, depth: 0 };
}
export const feeFor = (s: WorldState, id: string, a: Action): number => { const ch = s.characters[id]!; return price(context(s, [], ch, a), a); };
/** What a sum comes to for somebody with this much in the purse. A price may depend on that. */
export function withPurse<T>(ch: Character, coins: number, fn: () => T): T { const own = ch.coins; ch.coins = coins; try { return fn(); } finally { ch.coins = own; } }
/** The coins left over from bringing this much of what somebody ordered, after the tax, the fee and the way there. */
export function earns(s: WorldState, ch: Character, o: Offer, qty: number): number {
  const a: Action = { type: 'take_offer', offerId: o.id, qty }, total = qty * o.unitPrice;
  if (s.trueLots) {
    const after = coinsAfter(s, ch.id, a); if (after !== undefined) return after === null ? -Infinity : after - ch.coins;
    const left = remains(s, ch, a, pursesThere(s, ch, a), () => true); return left === null ? -Infinity : left + total - saleTax(s, total) - ch.coins;
  }
  return total - Math.floor((total * num(s.rules, 'tax.sale_percent')) / 100) - feeFor(s, ch.id, a) - (ch.coins - Math.max(...pursesThere(s, ch, a)));
}
/** What is left in the purse after so many steps, each charged as it will be. Less than nothing if it runs out on the way. */
function leftAfter(s: WorldState, ch: Character, steps: number, goal: Action): number {
  if (isGift(s, ch.id, goal)) return ch.coins;
  const move: Action = { type: 'move', to: ch.pos }, set = s.rules.actions.move.coins; if (set === 0) return ch.coins;
  if (typeof set === 'number') return ch.coins - steps * Math.max(0, Math.floor(set));
  let left = ch.coins; for (let i = 0; i < steps && left >= 0; i++) left -= withPurse(ch, left, () => price(context(s, [], ch, move), move)); return left;
}
/** What may be left on arrival: by the quickest way, and by the one with the fewest steps if that is another. They take whichever they can pay with, the quickest first. */
export function pursesThere(s: WorldState, ch: Character, a: Action): number[] {
  if (s.rules.actions.move.coins === 0) return [ch.coins];
  return pursesBy(s, ch, a, kindOf(a).reach?.(s, ch, a) ?? null);
}
function pursesBy(s: WorldState, ch: Character, a: Action, reach: Reach | null): number[] {
  if (!reach || inPlace(ch, a, reach)) return [ch.coins];
  return stepsBy(s, ch, a, reach).map(n => leftAfter(s, ch, n, a));
}
/** How many steps it is there: by the quickest way, and by the one with the fewest steps if that is another. */
function stepsBy(s: WorldState, ch: Character, a: Action, reach: Reach): number[] {
  // Off the plot they stand on, first of all.
  if (s.sureTrips && needsRoom(a) && distance(ch.pos, reach.rect) === 0) return [wayOff(s, ch.pos, reach.rect)?.length ?? 0];
  const steps = (direct: boolean): number => pathTo(s, ch.pos, reach.rect, reach.range, direct)?.length ?? 0, direct = steps(true), quick = mayDetour(s) ? steps(false) : direct;
  return quick === direct ? [direct] : [quick, direct];
}
/** Whoever cannot pay for the way to a bed or a table, and for what it costs there, stays where they are. */
const ifPaid = (s: WorldState, ch: Character, a: Action, to: Reach | null): Reach | null => (!s.sureTrips || s.rules.actions.move.coins === 0 || !to || pursesBy(s, ch, a, to).some(left => canPayFor(s, ch, a, left)) ? to : null);
/** Whether the laws let them walk all the way there, or they are there. Each step is asked for with what the steps before have left in the purse. By the way they can pay for, the quickest first, as they will go. */
export function mayGo(s: WorldState, ch: Character, a: Action): boolean {
  const reach = kindOf(a).reach?.(s, ch, a), rule = s.rules.actions.move; if (!reach || inPlace(ch, a, reach)) return true; if (!rule.enabled) return false; if (rule.requires === true) return true;
  const move: Action = { type: 'move', to: ch.pos }, may = (left: number): boolean => withPurse(ch, left, () => allowed(context(s, [], ch, move), rule.requires)); if (rule.coins === 0 || isGift(s, ch.id, a)) return may(ch.coins);
  const ways = stepsBy(s, ch, a, reach), steps = ways.find(n => canPayFor(s, ch, a, leftAfter(s, ch, n, a))) ?? ways[0]!;
  let left = ch.coins; for (let i = 0; i < steps; i++) { if (left < 0 || !may(left)) return false; left -= withPurse(ch, left, () => price(context(s, [], ch, move), move)); } return true;
}
/** Nobody sets out on a trip they cannot pay for to its end. */
const tooDear = (s: WorldState, ch: Character, a: Action): ActionError | null => (s.sureTrips && s.rules.actions.move.coins !== 0 && !pursesThere(s, ch, a).some(left => canPayFor(s, ch, a, left)) ? 'no_coins' : null);
/** Whether it lies too far off for their coins, by its distance alone: quick to tell, and never wrong when it says so. */
export function beyond(s: WorldState, ch: Character, a: Action): boolean {
  if (!s.sureTrips || s.rules.actions.move.coins === 0) return false;
  const reach = kindOf(a).reach?.(s, ch, a), n = reach ? distance(ch.pos, reach.rect) - reach.range : 0; return n > 0 && leftAfter(s, ch, n, a) < 0;
}
/** What is left in the purse by the way they will take; less than nothing if they can pay for none. */
export function purseThere(s: WorldState, ch: Character, a: Action): number { const all = pursesThere(s, ch, a); return all.find(left => canPayFor(s, ch, a, left)) ?? Math.max(...all); }
/** What the law takes for it once they are there. */
export const feeThere = (s: WorldState, ch: Character, a: Action): number => (a.type === 'move' ? 0 : withPurse(ch, Math.max(0, purseThere(s, ch, a)), () => feeFor(s, ch.id, a)));
/** The most of something they can pay for once they are there; 0 if not even one. */
export function mostOf(s: WorldState, ch: Character, want: number, some: (qty: number) => Action, purses = pursesThere(s, ch, some(1))): number {
  let qty = want; while (qty > 0 && !purses.some(left => canPayFor(s, ch, some(qty), left))) qty--; return qty;
}
/** Whether they can pay for it once they are there with this much. */
const canPayFor = (s: WorldState, ch: Character, a: Action, left: number): boolean => left >= 0 && withPurse(ch, left, () => left >= due(context(s, [], ch, a), ch, a));
/** What is left after this, by the first of these ways on which they can pay for it and are let do it. Null if there is none. */
export function remains(s: WorldState, ch: Character, a: Action, purses: number[], may: (ch: Character) => boolean): number | null {
  const there = purses.find(left => canPayFor(s, ch, a, left)); if (there === undefined) return null;
  return withPurse(ch, there, () => (may(ch) ? there - due(context(s, [], ch, a), ch, a) : null));
}
/** The most of it that leaves this much in the purse, with the way there and the fee; 0 if not even one does. */
export function mostLeaving(s: WorldState, ch: Character, want: number, some: (qty: number) => Action, keep: number): number {
  if (want <= 0) return 0;
  const purses = pursesThere(s, ch, some(1));
  for (let qty = want; qty > 0; qty--) { const a = some(qty), there = purses.find(left => canPayFor(s, ch, a, left)); if (there !== undefined && withPurse(ch, there, () => there - due(context(s, [], ch, a), ch, a)) >= keep) return qty; }
  return 0;
}
/** What would be left in the purse after all of this, with the way to where the first of it is done, or null if a law forbids any of it or it cannot be paid for. Each step is asked about with the coins and goods they will have by then. Whether the goods are there is not asked. */
export function purseAfter(s: WorldState, ch: Character, list: Action[]): number | null {
  const far = list.find(a => kindOf(a).reach?.(s, ch, a)); let left = far ? Math.max(...pursesThere(s, ch, far)) : ch.coins;
  const bag = ch.items, change = (item: string, n: number): void => {
    const now = ch.items.filter(k => k.item === item).reduce((t, k) => t + k.qty, 0) + n; ch.items = [...ch.items.filter(k => k.item !== item), ...(now > 0 ? [{ item, qty: now, bornDay: 0, wear: 0 }] : [])];
  };
  try {
    for (const a of list) {
      if (left < 0) return null;
      const rest = left; left = withPurse(ch, rest, () => { const c = context(s, [], ch, a), rule = s.rules.actions[a.type]; return rule.enabled && allowed(c, rule.requires) ? rest - due(c, ch, a) : -1; });
      const o = a.type === 'take_offer' ? own(s.offers, a.offerId) : undefined, r = a.type === 'craft' ? own(s.rules.recipes, a.recipe) : undefined;
      if (o && a.type === 'take_offer') change(o.item, o.side === 'sell' || o.by === ch.id ? a.qty : -a.qty);
      if (r) { for (const [i, n] of Object.entries(r.in)) change(i, -n); change(r.out, r.qty); }
    }
  } finally { ch.items = bag; }
  return left < 0 ? null : left;
}
export function actionError(s: WorldState, id: string, a: Action): ActionError | null {
  const ch = own(s.characters, id);
  a = byHand(s, a); return ch && !ch.lodged && ch.status !== 'collapsed' ? refusal(context(s, [], ch, a), ch, a) ?? tooDear(s, ch, a) : 'bad_target';
}

function refusal(c: RuleContext, ch: Character, a: Action, later = false): ActionError | null {
  const rule = c.state.rules.actions[a.type];
  if (!rule.enabled) return 'not_enabled';
  if (!allowed(c, rule.requires)) return 'not_allowed';
  const error = kindOf(a).check(c.state, ch, a, later);
  if (error) return error;
  // Going home to the fire for a loaf is only worth the way if they get there.
  if (a.type === 'craft' && cooksAt(c.state, ch, a) && !pursesThere(c.state, ch, a).some(left => canPayFor(c.state, ch, a, left))) return 'no_coins';
  // A price may depend on the purse, so on the way there it can fall by more than the walk costs.
  return ch.coins >= due(c, ch, a) || (c.state.rules.actions.move.coins !== 0 && pursesThere(c.state, ch, a).some(left => canPayFor(c.state, ch, a, left))) ? null : 'no_coins';
}
/** Whether they could come here for something that is put by for them: the laws let them, and there is a way. */
export function canCome(s: WorldState, ch: Character, o: Offer, to: Rect): boolean {
  const lets = (a: Action): boolean => { const rule = s.rules.actions[a.type]; return rule.enabled && allowed(context(s, [], ch, a), rule.requires); };
  return lets({ type: 'take_offer', offerId: o.id, qty: 1 }) && lets({ type: 'move', to: ch.pos }) && pathTo(s, ch.pos, to, 1) !== null;
}
/** The coins it takes to do it once there: the fee, and what is bought or handed over. Walking is paid for step by step instead. */
const due = (c: RuleContext, ch: Character, a: Action): number => (a.type === 'move' ? 0 : price(c, a)) + (kindOf(a).coins?.(c.state, ch, a) ?? 0);

/** The funded job this action is for, if it is one. */
const jobOf = (s: WorldState, ch: Character, a: Action): Proposal | undefined =>
  a.type === 'work_for' && a.employerId !== 'treasury' ? agreement(s, ch.id, a.employerId) : undefined;

/** What comes of gathering there: the stone a vein lies in, if that is what they are after. */
export const yields = (s: WorldState, a: Extract<Action, { type: 'gather' }>): string | undefined => (a.stone ? 'stone' : own(s.rules.nodes, own(s.nodes, a.targetId)?.kind)?.item);
/** Where stone can be broken out besides the rocks. */
export const VEIN = 'ore_vein';
/** How far someone goes for another plant or rock of the same kind when theirs is bare. */
const NEXT_ONE = 8;
function nextOne(s: WorldState, ch: Character, { targetId, stone }: Extract<Action, { type: 'gather' }>): Action | undefined {
  const bare = own(s.nodes, targetId), near = (n: { pos: Pos }): number => distance(bare!.pos, tile(n.pos));
  if (!bare || ch.driver === 'human') return undefined;
  const others = Object.values(s.nodes).filter(n => n.kind === bare.kind && n.amount > 0 && near(n) <= NEXT_ONE).sort((a, b) => near(a) - near(b));
  return others.map(n => ({ type: 'gather' as const, targetId: n.id, ...(stone ? { stone } : {}) })).find(a => actionError(s, ch.id, a) === null);
}

/** How much more good food does when it is not the same as last time. */
export const CHANGE = 1.25;
/** How near a caller has to be to be heard, and how often they have already found the other gone. */
const EARSHOT = 10, MISSED = 2;
/** Whom someone is trying to catch, or is speaking to. */
function wanted(c: Character): Id | null {
  const cur = c.current, a = cur?.action;
  if (!cur || !a || (a.type !== 'talk' && a.type !== 'give' && a.type !== 'trade') || !('targetId' in a)) return null;
  return cur.phase === 'doing' || cur.repaths >= MISSED ? a.targetId : null;
}
/** Those calling after somebody, looked up once a tick: mostly there are none. */
const callers = new WeakMap<WorldState, { tick: number; who: Character[] }>();
/** Someone close by who wants a word. Those who are after somebody themselves wait only for a lower id, so that no ring of people stands waiting. */
function caller(s: WorldState, ch: Character, people: Character[]): Character | undefined {
  let now = callers.get(s);
  if (now?.tick !== s.tick) { const who: Character[] = []; for (const c of people) if (wanted(c) !== null) who.push(c); callers.set(s, now = { tick: s.tick, who }); }
  if (now.who.length === 0 || ch.driver === 'human') return undefined;
  const a = ch.current?.action, busy = a?.type === 'talk' || a?.type === 'give' || a?.type === 'trade';
  for (const c of now.who) if (c !== ch && wanted(c) === ch.id && distance(ch.pos, tile(c.pos)) <= EARSHOT && (!busy || c.id < ch.id)) return c;
  return undefined;
}

export function fail(s: WorldState, events: WorldEvent[], ch: Character, error: ActionError, a?: Action): void {
  const other = error === 'empty' && a?.type === 'gather' ? nextOne(s, ch, a) : undefined;
  if (other) { ch.current = null; ch.plan.unshift(other); return; }
  // A job that cannot be done is called off, and the wage goes back at once.
  const job = a && jobOf(s, ch, a);
  if (job) closeProposal(s, job);
  for (const [k, until] of Object.entries(ch.avoid)) if (until <= s.tick) delete ch.avoid[k];
  if (a) ch.avoid[avoidKey(a)] = s.tick + AVOID_TICKS;
  ch.lastError = error;
  // The rest of the plan may do without this step. Only the same step would fail the same way again.
  ch.plan = a ? ch.plan.filter(x => avoidKey(x) !== avoidKey(a)) : [];
  // Words planned for right after a deed are about it: "I took your four loaves" would now be a lie.
  if (a && a.type !== 'talk') while (ch.plan[0]?.type === 'talk') ch.plan.shift();
  // What was not to be had cannot be eaten either.
  const meal = ch.plan[0]; if (s.soundPlans && a?.type === 'take_offer' && meal?.type === 'eat' && (!s.trueTerms || (ch.driver === 'routine' && countItem(s, holderOf(ch), meal.item) === 0))) ch.plan.shift();
  // A rest after a failed search, so nobody hunts for a way through a wall on every tick.
  ch.current = error === 'unreachable'
    ? { action: { type: 'wait', ticks: UNREACHABLE_REST }, path: [], phase: 'doing', ticksLeft: UNREACHABLE_REST, repaths: 0 }
    : null;
  if (ch.status === 'asleep') ch.status = 'awake';
  events.push({ tick: s.tick, type: 'action_failed', actorId: ch.id, data: { error } });
}

/** Drops whatever can be dropped, so a new plan can begin. */
export function interrupt(ch: Character): void {
  const cur = ch.current;
  if (!cur || (cur.phase === 'doing' && cur.action.type !== 'wait' && cur.action.type !== 'sleep')) return;
  ch.current = null;
  if (ch.status === 'asleep') ch.status = 'awake';
}

export function advance(s: WorldState, events: WorldEvent[], ch: Character, people: Character[]): void {
  if (ch.status === 'collapsed' || ch.lodged) return;
  if (!ch.current) {
    const action = ch.plan.shift();
    if (!action) return;
    const no = refusal(context(s, events, ch, action), ch, action), error = no ?? tooDear(s, ch, action);
    // Whoever cannot pay for one step finds nowhere else to go either, and stops trying for a while.
    if (!no && error && leftAfter(s, ch, 1, action) < 0) ch.avoid[WALKING] = s.tick + AVOID_TICKS;
    if (error) return fail(s, events, ch, error, action);
    if (s.lingers && action.type === 'wait' && !action.shopId && !action.flute && !action.skittles) ch.idle = true; else delete ch.idle;
    ch.current = { action: namePieces(s, [action])[0]!, path: [], phase: 'walking', ticksLeft: 0, repaths: 0 };
    return approach(s, events, ch);
  }
  const cur = ch.current;
  if (!s.rules.actions[cur.action.type].enabled) return fail(s, events, ch, 'not_enabled', cur.action);
  if (--cur.ticksLeft > 0) return;
  if (cur.phase === 'doing') return complete(s, events, ch, cur.action);
  const calling = caller(s, ch, people);
  if (calling) { lookAt(ch, tile(calling.pos)); cur.ticksLeft = 1; return; }
  if (hasCome(s, ch, cur.action)) { ch.current = null; ch.plan = []; return; }
  const short = fewer(s, events, ch); if (short === 'again') { ch.current = null; ch.plan = []; return; } if (short) return fail(s, events, ch, short, cur.action);
  const next = cur.path[0];
  // A law or the town plan may have made the plot useless since they set out. They ask before every step, not only once they are there.
  // So may whoever lays a stone: the road may have been given up, or the next stone belong somewhere else by now.
  const laying = cur.action.type === 'build' && 'pave' in cur.action, gone = needsRoom(cur.action) || laying ? refusal(context(s, events, ch, cur.action), ch, cur.action, true) : tooLate(s, ch, cur.action) ? 'bad_target' : null;
  if (gone) return fail(s, events, ch, gone, cur.action);
  const stone = laying ? nextTile(s) : undefined, end = cur.path.at(-1);
  if (!next || !isWalkable(s, next) || (stone && end && distance(end, tile(stone)) > 1)) return approach(s, events, ch);
  // The price may have risen since they set out, or the town be from before anyone counted.
  if (s.sureTrips && s.rules.actions.move.coins !== 0 && !canPayFor(s, ch, cur.action, leftAfter(s, ch, cur.path.length, cur.action))) {
    const no = tooDear(s, ch, cur.action); if (!no) return approach(s, events, ch);
    ch.avoid[WALKING] = s.tick + AVOID_TICKS; return fail(s, events, ch, no, cur.action);
  }
  ch.facing = next.x > ch.pos.x ? 'right' : next.x < ch.pos.x ? 'left' : next.y > ch.pos.y ? 'down' : 'up';
  const no = step(s, events, ch, next);
  if (no) {
    if (cur.action.type === 'sleep') return begin(s, events, ch, cur.action);
    // Every walk would end the same way, so habit gives up on walking for a while.
    ch.avoid[WALKING] = s.tick + AVOID_TICKS;
    return fail(s, events, ch, no, cur.action);
  }
  tread(s, next);
  cur.path.shift();
  if (cur.path.length === 0) approach(s, events, ch);
  else cur.ticksLeft = ticksTo(s, cur.path[0]!);
}

const ticksTo = (s: WorldState, to: Pos): number => stepTicks(s)[paved(s)?.[to.y * s.width + to.x] ? 'on' : 'off'];

/** Enters the next tile. Each step counts the same, whatever the walk is for: it must be allowed, and is paid for on arrival. */
function step(s: WorldState, events: WorldEvent[], ch: Character, to: Pos): ActionError | null {
  const rule = s.rules.actions.move, free = rule.requires === true && rule.coins === 0 && rule.effects.length === 0;
  if (!rule.enabled) return 'not_enabled';
  if (free) { ch.pos = to; return null; }
  const a: Action = { type: 'move', to }, c = context(s, events, ch, a);
  if (!allowed(c, rule.requires)) return 'not_allowed';
  const cost = ch.current && isGift(s, ch.id, ch.current.action) ? 0 : price(c, a);
  if (ch.coins < cost) return 'no_coins';
  ch.pos = to;
  if (cost > 0) moveCoins(s, holderOf(ch), { kind: 'treasury' }, cost);
  applyEffects(c, 'move');
  return null;
}
function applyEffects(c: RuleContext, action: ActionName): void {
  try { runEffects(c, c.state.rules.actions[action].effects); } catch (e) {
    if (!(e instanceof WorkLimit)) throw e;
    limitNote(c, action);
  }
}
/** What they have paid for already, if it waits for them and they can fetch it now. */
export function paidFor(s: WorldState, ch: Character, item: string): Offer | undefined {
  const o = Object.values(s.offers).find(x => x.side === 'kept' && x.by === ch.id && x.item === item); if (!o || !s.rules.actions.take_offer.enabled) return undefined;
  const a: Action = { type: 'take_offer', offerId: o.id, qty: 1 }; return (own(ch.avoid, avoidKey(a)) ?? 0) <= s.tick && (own(ch.avoid, WALKING) ?? 0) <= s.tick && mostOf(s, ch, 1, () => a) > 0 ? o : undefined;
}
/** They were about to buy what has come for them in the meantime. By habit they think again, and fetch that first. */
function hasCome(s: WorldState, ch: Character, a: Action): boolean {
  const o = a.type === 'take_offer' && ch.driver === 'routine' && isNewLand(s) ? own(s.offers, a.offerId) : undefined; return o?.side === 'sell' && o.by !== ch.id && paidFor(s, ch, o.item) !== undefined;
}
/** What they are on the way for is off the board, or so little of it is left that by habit they would rather not. */
function tooLate(s: WorldState, ch: Character, a: Action): boolean {
  if (a.type !== 'take_offer' || !isNewLand(s)) return false;
  const o = own(s.offers, a.offerId); return !o || (!s.trueLots && ch.driver === 'routine' && o.side === 'buy' && o.by !== ch.id && o.qty < a.qty && earns(s, ch, o, o.qty) <= 0);
}
/** Whether the number they take makes no difference but to the price. */
export const plain = (s: WorldState, ch: Character, a: Action): boolean => unrestricted(s, a.type) && !moreToPay(s, a, ch.id);
/** Less is left of it than they set out for. By habit they think again, unless one more or less is all the same; anybody else takes what there is, if the law lets them and it comes to no more than they said yes to. */
function fewer(s: WorldState, events: WorldEvent[], ch: Character): ActionError | 'again' | null {
  const cur = ch.current!, a = cur.action, o = s.trueLots && a.type === 'take_offer' ? own(s.offers, a.offerId) : undefined; if (!o || a.type !== 'take_offer' || o.qty >= a.qty) return null;
  const rest: Action = { ...a, qty: o.qty }, c = context(s, events, ch, rest), bought = o.side === 'sell' && o.by !== ch.id;
  if (ch.driver === 'routine') { if (!plain(s, ch, rest) || (o.side === 'buy' && o.by !== ch.id && earns(s, ch, o, o.qty) <= 0)) return 'again'; }
  else if (!allowed(c, s.rules.actions.take_offer.requires)) return 'not_allowed';
  else if (due(c, ch, rest) > price({ ...c, args: { ...c.args, qty: a.qty } }, a) + (bought ? a.qty * o.unitPrice : 0)) return 'no_reason';
  // What a law takes only when it is done has to be tried out. If that shows nothing, they have to choose again.
  if (s.fullCost && ch.driver !== 'routine' && moreToPay(s, rest, ch.id)) { const now = allOf(s, ch.id, rest, o.qty), said = allOf(s, ch.id, a, a.qty); if (now === null || said === null || now > said) return 'no_reason'; }
  cur.action = rest; return null;
}
/** The laws take more for this sale than they did when its owner said yes to it. */
function notAsAgreed(s: WorldState, a: Action): boolean {
  const p = a.type === 'trade' && 'accept' in a && a.atLeast !== undefined ? own(s.proposals, a.accept) : undefined; if (!p?.place) return false;
  const gain = gainFrom(s, p); return gain === null || gain < (a as { atLeast: number }).atLeast;
}
const needsRoom = (a: Action): a is Extract<Action, { at: Pos }> => a.type === 'build' && 'at' in a;
/** Near enough to do it, and not standing on ground that has to be clear for it. Asked again at the end: a law may have made that ground larger. */
const inPlace = (ch: Character, a: Action, at: { rect: Rect; range: number }): boolean => { const d = distance(ch.pos, at.rect); return d <= at.range && !(needsRoom(a) && d === 0); };

/** Starts doing the action if close enough, or finds a way there. */
function approach(s: WorldState, events: WorldEvent[], ch: Character): void {
  const cur = ch.current!, a = cur.action, kind = kindOf(a);
  const reach = kind.reach?.(s, ch, a) ?? null;
  const d = reach ? distance(ch.pos, reach.rect) : 0;
  if (!reach || inPlace(ch, a, reach)) {
    const over = cur.repaths < MAX_REPATHS ? moveOver(s, ch, a, reach) : null; if (!over) return begin(s, events, ch, a);
    cur.repaths++; cur.path = over; cur.phase = 'walking'; cur.ticksLeft = ticksTo(s, over[0]!); return;
  }
  // Nobody pays for a walk only to pass the time of day.
  if (a.type === 'talk' && 'small' in a && isNewLand(s) && s.rules.actions.move.coins !== 0) { ch.current = null; return; }
  if (cur.repaths++ >= MAX_REPATHS) return a.type === 'sleep' ? begin(s, events, ch, a) : fail(s, events, ch, 'unreachable', a);
  let path = needsRoom(a) && d === 0 ? wayOff(s, ch.pos, reach.rect) : pathTo(s, ch.pos, reach.rect, reach.range);
  // A road may be quicker and yet longer, and so is the way round a field. Where each step is paid for, whoever would have too little left for what they go there to do goes straight there.
  if (path && mayDetour(s) && s.rules.actions.move.coins !== 0 && !(needsRoom(a) && d === 0) && !canPayFor(s, ch, a, leftAfter(s, ch, path.length, a))) { const direct = pathTo(s, ch.pos, reach.rect, reach.range, true); if (direct && direct.length < path.length) path = direct; }
  // Whoever cannot get to a bed lies down where they are.
  if (!path && a.type === 'sleep') return begin(s, events, ch, a);
  if (!path) return fail(s, events, ch, 'unreachable', a);
  if (!cur.from && counts(s, a)) cur.from = { ...ch.pos };
  cur.path = path; cur.phase = 'walking'; cur.ticksLeft = path[0] ? ticksTo(s, path[0]) : 1;
}

/** Turns to whatever the action is about. */
function lookAt(ch: Character, r: Rect): void {
  const dx = r.x + (r.w - 1) / 2 - ch.pos.x, dy = r.y + (r.h - 1) / 2 - ch.pos.y;
  if (dx || dy) ch.facing = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
}

function begin(s: WorldState, events: WorldEvent[], ch: Character, a: Action): void {
  if (a.type === 'move') return complete(s, events, ch, a);
  if (keepsQuiet(s, ch, a)) return;
  const c = context(s, events, ch, a), error = refusal(c, ch, a);
  if (error) return fail(s, events, ch, error, a);
  if (a.type === 'sleep') ch.status = 'asleep';
  const ticksLeft = Math.min(TICKS_PER_DAY, sleepScale(s, ch, a) * illScale(ch, a) * Math.max(1, leastTicks(a.type, Number(c.args.base_ticks) || 1), Math.ceil(number(c, s.rules.actions[a.type].ticks))));
  ch.current = { ...ch.current!, action: a, path: [], phase: 'doing', ticksLeft };
  const beast = a.type === 'hunt' ? own(s.creatures, a.targetId) : undefined, at = beast ? undefined : kindOf(a).reach?.(s, ch, a), to = beast ? tile(beast.pos) : at?.face ?? at?.rect;
  if (to && a.type !== 'sleep') lookAt(ch, to);
  const job = jobOf(s, ch, a);
  if (job) {
    ch.current.agreementId = job.id;
    // However long the law makes the work, the wage is held until it is done.
    job.expiresTick = Math.max(job.expiresTick, s.tick + ticksLeft + 1);
  }
}

/** A hot meal is eaten at the inn, if that is near and they are not starving. Anything else is eaten on the spot. */
const NEAR_INN = 10, STARVING = 25;
function table(s: WorldState, ch: Character, a: { item: string }): { rect: Rect; range: number } | null {
  if (a.item !== 'meal' || ch.needs.fed < STARVING || ch.needs.energy === 0 || !s.rules.actions.move.enabled) return null;
  const near = Object.values(s.buildings).filter(b => b.kind === 'inn' && usable(s, b)).map(b => footprint(s.rules, b)).sort((x, y) => distance(ch.pos, x) - distance(ch.pos, y))[0];
  return near && distance(ch.pos, near) <= NEAR_INN ? { rect: near, range: 1 } : null;
}
/** In front of their own house, or of the healing house for whoever is ill or wounded. Whoever has none, or can go no further, sleeps where they are. */
function bed(s: WorldState, ch: Character): { rect: Rect; range: number } | null {
  if (inSickbed(s, ch)) return null;
  const home = sickbedFor(s, ch) ?? own(s.buildings, ch.homeId), r = home && footprint(s.rules, home);
  if (!r || ch.needs.energy === 0 || distance(ch.pos, r) <= 1 || !s.rules.actions.move.enabled) return null;
  const front = { x: r.x, y: r.y + r.h, w: r.w, h: 1 };
  return Array.from({ length: r.w }, (_, i) => ({ x: r.x + i, y: front.y })).some(p => isWalkable(s, p)) ? { rect: front, range: 0 } : { rect: r, range: 1 };
}
/** Whoever has a cold or a wound works half as long again at everything. */
const WORK = new Set<ActionName>(['gather', 'craft', 'build']);
const illScale = (ch: Character, a: Action): number => ((ch.illUntil ?? ch.hurtUntil) !== undefined && WORK.has(a.type) ? 1.5 : 1);

/** Sleeping away from home takes twice as long. */
function sleepScale(s: WorldState, ch: Character, a: Action): number {
  if (a.type !== 'sleep') return 1;
  const home = own(s.buildings, ch.homeId);
  if (inSickbed(s, ch)) return 1;
  return home && distance(ch.pos, footprint(s.rules, home)) <= 1 ? (home.kind === 'hut' ? 1.3 : sleepShare(usefulIn(home)) * restful(home)) : 2;
}

/** Small talk that a law has forbidden or put a price on since they thought of it is left unsaid. */
function keepsQuiet(s: WorldState, ch: Character, a: Action): boolean {
  if (!isSmall(a) || mayChat(s, ch, a)) return false;
  ch.current = null; return true;
}

function complete(s: WorldState, events: WorldEvent[], ch: Character, a: Action): void {
  if (a.type === 'sleep') {
    ch.needs.energy = clampNeed(ch.needs.energy + 1);
    // Whoever is rested before dawn stays in bed at home, unless hunger wakes them.
    const home = own(s.buildings, ch.homeId), abed = ((isNight(s.tick) && ch.needs.fed >= 25) || liesIn(s, ch)) && home && distance(ch.pos, footprint(s.rules, home)) <= 1;
    // Those who go by habit get up in the morning, well or not: they have a living to earn.
    const lyingIn = inSickbed(s, ch) && ch.needs.fed >= 25 && (isNight(s.tick) || (poorly(ch) && ch.driver !== 'routine'));
    if (ch.needs.energy < 100 || abed || lyingIn) return begin(s, events, ch, a);
    ch.status = 'awake';
  }
  const job = jobOf(s, ch, a), bound = ch.current?.agreementId;
  // Work counts only toward the agreement it was begun under.
  if (bound && job?.id !== bound) return fail(s, events, ch, 'bad_target');
  if (job && !bound) return approach(s, events, ch);
  if (keepsQuiet(s, ch, a)) return;
  if (hasCome(s, ch, a)) { ch.current = null; ch.plan = []; return; }
  if (ch.current) { const short = fewer(s, events, ch); if (short === 'again') { ch.current = null; ch.plan = []; return; } if (short) return fail(s, events, ch, short, a); a = ch.current.action; }
  // Asked once more before anything is paid: the order may have shrunk while they stood there.
  const c = context(s, events, ch, a), kind = kindOf(a), error = ch.current?.bare ? 'empty' : tooLate(s, ch, a) ? 'bad_target' : refusal(c, ch, a) ?? (notAsAgreed(s, a) ? 'no_reason' : null);
  if (error) return fail(s, events, ch, error, a);
  const reach = a.type === 'sleep' ? null : kind.reach?.(s, ch, a);
  if (reach && !inPlace(ch, a, reach)) return approach(s, events, ch);
  const from = ch.current?.from; if (from) remember(s, ch, from, a);
  ch.current = null;
  if (a.type !== 'wait') ch.lastError = null;
  if (a.type === 'move') return;
  const cost = price(c, a);
  if (cost > 0) moveCoins(s, holderOf(ch), { kind: 'treasury' }, cost);
  c.args = {};
  const reported = kind.finish(c, ch, a) === 'reported';
  applyEffects(c, a.type);
  const type = EVENTS[a.type];
  if (type && !reported) emit(c, type, c.args);
}
