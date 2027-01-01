import { STAGES, STAGE_STEPS, homeToRaise, stageParts } from './homes';
import { TUNE, fluteRefusal } from './music';
import { GAME, skittlesRefusal } from './skittles';
import { gardenRefusal, gardenWork } from './garden';
import { flowerRefusal, flowerWork } from './flowers';
import { snowmanRefusal } from './snowman';
import { usable } from './kinds';
import { AREA_NAMES, own, type Action, type ActionError, type Building, type Bundle, type Character, type Id, type Offer, type Option, type Pos, type WorldState } from '@metaville/shared';
import { PIECES, madeOf, nextPiece, plainHome } from './furnish';
import { VEIN, actionError, feeFor, feeThere, purseThere } from './actions';
import { cooksAt, isLit } from './hearth';
import { gainFrom, moreToPay } from './foresee';
import { unrestricted } from './costs';
import { distance, footprint, isWalkable, tile } from './path';
import { causeFor, isNewLand } from './needs';
import { isIdle, worthOf } from './rooms';
import { againstRoad, nextRoad, stonesWanted, tilePay } from './roads';
import { STAKES, areasOf, nextArea, opposed } from './plan';
import { SITE_STEPS, fee, forAll, isBuilder, missing } from './sites';
import { hired, recentPrice } from './market';
import { isOpen, keeperOf, shopFor, shopOf } from './shops';
import { FIRST_PRICE, townPlan } from './routine';

const reasons: Record<ActionError, string> = {
  planned: 'That ground is set aside for something else.', busy: 'The builder is at work on it. Ask again when this step is done.', no_reason: 'Nothing calls for that building now.',  blocks_way: 'That would close the only way through.', not_enabled: 'The law forbids this action.', not_allowed: 'You do not have permission.',
  unreachable: 'There is no path there.', bad_target: 'That is no longer available.',
  no_item: 'You do not have enough of the required goods.', no_coins: 'You do not have enough coins.',
  no_tool: 'You need a tool.', empty: 'Nothing is left here.', asleep: 'They are asleep.', closed: 'Nobody is there to sell it.', invalid: 'Check the items and amounts.',
};

export function explain(error: ActionError, a?: Action): string {
  if (error === 'bad_target' && a?.type === 'take_offer') return 'That offer has sold out or expired.';
  if (error === 'no_reason' && a?.type === 'take_offer') return 'Somebody else was there first, and the laws take more for the few that are left. Look at it again.';
  if (error === 'no_reason' && a?.type === 'trade') return 'The laws take more for it now than when you said yes. Look at it again.';
  if (error === 'busy' && a?.type === 'trade') return 'Somebody is at work in it. Answer again when they are done.';
  if (error === 'bad_target' && a?.type === 'build' && 'furnishId' in a) return 'That is not what your home needs next. Look at Nearby again.';
  if (error === 'bad_target' && a?.type === 'build') return 'You cannot build there.';
  if (error === 'no_coins' && a?.type === 'work_for' && a.employerId === 'treasury') return 'The town does not have enough coins to pay for that now.';
  if (error === 'no_coins' && a?.type === 'craft') return 'You do not have enough coins to make that.';
  if (error === 'no_coins' && a?.type === 'build' && 'siteId' in a) return 'Whoever pays for it does not have enough coins for the next step.';
  if (error === 'bad_target' && a?.type === 'work_for') return a.employerId === 'treasury' ? 'Nothing in town needs repair.' : 'They have no work to give right now.';
  return reasons[error];
}

/** The same for one person, who is told whose purse is too short, and for what. */
export function explainTo(s: WorldState, c: Character, error: ActionError, a: Action): string {
  if (error !== 'no_coins') return explain(error, a);
  const left = purseThere(s, c, a); if (left < 0) return `You do not have enough coins for the way${a.type === 'craft' && cooksAt(s, c, a) ? ' home' : ''}.`;
  return explain(error, left < feeThere(s, c, a) && a.type !== 'craft' ? undefined : a);
}

const roomName = (s: WorldState, b: Building): string => (b.kind === 'healer' ? "healer's house" : own(s.rules.buildings, b.kind)?.name.toLowerCase() ?? 'place');
const coins = (n: number): string => n + (n === 1 ? ' coin' : ' coins');

/** Where the fire is that they would make this food over, and what it takes to get there. Empty for anything else. */
export function overFire(s: WorldState, c: Character, recipe: string): string {
  const b = cooksAt(s, c, { recipe }); if (!b) return '';
  const n = distance(c.pos, footprint(s.rules, b)), left = purseThere(s, c, { type: 'craft', recipe, targetId: null }), cost = left >= 0 || typeof s.rules.actions.move.coins === 'number' ? c.coins - left : 0;
  return `over ${isLit(b) ? 'the fire' : 'a fire of twigs'} at home${n > 1 ? `, ${n} tiles` : ''}${cost > 0 ? `, ${coins(cost)} for the way` : ''}`;
}

/** What is done with somebody or something that may have moved on by then. */
const MOVING = new Set<Action['type']>(['talk', 'trade', 'give', 'hunt', 'befriend', 'work_for']);

/** Generate ordinary actions. The same checks run again when a step starts and finishes. */
export function optionsFor(s: WorldState, id: Id): Option[] {
  const c = own(s.characters, id), out: Option[] = [];
  if (!c || c.lodged || c.status === 'collapsed') return out;
  const visiting = !!s.willow && !!c.joined;
  const steps = s.rules.actions.move.coins;
  /** What the laws take for it, and for the way there, as it will be charged. */
  const lawful = (a: Action, needs?: Option['needs']): string => {
    const said: string[] = [], set = s.rules.actions[a.type].coins, told = a.type === 'craft' && !!cooksAt(s, c, a);
    // Where to build is still to be chosen.
    if (steps !== 0 && needs === 'site') said.push(typeof steps === 'number' ? `each step there costs ${coins(steps)}` : 'the steps there cost coins');
    else if (steps !== 0) {
      const left = purseThere(s, c, a), way = c.coins - left;
      if (way > 0 && !told && (left >= 0 || typeof steps === 'number')) said.push(`${MOVING.has(a.type) ? 'about ' : ''}${coins(way)} for the way`);
    }
    if (s.fullCost && a.type === 'take_offer' && moreToPay(s, a, id)) said.push('the law may take more when it is done');
    // What is offered for a house says already what is left of it.
    if (a.type !== 'move' && !(a.type === 'trade' && 'accept' in a && own(s.proposals, a.accept)?.place)) {
      if (needs && typeof set !== 'number') said.push('the law may take a fee for it');
      else { const fee = set === 0 ? 0 : feeThere(s, c, a); if (fee > 0) said.push(`${coins(fee)} by law`); }
    }
    return said.map(x => ' · ' + x).join('');
  };
  const add = (group: Option['group'], label: string, action: Action, needs?: Option['needs']) => {
    const no = actionError(s, id, action);
    let product: string | undefined;
    if (visiting) {
      if (action.type === 'craft') product = s.rules.recipes[action.recipe]?.out;
      else if (action.type === 'take_offer') product = s.offers[action.offerId]?.item;
      else if (action.type === 'gather') {
        const node = s.nodes[action.targetId];
        product = node ? action.stone ? 'stone' : s.rules.nodes[node.kind]?.item : s.piles[action.targetId]?.items[0]?.item;
      } else if ('item' in action && typeof action.item === 'string') product = action.item;
    }
    let why = no ? explainTo(s, c, no, action) : undefined;
    if (visiting && no === 'no_item' && action.type === 'craft') {
      const missing = Object.entries(s.rules.recipes[action.recipe]!.in).flatMap(([item, qty]) => {
        const need = qty - c.items.reduce((n, k) => n + (k.item === item ? k.qty : 0), 0);
        return need > 0 ? [some(need, item)] : [];
      });
      if (missing.length) why = 'Need ' + missing.join(' and ');
    }
    out.push({ group, label: label + lawful(action, needs), action, needs, ...(product ? { product } : {}), ...(why ? { why } : {}) });
  };
  const far = (p: Pos) => distance(c.pos, tile(p));
  const nearby = <T extends { pos: Pos }>(xs: Record<Id, T>) => Object.values(xs).filter(x => far(x.pos) <= 6).sort((a, b) => far(a.pos) - far(b.pos));
  const itemName = (i: string) => own(s.rules.items, i)?.name ?? i, some = (n: number, i: string) => n + ' ' + itemName(i).toLowerCase();
  const goods = (b: Bundle): string => [b.item && some(b.qty, b.item), b.coins && coins(b.coins)].filter(Boolean).join(' and ') || 'nothing';
  const takes = (all: Record<string, number>) => { const list = Object.entries(all).map(([i, n]) => some(n, i)); return list.length ? ' · takes ' + list.join(' and ') : ''; };
  const buildings = Object.values(s.buildings).filter(b => distance(c.pos, footprint(s.rules, b)) <= 6);
  const bag = [...new Set(c.items.map(k => k.item))];
  const resources = nearby(s.nodes);
  if (visiting) {
    // The square's action cards work from anywhere. Keep all nearby choices
    // and add the closest stocked public source of each missing resource.
    const shown = new Set(resources.filter(n => n.amount && (!n.ownerId || n.ownerId === id)).map(n => n.kind));
    const nearest = new Map<string, typeof resources[number]>();
    for (const n of Object.values(s.nodes)) {
      if (shown.has(n.kind) || !n.amount || (n.ownerId && n.ownerId !== id)) continue;
      const was = nearest.get(n.kind);
      if (!was || far(n.pos) < far(was.pos)) nearest.set(n.kind, n);
    }
    resources.push(...nearest.values());
  }
  for (const n of resources) {
    const i = s.rules.nodes[n.kind]!.item;
    if (n.tilled) add('here', n.tilled === 'grass' ? `Dig over the ground for a field · ${far(n.pos)} tiles` : `Sow ${itemName(i)} · uses 1 · ${far(n.pos)} tiles`, { type: 'gather', targetId: n.id });
    else add('here', 'Gather ' + itemName(i) + ' · ' + n.amount + ' left · ' + far(n.pos) + ' tiles', { type: 'gather', targetId: n.id });
    if (s.quarries && n.kind === VEIN && n.amount > 0) add('here', 'Break stone out of the vein · ' + far(n.pos) + ' tiles', { type: 'gather', targetId: n.id, stone: true });
  }
  for (const p of nearby(s.piles)) add('here', 'Pick up ' + p.items.map(k => k.qty + ' ' + itemName(k.item)).join(', '), { type: 'gather', targetId: p.id });
  for (const a of nearby(s.creatures)) if (!a.ownerId) { const k = s.rules.species[a.species]!; add('here', (k.fierce ? 'Hunt the ' : 'Befriend ') + k.name, { type: k.fierce ? 'hunt' : 'befriend', targetId: a.id }); }
  const workshops = visiting ? Object.values(s.buildings) : buildings;
  for (const [recipe, r] of Object.entries(s.rules.recipes)) {
    for (const b of r.building ? workshops.filter(b => b.kind === r.building) : [null])
      add('here', 'Make ' + r.qty + ' ' + itemName(r.out) + takes(r.in) + (b ? '' : overFire(s, c, recipe).replace(/^./, ' · $&')), { type: 'craft', recipe, targetId: b?.id ?? null });
  }
  for (const b of buildings) if (b.site && (b.ownerId === id || forAll(b) || b.site.builder === id)) {
    const name = s.rules.buildings[b.kind]!.name.toLowerCase(), lacks = missing(s, b), mine = b.ownerId === id || forAll(b);
    add('here', `Build on at the ${name} · step ${b.site.step + 1} of ${SITE_STEPS}${lacks.length ? ` · still needs ${lacks.map(([i, n]) => some(n, i)).join(' and ')}` : ''}`, { type: 'build', siteId: b.id });
    if (mine && !isBuilder(c)) for (const p of nearby(s.characters)) if (p !== c && isBuilder(p)) add('people', `Ask ${p.name} to build the ${name} · ${coins(fee(s))} a step`, { type: 'build', siteId: b.id, inviteId: p.id });
  }
  const plan = townPlan(s, c);
  if (plan) add('here', `Mark out ${s.rules.buildings[plan.kind]!.name.toLowerCase()} for everyone · ${plan.why}`, plan);
  const next = nextArea(s, c);
  if (next) add('here', `Set ground aside for ${AREA_NAMES[next.use]} · ${next.why} · ${STAKES} wood`, { type: 'build', area: next.use, at: { x: next.x, y: next.y }, w: next.w, h: next.h, why: next.why });
  const road = nextRoad(s, c), going = s.roads?.going;
  if (road) add('here', `Have ${s.buildings[road.to]!.kind === 'market' ? `the ground round the market paved with ${road.tiles.length} stones` : `a road of ${road.tiles.length} stones laid to the ${s.rules.buildings[s.buildings[road.to]!.kind]!.name.toLowerCase()}`} · ${road.why}`, { type: 'build', roadTo: road.to, why: road.why });
  if (stonesWanted(s) > 0) add('here', `${s.roads!.worn ? 'Mend the road' : 'Lay a stone for the road'} · ${stonesWanted(s)} to go · the town pays ${coins(tilePay(s))}`, { type: 'build', pave: true });
  if (going) { const no = going.against.includes(id); add('people', `${no ? 'No longer speak' : 'Speak'} against the road being laid · ${againstRoad(s, going).length} against it`, { type: 'petition', road: true, stance: no ? 'for' : 'against', text: 'Why' }, 'text'); }
  for (const [use, a] of areasOf(s)) { const no = a.against.includes(id); add('people', `${no ? 'No longer speak' : 'Speak'} against the ground for ${AREA_NAMES[use]} · ${opposed(s, a).length} against it`, { type: 'petition', area: use, stance: no ? 'for' : 'against', text: 'Why' }, 'text'); }
  for (const [officeId, o] of Object.entries(s.offices ?? {})) if (s.rules.offices?.[officeId]?.chosenBy === 'vote') for (const p of nearby(s.characters)) if (p !== c)
    add('people', `Put ${p.name} forward as ${s.rules.offices[officeId]!.name}${o.votes[id] === p.id ? ' · your choice now' : ''}`, { type: 'petition', officeId, choiceId: p.id, text: 'Why' }, 'text');
  for (const b of buildings) if (!b.site && b.condition < 100) add('here', 'Repair ' + s.rules.buildings[b.kind]!.name, { type: 'build', repairId: b.id });
  const home = plainHome(s, s.characters[id]!);
  if (home && buildings.includes(home)) add('here', `Furnish your home with ${PIECES[nextPiece(home)]!} · ${madeOf(s, home)}`, { type: 'build', furnishId: home.id, ...(s.ownParts ? { piece: nextPiece(home) } : {}) });
  const more = homeToRaise(s, s.characters[id]!);
  if (more && buildings.includes(more.b)) add('here', `Build on to your home: ${STAGES[more.stage]}, step ${(more.b.works ?? 0) + 1} of ${STAGE_STEPS} · ${stageParts(more.stage)}`, { type: 'build', enlargeId: more.b.id });
  if (fluteRefusal(s, c) === null) add('here', c.flute ? 'Play your flute for three minutes' : 'Carve a flute · 1 wood', { type: 'wait', ticks: TUNE, flute: true });
  if (skittlesRefusal(s, c) === null) add('here', c.skittles ? 'Play skittles for three minutes' : 'Carve skittles · 1 wood', { type: 'wait', ticks: GAME, skittles: true });
  const front = buildings.find(b => b.id === c.homeId); if (front && snowmanRefusal(s, c, front.id) === null) add('here', 'Make a snowman beside your home', { type: 'build', snowmanId: front.id });
  if (front && flowerRefusal(s, c, front.id) === null) add('here', { dig: 'Dig up wild flowers for your home', plant: 'Plant the flowers by your home', water: 'Water the flowers by your home' }[flowerWork(s, c, front)], { type: 'build', flowersId: front.id });
  const own_ = buildings.find(b => b.id === c.homeId); if (own_ && gardenRefusal(s, c, own_.id) === null) add('here', { dig: 'Dig a garden beside your house', sow: 'Sow your garden · 1 berry', tend: 'Tend your garden' }[gardenWork(s, own_)], { type: 'build', gardenId: own_.id });
  for (const p of Object.values(s.proposals)) if (p.to === id && !(p.kind === 'work' && p.coins)) {
    const who = s.characters[p.from]?.name ?? 'someone';
    if (p.place) { const b = own(s.buildings, p.place); if (b) { const gain = gainFrom(s, p) ?? p.give.coins - feeFor(s, id, { type: 'trade', accept: p.id }), taken = p.give.coins - gain; add('people', `Sell ${who} your ${roomName(s, b)} at ${b.pos.x}, ${b.pos.y} for ${coins(p.give.coins)}${taken > 0 ? ` · the laws take ${taken} for it · you end up with ${gain === 0 ? 'as much as before' : `${coins(Math.abs(gain))} ${gain < 0 ? 'less' : 'more'}`}` : ''}`, { type: 'trade', accept: p.id, atLeast: gain }, 'sure'); } continue; }
    if (p.kind === 'work' && isNewLand(s) && actionError(s, id, { type: 'trade', accept: p.id }) === 'bad_target') continue;
    add('people', p.kind === 'work' ? 'Hire ' + who + ' for ' + coins(p.want.coins) : 'Accept from ' + who + ' · receive ' + goods(p.give) + ', pay ' + goods(p.want), { type: 'trade', accept: p.id });
  }
  const job = hired(s, id);
  if (job) add('people', 'Finish hired work', { type: 'work_for', employerId: job.to, wage: job.coins });
  for (const p of nearby(s.characters)) if (p !== c && !(visiting && p.lodged)) {
    const targetId = p.id;
    for (const b of Object.values(s.buildings)) if (b.ownerId === p.id && isIdle(s, b)) add('people', `Offer ${p.name} ${coins(worthOf(s, b))} for the ${roomName(s, b)} they no longer use`, { type: 'trade', buildingId: b.id, coins: worthOf(s, b) });
    add('people', 'Talk to ' + p.name, { type: 'talk', targetId, text: 'Hello' }, 'text');
    add('people', 'Trade with ' + p.name, { type: 'trade', targetId, give: { item: null, qty: 0, coins: 0 }, want: { item: null, qty: 0, coins: 1 } }, 'trade');
    for (const item of bag) add('people', 'Give ' + itemName(item) + ' to ' + p.name, { type: 'give', targetId, item, qty: 1 }, 'qty');
    if (!job) add('people', 'Ask ' + p.name + ' for work', { type: 'work_for', employerId: targetId, wage: 1 }, 'wage');
  }
  for (const item of bag) {
    const r = own(s.rules.items, item);
    if (r?.feeds || r?.heals) add('bag', (r.feeds ? 'Eat ' : 'Use ') + r.name, { type: 'eat', item });
  }
  const board = Object.values(s.buildings).find(b => b.kind === 'market' && !b.site), mine = shopFor(s, c), nearBy = (b: Building): boolean => distance(c.pos, footprint(s.rules, b)) <= 1;
  /** Which numbers of it they may take now, where the law does not let them take any. */
  const lotsOf = (o: Offer): number[] | undefined => { if (unrestricted(s, 'take_offer')) return undefined; const all = Array.from({ length: Math.min(o.qty, 100) }, (_, i) => i + 1), may = all.filter(qty => actionError(s, id, { type: 'take_offer', offerId: o.id, qty }) === null); return may.length < all.length ? may : undefined; };
  const offer = (o: Offer): void => { const lots = lotsOf(o), at = out.length; put(o, lots); const x = out[at]; if (x && lots?.length) x.lots = lots; };
  const put = (o: Offer, lots?: number[]): void => { if (o.side === 'kept') { if (o.by === id) add('market', 'Take the ' + o.qty + ' ' + itemName(o.item) + (o.gift ? ' the town paid for' : ' you ordered'), { type: 'take_offer', offerId: o.id, qty: lots?.at(-1) ?? o.qty }, lots?.length ? 'qty' : undefined); return; } add('market', (o.by === id ? 'Take back ' : o.side === 'sell' ? 'Buy ' : 'Sell ') + itemName(o.item) + ' · ' + coins(o.unitPrice) + ' each · ' + o.qty + ' left' + (isOpen(s, o, c) ? '' : ' · nobody is here to sell it'), { type: 'take_offer', offerId: o.id, qty: lots?.[0] ?? 1 }, 'qty'); };
  // The town paid for it: from anywhere they can set out for that very counter, and the way costs nothing.
  for (const o of Object.values(s.offers)) if (o.side === 'kept' && o.gift && o.by === id) {
    const b = shopOf(s, o, c), who = b && b.kind !== 'market' && own(s.characters, b.ownerId)?.name; if (b && !nearBy(b)) add('market', `Fetch the ${o.qty} ${itemName(o.item)} the town paid for, at the ${roomName(s, b)}${who ? ` of ${who}` : ''}`, { type: 'take_offer', offerId: o.id, qty: o.qty });
  }
  // In a shop, what is sold there.
  for (const o of Object.values(s.offers)) { const b = shopOf(s, o, c); if (b && b !== board && nearBy(b)) offer(o); }
  for (const b of new Set([mine, board])) if (b && isNewLand(s) && nearBy(b) && !keeperOf(s, b)) add('market', b === board ? 'Keep the stall for four minutes, for a share of what is sold' : 'Keep your shop for four minutes', { type: 'wait', ticks: 1200, shopId: b.id });
  if (mine && mine !== board && nearBy(mine)) for (const item of bag) { const price = Math.max(1, Math.round(recentPrice(s, item) ?? own(FIRST_PRICE, item) ?? 1)); add('market', 'Offer to sell ' + itemName(item) + ' here', { type: 'post_offer', item, side: 'sell', qty: 1, unitPrice: price }, 'price'); }
  if (board && distance(c.pos, footprint(s.rules, board)) > 1) {
    const r = footprint(s.rules, board);
    const edges: Pos[] = [];
    for (let y = r.y - 1; y <= r.y + r.h; y++) for (let x = r.x - 1; x <= r.x + r.w; x++)
      if (distance({ x, y }, r) === 1 && isWalkable(s, { x, y })) edges.push({ x, y });
    const to = edges.sort((a, b) => far(a) - far(b))[0];
    const waits = Object.values(s.offers).filter(o => o.side === 'kept' && !o.gift && o.by === id && (shopOf(s, o, c) ?? board) === board), n = waits.reduce((sum, o) => sum + o.qty, 0);
    if (to) add('market', 'Walk to the market' + (n > 0 ? ', where ' + waits.map(o => some(o.qty, o.item)).join(' and ') + (n > 1 ? ' wait' : ' waits') + ' for you' : ''), { type: 'move', to });
  } else if (board) {
    for (const o of Object.values(s.offers)) if ((shopOf(s, o, c) ?? board) === board) offer(o);
    if (!isNewLand(s) || usable(s, board)) for (const side of ['sell', 'buy'] as const) for (const item of side === 'sell' ? (mine === board ? bag : []) : Object.keys(s.rules.items)) {
      const lately = recentPrice(s, item), price = Math.max(1, Math.round(lately ?? own(FIRST_PRICE, item) ?? 1));
      add('market', (side === 'sell' ? 'Offer to sell ' : 'Offer to buy ') + itemName(item) + (lately === null ? '' : ' · sold lately for about ' + coins(price)),
        { type: 'post_offer', item, side, qty: 1, unitPrice: side === 'buy' ? Math.max(1, Math.min(price, c.coins)) : price }, 'price');
    }
  }
  add('bag', 'Sleep', { type: 'sleep' });
  add('bag', 'Wait 10 seconds', { type: 'wait', ticks: 50 });
  add('town', 'Work for the town', { type: 'work_for', employerId: 'treasury', wage: 1 });
  for (const l of Object.values(s.laws)) for (const stance of ['for', 'against'] as const)
    add('town', 'Petition ' + stance + ' ' + l.title, { type: 'petition', lawId: l.id, stance, text: 'My view' }, 'text');
  for (const [kind, b] of Object.entries(s.rules.buildings)) {
    const why = isNewLand(s) ? causeFor(s, c, kind) : undefined;
    // On new land only what something calls for is offered.
    if (why === null) continue;
    const a = { type: 'build' as const, kind, at: { ...c.pos }, ...(isNewLand(s) ? { why: why ?? 'I would like the town to have one' } : {}) };
    let dear: Pos | undefined;
    // Suggest the nearest valid footprint. The builder can adjust it before submitting.
    search: for (let d = 0; d <= 6; d++) for (let dx = -d; dx <= d; dx++) for (const dy of [d - Math.abs(dx), Math.abs(dx) - d]) {
      a.at = { x: c.pos.x + dx, y: c.pos.y + dy };
      const no = actionError(s, id, a); if (no !== 'bad_target' && !(no === 'no_coins' && steps !== 0)) break search;
      // One that cannot be walked to is taken only if there is no other.
      if (no === 'no_coins') dear ??= { ...a.at };
      if (d === 6 && dx === 6 && dear) { a.at = dear; break search; }
    }
    add('town', 'Build ' + b.name + takes(b.cost) + (why ? ' · ' + why : ''), a, 'site');
  }
  return out;
}
