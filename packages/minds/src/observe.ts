import { AREA_NAMES, TICKS_PER_DAY, TICKS_PER_HOUR, dayOf, hourOf, isNight, own, piecesOf, type Action, type Building, type Character, type Id, type Law, type Offer, type Proposal, type Pos, type ResourceNode, type RuleChange, type Weather, type WorldState } from '@metaville/shared';
import { BUILDS_ON, STAGES, STAGE_STEPS, homeWish, stageLacks, stageParts, overFire, isOpen, shopOf, unkept, gainFrom, idleRooms, worthOf, A_PILE, CURES, yieldOf, lacksFuel, stepTicks, builderOf, inTown, huntsForLife, mostOf, refuge, beastBy, SITE_STEPS, has, isNewLand, LARGEST, SMALLEST, STAKES, areasOf, belongsIn, homeOn, choosing, fee, forAll, nextArea, againstRoad, canPay, nextRoad, stonesWanted, tilePay, officeWith, opposed, isBuilder, missing, placeFor, reasonToBuild, tally, townPlan, townSite, siteOf, siteRefusal, actionError, mayGo, countItem, distance, explain, mayUse, lacking as partsFor, madeOf, goodsText as goods, HANDY, hired, PIECES, wantsPiece, USEFUL_PIECES, nextPiece, PLENTY, holderOf, makerOf, recentPrice, tile, trained, usable, fierceness, sickbedFor } from '@metaville/sim';
import type { Memory } from './budget';
import { tried } from './sense';

export type Recall = { handover?: string; days: Memory[]; notes: Memory[]; recent: string[]; /** Coins and goods handed over for nothing back, within a day. */ paid?: string[] };

const SIGHT = 12;
const PEOPLE = 12, SELL = 12, BUY = 6, NOTES = 8, PLACES = 16, PILES = 5, CREATURES = 3, EACH = 2, REQUESTS = 6, SITES = 4;

/** Someone's words, made safe to put between quotation marks: one line, and no way out of the quotation. */
export const quoted = (text: string, max = 200): string => oneLine(text.replace(/["“”„«»`]/g, "'"), max);
/** On one line, and cut between characters. Half of one could make DeepSeek refuse the whole prompt. */
export const oneLine = (text: string, max: number): string =>
  text.replace(/\p{Cs}/gu, '').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\s]+/gu, ' ').trim().slice(0, max).replace(/\p{Cs}$/u, '').trim();
const nameOf = (s: WorldState, id: Id): string => { const c = own(s.characters, id); return c ? quoted(c.name, 30) : 'someone who left'; };
const feeling = (n: number): string => (n >= 30 ? 'a friend' : n >= 8 ? 'you like them' : n <= -30 ? 'an enemy' : n <= -8 ? 'you dislike them' : '');
const level = (n: number, low: string, mid: string): string => `${Math.round(n)}/100${n < 25 ? ` (${low})` : n < 50 ? ` (${mid})` : ''}`;
const section = (title: string, lines: (string | null | undefined | false)[]): string => {
  const has = lines.filter(Boolean);
  return has.length > 0 ? `## ${title}\n${has.join('\n')}` : '';
};

/** Everything a character can tell from where they stand, with the ids they need to act on it. */
export function observe(s: WorldState, id: Id, recall: Recall): string {
  const me = s.characters[id]!, far = (p: Pos): number => distance(p, tile(me.pos));
  const near = <T extends { pos: Pos }>(xs: Record<Id, T>): T[] => Object.values(xs).sort((a, b) => far(a.pos) - far(b.pos));
  const land = near(s.nodes), byKind = new Map<string, ResourceNode[]>(); for (const n of land) { const of = byKind.get(n.kind); if (of) of.push(n); else byKind.set(n.kind, [n]); }
  const have = (item: string): number => countItem(s, holderOf(me), item);
  const people = near(s.characters).filter(c => c.id !== id), here = people.filter(c => far(c.pos) <= SIGHT).slice(0, PEOPLE);
  const h = hourOf(s.tick);

  const seen = new Set(here.map(c => c.id)), rank = (m: Memory): number => (seen.has(m.about ?? '') ? 0 : 1);
  const notes = recall.notes.filter(m => own(s.characters, m.about)).sort((a, b) => rank(a) - rank(b) || b.tick - a.tick).slice(0, NOTES);

  const items = [...new Set(me.items.map(k => k.item))].map(i => `${have(i)} ${i}`).join(', ');
  const home = own(s.buildings, me.homeId), job = hired(s, id);
  const mine = Object.values(s.buildings).filter(b => b.ownerId === id && !b.site && (b !== home || b.condition < 60));
  const fields = Object.values(s.nodes).filter(n => n.ownerId === id);

  return [
    section('Your own recent decisions', [recall.handover && 'You may comment on this memory: "' + quoted(recall.handover, 600) + '"']),
    section('What you remember', [...recall.days.map(m => `Day ${dayOf(m.tick)}: ${quoted(m.text, 400)}`), ...notes.map(m => `About ${nameOf(s, m.about!)}: ${quoted(m.text, 160)}`)]),
    section('What just happened', recall.recent),
    section('Already paid or given, with nothing owed back for it', recall.paid ?? []),
    section('Coming laws', Object.values(s.laws).map(l => comingLaw(s, l, id))),
    section('You now', [
      `Day ${dayOf(s.tick)}, ${String(h).padStart(2, '0')}:00${isNight(s.tick) ? ', night, when most people sleep' : h >= 17 && has(s, 'inn') ? ', evening: people meet at the inn until 21:00' : ''}. It is ${s.season}, ${WEATHER[s.weather.kind]}.`,
      ...Object.values(s.disasters).map(d => `A ${d.kind} is coming ${inTime(d.strikesTick - s.tick)}.`),
      `Food ${level(me.needs.fed, 'very hungry', 'hungry')}, energy ${level(me.needs.energy, 'exhausted', 'tired')}, health ${level(me.needs.health, 'in danger', 'unwell')}.`,
      `You have ${me.coins} coins and carry ${items || 'nothing'}.`,
      me.illUntil !== undefined && `You have a cold, which will pass ${inTime(me.illUntil - s.tick)}.${curable(s) ? ' Medicine cures it at once.' : ''}${remedy(s, me)}`,
      me.hurtUntil !== undefined && `A beast wounded you. The wound will close ${inTime(me.hurtUntil - s.tick)}.${curable(s) ? ' Medicine heals it at once.' : ''}${me.illUntil === undefined ? remedy(s, me) : ''}`,
      getClear(s, me),
      h >= 12 && h < 21 && lacksFuel(s, me) && 'You have no wood for the fire tonight: a cold home brings colds.',
      me.job === 'hunter' && s.rules.actions.hunt.enabled && huntsForLife(s, me) && 'Hunting is dangerous now: another wound could make you collapse. Heal first.',
      me.job === 'hunter' && s.rules.actions.hunt.enabled && !Object.values(s.creatures).some(a => a.ownerId === null && fierceness(s, a) > 0) && 'No beast is left in the wild. A few come back each dawn: do something else until then.',
      sickbedFor(s, me) && s.rules.actions.sleep.enabled && 'The bed at the healing house is free and costs nothing: sleep, and it passes three times as fast.',
      home && `Home: your ${home.kind} ${home.id}, at x ${home.pos.x}, y ${home.pos.y}, ${far(home.pos)} tiles away. You stand at x ${me.pos.x}, y ${me.pos.y}.${furnished(home)}`,
      (mine.length > 0 || fields.length > 0) && `You own ${[...mine.map(b => `${kindName(b.kind)} ${b.id}${b.condition < 60 ? ` (condition ${Math.round(b.condition)}, repair it)` : ''}`), ...fields.map(n => `${n.kind} ${n.id} (${n.tilled ? `not sown: gather it to ${n.tilled === 'grass' ? 'dig, then once more to ' : ''}sow 1 ${s.rules.nodes[n.kind]!.item}` : `${n.amount} left`}${!n.tilled && yieldOf(s, n) < 1 ? ', grows slowly: farming is learned beside a farmer' : ''})`)].slice(0, 12).join(', ')}.`,
      job && `You are hired by ${nameOf(s, job.to)} for ${job.coins} coins, paid when the work is done: {"type":"work_for","employerId":"${job.to}","wage":${job.coins}}`,
      unsold(s, me),
      heaped(s, me),
      stocked(s, me),
      ...worth(s, me),
      ...lacking(s, me),
      properFood(s, me),
      handyTool(s, me),
      nicerHome(s, me),
      me.lastError && `Your last action failed: ${explain(me.lastError)}`,
    ]),
    section('Waiting for your answer', Object.values(s.proposals).filter(p => p.to === id && !(p.kind === 'work' && p.coins > 0)).slice(0, REQUESTS).map(p => {
      const goodsShort = p.want.item ? Math.max(0, p.want.qty - have(p.want.item)) : 0, coinsShort = Math.max(0, p.want.coins - me.coins);
      const accept = goodsShort + coinsShort > 0 ? `You cannot accept: you are short of ${goods({ item: goodsShort ? p.want.item : null, qty: goodsShort, coins: coinsShort })}.` : `Accept: {"type":"trade","accept":"${p.id}"}`;
      if (p.place) return `${nameOf(s, p.from)} (${p.from}) offers ${p.give.coins} coins for your ${kindName(own(s.buildings, p.place)?.kind ?? 'building')} (${p.place}). It would be theirs from then on.${sellingCosts(s, p)} ${accept}`;
      return p.kind === 'work' ? `${nameOf(s, p.from)} (${p.from}) wants to work for you for ${p.want.coins} coins. ${accept}`
        : empty(p.give) ? `${nameOf(s, p.from)} (${p.from}) asks you for ${goods(p.want)} and gives nothing for it. ${accept}` : `${nameOf(s, p.from)} (${p.from}) offers ${goods(p.give)} for your ${goods(p.want)}. ${accept}`;
    })),
    section('Waiting for their answer', Object.values(s.proposals).filter(p => p.kind === 'trade' && p.from === id).slice(0, REQUESTS).map(p =>
      p.place ? `You offered ${nameOf(s, p.to)} (${p.to}) ${p.give.coins} coins for the ${kindName(own(s.buildings, p.place)?.kind ?? 'building')} (${p.place}). They are set aside until they answer, and come back ${inTime(p.expiresTick - s.tick)} if they do not.` : empty(p.give) ? `You asked ${nameOf(s, p.to)} (${p.to}) for ${goods(p.want)} and offered nothing for it.` : `You offered ${nameOf(s, p.to)} (${p.to}) ${goods(p.give)} for ${goods(p.want)}. It is set aside until they answer, and comes back ${inTime(p.expiresTick - s.tick)} if they do not.`)),
    section('People near you', here.map(c => [`${nameOf(s, c.id)} (${c.id}), ${quoted(c.job, 30)}, ${far(c.pos)} tiles away`, c.status !== 'awake' && c.status, c.illUntil !== undefined && 'has a cold', c.hurtUntil !== undefined && 'wounded', feeling(own(me.relationships, c.id) ?? 0)].filter(Boolean).join(', '))),
    section('Others in town', [people.filter(c => !seen.has(c.id)).slice(0, 24).map(c => `${nameOf(s, c.id)} (${c.id}${c.status === 'asleep' ? ', asleep' : ''})`).join(', ')]),
    section('How people are', [inNeed(s, id)]),
    section('Places in town', Object.values(s.buildings).filter(b => b.kind !== 'house' && b.kind !== 'hut' && !b.site).slice(0, PLACES).map(b => `${placeName(s, b.id, id)} (${b.id}), at x ${b.pos.x}, y ${b.pos.y}, ${far(b.pos)} tiles${barred(s, me, b) ? `, for ${nameOf(s, b.ownerId!)} only` : ''}`)),
    offices(s, me),
    planning(s, me),
    building(s, me),
    market(s, me),
    section('Within reach', [
      ...Object.keys(s.rules.nodes).flatMap(kind => safeFirst(s, (byKind.get(kind) ?? []).filter(n => n.amount > 0 && !actionError(s, id, { type: 'gather', targetId: n.id }))).slice(0, EACH)
        .map(n => ({ n, need: s.rules.nodes[kind]!.tool })).filter(x => !x.need || have(x.need) > 0)
        .map(({ n }) => `${n.kind} ${n.id}: ${n.amount} ${s.rules.nodes[kind]!.item}, ${far(n.pos)} tiles${beside(s, n.pos)}`)),
      quarry(s, id, have('tool') > 0, byKind, far),
      ...near(s.piles).slice(0, PILES).map(p => `Left on the ground, ${p.id}: ${p.items.map(k => `${k.qty} ${k.item}`).slice(0, 5).join(', ')}, ${far(p.pos)} tiles`),
      ...near(s.creatures).filter(a => a.ownerId === null && !fierceness(s, a) && !Object.values(s.creatures).some(x => x.ownerId === id) && have(own(s.rules.species, a.species)?.eats ?? '') > 0).slice(0, CREATURES).map(a => `Wild ${a.species} ${a.id}, ${far(a.pos)} tiles`),
      ...near(s.creatures).filter(a => a.ownerId === null && fierceness(s, a) > 0 && (me.job === 'hunter' || far(a.pos) <= CLOSE)).slice(0, EACH).map(a => `Beast: ${a.species} ${a.id}, ${far(a.pos)} tiles${far(a.pos) <= CLOSE ? ', dangerously close' : ''}`),
    ]),
    section('You can make now', Object.entries(s.rules.recipes).filter(([, r]) => Object.entries(r.in).every(([i, n]) => have(i) >= n) && !plenty(s, me, r.out)).flatMap(([name, r]) => {
      const over = r.building ? '' : overFire(s, me, name);
      if (!r.building) return actionError(s, id, { type: 'craft', recipe: name, targetId: null }) ? [] : [`${name}${over && ` (${over})`}: {"type":"craft","recipe":"${name}","targetId":null}`];
      const b = near(s.buildings).find(x => x.kind === r.building && usable(s, x) && !actionError(s, id, { type: 'craft', recipe: name, targetId: x.id }));
      return b ? [`${name}${slower(s, me, name)}: {"type":"craft","recipe":"${name}","targetId":"${b.id}"}`] : [];
    })),
    townWork(s),
  ].filter(Boolean).join('\n\n');
}

/** Isolde was wounded seven times in a day: always told of the nearest ore, and never that a beast lay beside it. */
const safeFirst = (s: WorldState, nodes: ResourceNode[]): ResourceNode[] => [...nodes.filter(n => !beastBy(s, n.pos)), ...nodes.filter(n => beastBy(s, n.pos))];
/** Where stone can be broken out, told only while no rock within sight has any for them. */
function quarry(s: WorldState, id: Id, tool: boolean, byKind: ReadonlyMap<string, ResourceNode[]>, far: (p: Pos) => number): string | false {
  if (!s.quarries || !tool || (byKind.get('rock') ?? []).some(n => n.amount > 0 && far(n.pos) <= SIGHT && !actionError(s, id, { type: 'gather', targetId: n.id }))) return false;
  const veins = byKind.get('ore_vein') ?? [], may = (n: ResourceNode): boolean => !actionError(s, id, { type: 'gather', targetId: n.id, stone: true }), n = veins.find(x => !beastBy(s, x.pos) && may(x)) ?? veins.find(may);
  return !!n && `No rock near you has stone for you. It can be broken out of the vein ${far(n.pos)} tiles away${beside(s, n.pos)}: {"type":"gather","targetId":"${n.id}","stone":true}`;
}
const beside = (s: WorldState, p: Pos): string => { const a = beastBy(s, p); return a ? `, but a ${kindName(a.species)} is beside it` : ''; };
/** Who decides for everyone, if the laws let anybody, and what this one can do about it. */
function offices(s: WorldState, me: Character): string {
  return section('Who decides for the town', Object.entries(s.offices ?? {}).flatMap(([k, o]) => {
    const r = own(s.rules.offices, k); if (!r) return [];
    const mine = o.holders.includes(me.id), names = o.holders.map(id => nameOf(s, id)).join(' and '), title = quoted(r.name, 40), votes = tally(s, o).slice(0, 4), my = own(o.votes, me.id);
    const now = o.holders.length === 0 ? 'Nobody holds it.' : `${mine && o.holders.length === 1 ? 'You' : names} ${mine && o.holders.length === 1 ? 'hold' : o.holders.length > 1 ? 'hold' : 'holds'} it.`, plan = mine ? townPlan(s, me) : null, site = townSite(s);
    const vote = r.chosenBy === 'vote' && s.rules.actions.petition.enabled && `${choosing(s, o) ? `The votes are counted ${inTime(o.until - s.tick)}.` : 'More than half of the town together can put somebody else there at any time.'} So far: ${votes.map(([id, n]) => `${n} for ${nameOf(s, id)}`).join(', ') || 'no votes'}. ${my ? `You are for ${nameOf(s, my)}.` : `Say whom you want, for a true reason of your own, never yourself: {"type":"petition","officeId":"${k}","choiceId":"c4","text":"why"}`}`;
    return [`${title}${r.about ? `, "${quoted(r.about, 160)}"` : ''}: ${now}${vote ? ` ${vote}` : ''}`,
      mine && r.powers.includes('build') && `You are the ${title}: you may have one thing at a time built that belongs to everyone, and the town pays the builder.${site ? ` The ${kindName(site.kind)} is being built now.` : plan ? ` People lack a ${kindName(plan.kind)}: ${plan.why}. Mark out the ground, there or elsewhere: ${JSON.stringify(plan)}` : ' Nothing is lacking badly enough now.'}`];
  }));
}
/** What ground is meant for, and what this one can say or do about it. */
function planning(s: WorldState, me: Character): string {
  const may = officeWith(s, me.id, 'plan') !== undefined, all = areasOf(s), g = s.roads?.going; if (!may && all.length === 0 && !s.roads) return '';
  // Shown how to object only where there is something to object to: small models copy whatever example they see.
  const touched = homeOn(s, me), about = [touched, ...all.filter(([, a]) => opposed(s, a).length > 0).map(([u]) => u)].find(u => u && !s.plan!.areas[u]!.against.includes(me.id));
  const pace = stepTicks(s), next = may ? nextArea(s, me) : null, road = may ? nextRoad(s, me) : null, petition = s.rules.actions.petition.enabled, wood = me.items.reduce((n, k) => n + (k.item === 'wood' ? k.qty : 0), 0);
  return section('Ground set aside', [
    ...all.map(([use, a]) => `For ${AREA_NAMES[use]}: x ${a.x} to ${a.x + a.w - 1}, y ${a.y} to ${a.y + a.h - 1}, set aside because ${a.why}. ${use === 'farms' ? 'Nothing may be built there.' : `Of the known kinds only ${belongsIn(s, use).map(kindName).join(' and ')} may be built there; so may new kinds.`} What stands there already may stay and be repaired.${a.against.length > 0 ? ` ${opposed(s, a).length} ${opposed(s, a).length === 1 ? 'speaks' : 'speak'} against it${a.against.includes(me.id) ? ', you among them' : ''}.` : ''}`),
    all.length > 0 && 'Outside of it anybody builds where they like.',
    touched && `Your home stands on the ground for ${AREA_NAMES[touched]}: it may stay, but you could not build a new one there.`,
    about && petition && `If more than half of the town speaks against it, that ground is free again. Only for a true reason of your own: {"type":"petition","area":"${about}","stance":"against","text":"why"}`,
    s.roads && s.roads.laid.length > 0 && pace.on < pace.off && `A step takes ${pace.on} ticks on the paved roads and ${pace.off} elsewhere.`,
    g && `${own(s.buildings, g.to)?.kind === 'market' ? 'The ground round the market is being paved' : `A road is being laid from the market towards the ${kindName(own(s.buildings, g.to)?.kind ?? 'house')}`}, because ${g.why}: ${g.tiles.length} of ${g.of} stones to go.${againstRoad(s, g).length > 0 ? ` ${againstRoad(s, g).length} against it.` : ''}`,
    s.roads?.worn && `${s.roads.worn.length} stones of the roads have worked loose and are to be laid again.`,
    stonesWanted(s) > 0 && (canPay(s) ? `The town pays anybody ${tilePay(s)} coins for each stone brought and laid: {"type":"build","pave":true}` : 'The town has no money for stones now.'),
    road && `${s.buildings[road.to]!.kind === 'market' ? `The market needs firm ground: ${road.why}. You may have ${road.tiles.length} stones laid round it` : `People need a road: ${road.why}. You may have ${road.tiles.length} stones laid from the market towards the ${kindName(s.buildings[road.to]!.kind)}`}, at ${tilePay(s)} coins each from the town's money: ${JSON.stringify({ type: 'build', roadTo: road.to, why: road.why })}`,
    may && `You may set ground aside for one use each: square, homes, works or farms, ${SMALLEST} to ${LARGEST} tiles a side.${Object.values(s.buildings).some(b => b.kind === 'market') ? ' A square has to hold the market and at least half of the free ground right beside it.' : ''} It takes ${STAKES} wood for the posts${wood < STAKES ? `, and you have ${wood}` : ''}.${next ? ` Called for now: ${AREA_NAMES[next.use]}, because ${next.why}. There or elsewhere: ${JSON.stringify({ type: 'build', area: next.use, at: { x: next.x, y: next.y }, w: next.w, h: next.h, why: next.why })}` : ' Nothing more is called for now.'}`,
  ]);
}
/** What somebody has a reason to build, and how far along what they have to do with is. */
function building(s: WorldState, me: Character): string {
  if (!s.rules.actions.build.enabled) return '';
  const lines: string[] = [], wage = fee(s), write = (a: object): string => JSON.stringify({ type: 'build', ...a });
  const reason = siteOf(s, me) ? null : reasonToBuild(s, me), at = reason && placeFor(s, me, reason.kind);
  if (reason && at) lines.push(`You have a reason to build ${aKind(reason.kind)}: ${reason.why}. It takes ${list(Object.entries(s.rules.buildings[reason.kind]!.cost))}, which can come later. Mark out the ground: ${write({ kind: reason.kind, at, why: reason.why })}`);
  const free = reason && idleRooms(s, me, reason.kind)[0]; if (free && me.coins > 0) lines.push(`${nameOf(s, free.ownerId!)} no longer uses theirs (${free.id}) and may sell it: ${JSON.stringify({ type: 'trade', buildingId: free.id, coins: Math.min(me.coins, worthOf(s, free)) })}`);
  const sites = Object.values(s.buildings).filter(b => b.site && (b.ownerId === me.id || forAll(b) || b.site.builder === me.id)).slice(0, SITES);
  for (const b of sites) {
    const { step, builder } = b.site!, lacks = missing(s, b), no = siteRefusal(s, b, me), guest = builderOf(s, b), its = b.ownerId === me.id ? `Your ${kindName(b.kind)}` : forAll(b) || !b.ownerId ? `The ${kindName(b.kind)}` : `${nameOf(s, b.ownerId)}'s ${kindName(b.kind)}`;
    const next = !no ? `Go on with it: ${write({ siteId: b.id })}`
      : no === 'no_item' ? (builder === me.id ? 'Wait until it is there.' : 'Bring some of that.')
      : no === 'no_coins' ? `${forAll(b) ? 'The town' : nameOf(s, b.ownerId!)} cannot pay you now.`
      : guest && b.ownerId === me.id && me.coins < wage ? `${nameOf(s, guest.id)} is to build it. You cannot pay them: each step costs ${wage} coins and you have ${me.coins}. Earn some first.`
      : guest ? `${nameOf(s, guest.id)} is to build it. Stay beside it while they work, and you learn to build.` : askBuilder(s, me, b, write);
    lines.push(`${its} (${b.id}): ${step} of ${SITE_STEPS} steps done.${lacks.length > 0 ? ` It still needs ${list(lacks)}.${b.ownerId === me.id ? buyIt(s, me, lacks) : ''}` : ' Everything for it is there.'}${builder === me.id && b.ownerId !== me.id ? ` ${forAll(b) ? 'The town' : nameOf(s, b.ownerId!)} asked you to build it, for ${wage} coins a step.` : ''} ${next}`);
  }
  return section('Building', lines);
}
/** Who sells what a building still lacks, or how to ask for it. A healing house stood still for eighteen hours for want of five planks, with fourteen on sale and its owner rich. */
function buyIt(s: WorldState, me: Character, lacks: [string, number][]): string {
  const [item, n] = lacks.find(([i, k]) => countItem(s, { kind: 'character', id: me.id }, i) < k) ?? []; if (item === undefined || n === undefined) return '';
  const short = n - countItem(s, { kind: 'character', id: me.id }, item), can = (a: Action): boolean => actionError(s, me.id, a) === null;
  const all = Object.values(s.offers).filter(o => o.item === item), sold = all.filter(o => o.side === 'sell' && o.by !== me.id).sort((a, b) => a.unitPrice - b.unitPrice);
  for (const o of sold) { const some = (qty: number): Action => ({ type: 'take_offer', offerId: o.id, qty }), qty = mostOf(s, me, Math.min(short, o.qty), some), a: Action = { type: 'take_offer', offerId: o.id, qty }; if (a.qty > 0 && can(a)) return ` ${nameOf(s, o.by)} sells ${item} for ${o.unitPrice}: ${JSON.stringify(a)}`; }
  if (sold.length > 0 || all.some(o => o.by === me.id)) return '';
  const unitPrice = Math.max(1, Math.round(recentPrice(s, item) ?? UNKNOWN_PRICE)), bid = (qty: number): Action => ({ type: 'post_offer', side: 'buy', item, qty, unitPrice }), qty = mostOf(s, me, short, bid), a = bid(qty);
  return qty > 0 && can(a) ? ` Nobody sells ${item}. Ask for it: ${JSON.stringify(a)}` : '';
}
/** What to begin with for something never sold here. */
const UNKNOWN_PRICE = 3;
const list = (all: [string, number][]): string => all.map(([i, n]) => `${n} ${i}`).join(' and ');
/** For who has all the materials and does not know how. */
function askBuilder(s: WorldState, me: Character, b: Building, write: (a: object) => string): string {
  const who = Object.values(s.characters).filter(c => c.id !== me.id && isBuilder(c) && c.status === 'awake').sort((x, y) => distance(tile(x.pos), tile(me.pos)) - distance(tile(y.pos), tile(me.pos))).slice(0, EACH);
  return `You have not learned to build. ${who.length === 0 ? 'Nobody who can is awake.' : `${who.map(c => `${nameOf(s, c.id)} (${c.id})`).join(' and ')} can. Ask, for ${fee(s)} coins a step${forAll(b) ? ', which the town pays' : ''}: ${write({ siteId: b.id, inviteId: who[0]!.id })}`}`;
}

/** What something goes for now: the cheapest on the market, or else what it sold for lately. */
function going(s: WorldState, item: string): number | null {
  const asked = Object.values(s.offers).filter(o => o.side === 'sell' && o.item === item).map(o => o.unitPrice);
  return asked.length > 0 ? Math.min(...asked) : recentPrice(s, item);
}
const TRADES: Record<string, string[]> = { miller: ['flour'], baker: ['bread', 'pie'], cook: ['meal'], carpenter: ['plank', 'tool'], healer: ['medicine'] };
/** Whether their trade pays at today's prices. People made flour at a loss for days because nobody did this sum. */
function worth(s: WorldState, me: Character): string[] {
  return (own(TRADES, me.job) ?? []).flatMap(name => {
    const r = own(s.rules.recipes, name), price = r && going(s, r.out);
    if (!r || price === null || price === undefined) return [];
    let cost = 0;
    for (const [item, n] of Object.entries(r.in)) { const each = going(s, item); if (each === null) return []; cost += each * n; }
    const whole = (n: number): number => Math.round(n * 10) / 10, gain = whole(price * r.qty - cost);
    return [`To make ${r.qty} ${r.out} takes ${Object.entries(r.in).map(([i, n]) => `${n} ${i}`).join(' and ')}, worth about ${whole(cost)} coins. It sells for about ${whole(price * r.qty)}: ${gain > 0 ? `you earn ${gain} on each.` : gain === 0 ? 'you earn nothing.' : `you lose ${-gain} on each. Ask more for it, pay less, or gather what it takes yourself.`}`];
  });
}
/** Whether somebody else's workshop is closed to them. One baker set out for the miller's mill twenty times in a morning. */
export function barred(s: WorldState, me: Character, b: Building): boolean {
  if (mayUse(s, me.id, b.id)) return false;
  const recipe = Object.keys(s.rules.recipes).find(r => s.rules.recipes[r]!.building === b.kind);
  return recipe !== undefined && actionError(s, me.id, { type: 'craft', recipe, targetId: b.id }) === 'not_allowed';
}
/** Whether they could do something with it but sell it on. A healer spent half of all they had on wood that only the carpenter can saw. */
function useful(s: WorldState, me: Character, item: string): boolean {
  const i = own(s.rules.items, item);
  if (!i || i.feeds > 0 || i.heals > 0 || item === HANDY || Object.values(s.rules.nodes).some(n => n.tool === item)) return true;
  if (Object.values(s.rules.buildings).some(b => Object.hasOwn(b.cost, item))) return true;
  return Object.values(s.rules.recipes).some(r => Object.hasOwn(r.in, item) && (!r.building || Object.values(s.buildings).some(b => b.kind === r.building && usable(s, b) && !barred(s, me, b))));
}
/** The kind of workshop a recipe takes when none stands and it cannot be made by hand either. Halden meant to brew medicine for a whole day in a town without a healing house. */
export function nowhereToMake(s: WorldState, recipe: string): string | null {
  const r = own(s.rules.recipes, recipe);
  return !r?.building || Object.values(s.buildings).some(b => b.kind === r.building && usable(s, b)) ? null : r.building;
}
/** What nobody has, and nobody can gather, hunt or make as things are. A third of all proposals asked for medicine in a town without any. */
export function nowhereToHave(s: WorldState, item: string, me: Character): boolean {
  if (inTown(s, item) > 0 || heldOut(s, me, item).length > 0 || Object.values(s.rules.nodes).some(n => n.item === item) || Object.values(s.rules.species).some(k => k.drops === item)) return false;
  return Object.keys(s.rules.recipes).every(r => s.rules.recipes[r]!.out !== item || nowhereToMake(s, r) !== null);
}
/** Something another person holds out to them right now. What is held out to somebody else is between those two. */
const heldOut = (s: WorldState, me: Character, item: string): Proposal[] => Object.values(s.proposals).filter(p => p.kind === 'trade' && p.to === me.id && p.give.item === item && p.expiresTick > s.tick);
function noWorkshop(s: WorldState, me: Character, recipe: string): string[] {
  const kind = nowhereToMake(s, recipe), out = own(s.rules.recipes, recipe)?.out; const byHand = (item?: string): boolean => Object.values(s.rules.recipes).some(r => r.out === item && !r.building);
  // Whoever can do some of their work by hand has something to do until then.
  if (!kind || [out, ...(own(TRADES, me.job) ?? [])].some(byHand)) return [];
  const all = Object.values(s.buildings).filter(b => b.kind === kind), next = all.some(b => b.site) ? ' One is being built.' : all.length > 0 ? ' It has to be repaired first.' : isNewLand(s) && reasonToBuild(s, me)?.kind !== kind ? ' Who goes without is noted at the end of each day, and that is the reason to build one.' : '';
  return [`You cannot make ${recipe} now: that takes ${aKind(kind)}, and ${all.some(b => !b.site) ? 'the one here is falling down' : 'none stands here'}.${next}`];
}
/** What their own trade lacks right now, and what they could make it from. Bakers planned to bake for hours without any flour. */
function lacking(s: WorldState, me: Character): string[] {
  const have = (i: string): number => countItem(s, holderOf(me), i);
  return (own(TRADES, me.job) ?? []).flatMap(name => {
    if (plenty(s, me, own(s.rules.recipes, name)?.out ?? name)) return [];
    const short = Object.entries(own(s.rules.recipes, name)?.in ?? {}).filter(([i, n]) => have(i) < n);
    const no = noWorkshop(s, me, name); if (short.length === 0) return no;
    const first = short.flatMap(([i]) => Object.entries(s.rules.recipes).filter(([, r]) => r.out === i && Object.entries(r.in).every(([x, n]) => have(x) >= n)).flatMap(([k, r]) => {
      const all = Object.values(s.buildings).filter(b => b.kind === r.building && usable(s, b)), shut = all.filter(b => barred(s, me, b));
      if (all.length > 0 && shut.length === all.length) return [` Only ${nameOf(s, all[0]!.ownerId!)} may make ${i} at ${placeName(s, all[0]!.id, me.id)}: buy it, or swap your ${Object.keys(r.in).join(' and ')} for it.`];
      const at = r.building && all.filter(b => !shut.includes(b)).sort((a, b) => distance(me.pos, tile(a.pos)) - distance(me.pos, tile(b.pos)))[0];
      return r.building && !at ? [] : [` Make ${i} first, from the ${Object.keys(r.in).join(' and ')} you carry: ${JSON.stringify({ type: 'craft', recipe: k, targetId: at ? at.id : null })}`];
    }).slice(0, 1));
    const wild = short.map(([i]) => i).filter(i => Object.values(s.rules.nodes).some(n => n.item === i && !n.tool && n.skill === 'foraging'));
    return [...no, `You cannot make ${name} now: you are short of ${short.map(([i, n]) => `${n - have(i)} ${i}`).join(' and ')}.${first.join('')}${wild.length > 0 ? ` ${wild.join(' and ')} grow wild, free to gather.` : ''}`];
  });
}
/** A law may make it stronger or weaker. */
const curable = (s: WorldState): boolean => (own(s.rules.items, 'medicine')?.heals ?? 0) >= CURES;
/** How many ways to a cure are tried out for them. */
const TRIES = 3;
/** Who sells a cure they can pay for. */
function remedy(s: WorldState, me: Character): string {
  // What they are at now is finished first: it may be this very dose that they swallow, or give away.
  const well = (c: Character): boolean => (c.illUntil ?? c.hurtUntil) === undefined, soon = tried(s, me.id, []).me; if (well(soon)) return '';
  const carried = Object.keys(s.rules.items).filter(i => s.rules.items[i]!.heals >= CURES && countItem(s, holderOf(me), i) > 0).sort((a, b) => Number(b === 'medicine') - Number(a === 'medicine')).find(item => { const t = tried(s, me.id, [{ type: 'eat', item }]); return t.real.length === 1 && !t.over && well(t.me); });
  if (carried) return ` You carry ${carried === 'medicine' ? 'some' : `${carried}, which would do it too`}: ${JSON.stringify({ type: 'eat', item: carried })}`;
  if (!curable(s)) return '';
  const until = Math.max(me.illUntil ?? 0, me.hurtUntil ?? 0);
  // Only what they could go and have, by every rule and fee, and would not be told to leave alone.
  const cures = (a: Action): boolean => { const t = tried(s, me.id, [a, { type: 'eat', item: 'medicine' }]); return t.real.length === 2 && !t.over && t.end < until; }, sales = Object.values(s.offers).filter(x => x.side === 'sell' && x.item === 'medicine').sort((a, b) => a.unitPrice - b.unitPrice), take = (o: Offer): Action => ({ type: 'take_offer', offerId: o.id, qty: 1 });
  const mine = sales.find(o => o.by === me.id && cures(take(o))); if (mine) return ` You have some up for sale: ${JSON.stringify(take(mine))}`;
  const held = heldOut(s, me, 'medicine').slice(0, TRIES).find(p => cures({ type: 'trade', accept: p.id })); if (held) return ` ${nameOf(s, held.from)} offers you some: ${JSON.stringify({ type: 'trade', accept: held.id })}`;
  const lies = Object.values(s.piles).filter(p => p.items.some(i => i.item === 'medicine')).sort((a, b) => distance(me.pos, tile(a.pos)) - distance(me.pos, tile(b.pos))).slice(0, TRIES).map((p): Action => ({ type: 'gather', targetId: p.id })).find(cures);
  if (lies) return ` Some lies on the ground: ${JSON.stringify(lies)}`;
  if (nowhereToHave(s, 'medicine', me)) { const kind = Object.keys(s.rules.recipes).filter(r => s.rules.recipes[r]!.out === 'medicine').map(r => nowhereToMake(s, r))[0]; return ` Nobody in town can sell you any medicine now${kind ? `, and it cannot be made before ${aKind(kind)} stands` : ''}: do not ask for it.`; }
  if (!s.rules.actions.take_offer.enabled) return '';
  const theirs = sales.filter(o => o.by !== me.id), good = theirs.slice(0, TRIES).find(o => cures(take(o))), o = good ?? theirs[0]; if (!o) return '';
  const says = ` ${nameOf(s, o.by)} sells some for ${o.unitPrice}`;
  return good ? `${says}: ${JSON.stringify(take(good))}` : me.coins < o.unitPrice ? `${says}, more than you have.` : mostOf(s, me, 1, () => take(o)) === 0 ? `${says}, more than you can pay with the way there and the fees.` : '';
}
/** Said beside what they can make but others make better. */
function slower(s: WorldState, me: Character, recipe: string): string {
  if (trained(s, me, recipe)) return '';
  const m = makerOf(s, recipe);
  return m ? ` (not your trade: it takes you three times as long as ${nameOf(s, m.id)}, who sells it)` : ' (not your trade: it takes you three times as long)';
}
/** How much of something they carry or have up for sale. */
const empty = (b: { item: string | null; coins: number }): boolean => b.item === null && b.coins === 0;
const stockOf = (s: WorldState, me: Character, item: string): number =>
  countItem(s, holderOf(me), item) + Object.values(s.offers).reduce((n, o) => n + (o.by === me.id && o.side === 'sell' && o.item === item ? o.qty : 0), 0);
/** Enough of it that nobody would make more. One cook had thirty meals unsold, knew it, and cooked on. */
export const plenty = (s: WorldState, me: Character, item: string): number => { const n = stockOf(s, me, item); return n >= pileOf(s, item) ? n : 0; };
/** A dozen gathered things are a morning's work; this many are more than anybody is buying. */
const HEAP = 40;
/** Before there is a market it can only be eaten, or handed to a neighbour. */
const UNSOLD_HEAP = 20;
const heapOf = (s: WorldState): number => (has(s, 'market') ? HEAP : UNSOLD_HEAP);
/** How much they have of what they need no more of, or 0: neither to sell, nor for their trade, nor for what they are building. */
export function enough(s: WorldState, me: Character, item: string, coming = 0): number {
  const n = stockOf(s, me, item) + coming, uses = (own(TRADES, me.job) ?? []).map(name => own(s.rules.recipes, name)).filter(r => r && own(r.in, item));
  const wanted = Object.values(s.buildings).filter(b => b.site && (b.ownerId === me.id || forAll(b))).flatMap(b => missing(s, b)).reduce((t, [i, q]) => t + (i === item ? q : 0), 0);
  const most = uses.length > 0 ? Math.max(...uses.map(r => Math.ceil(pileOf(s, r!.out) / r!.qty) * r!.in[item]!)) : Object.values(s.rules.recipes).some(r => r.out === item) ? pileOf(s, item) : heapOf(s);
  return n >= most + wanted ? n : 0;
}
const PILE = A_PILE, HUNGRY_ENOUGH = 70, WELL_OFF = 30;
/** What is bought one at a time and seldom. A healer brewed on to ten unsold while nobody was ill, and the price fell from twenty to six. */
const SELDOM = new Set(['medicine', HANDY]);
const pileOf = (s: WorldState, item: string): number => (SELDOM.has(item) ? Math.max(4, Math.floor(Object.keys(s.characters).length / 4)) : PILE);
/** What they make and nobody buys. */
function unsold(s: WorldState, me: Character): string | false {
  const made = new Set(Object.values(s.rules.recipes).map(r => r.out));
  const piles = [...made].map(item => ({ item, n: stockOf(s, me, item) })).filter(x => x.n >= pileOf(s, x.item));
  return piles.length > 0 && `You have ${piles.map(x => `${x.n} ${x.item}`).join(' and ')} unsold. Buy nothing to make more of it: ask less, offer it to somebody by name, or earn in another way.`;
}
/** What they have plenty of for their own trade. A miller spent his last coin on grain with enough for 44 flour in hand, in a town that bought 17. */
function stocked(s: WorldState, me: Character): string | false {
  const most = new Map<string, string>();
  for (const name of own(TRADES, me.job) ?? []) {
    const r = own(s.rules.recipes, name);
    for (const [i, n] of Object.entries(r?.in ?? {})) { const held = countItem(s, holderOf(me), i), makes = Math.floor(held / n) * r!.qty; if (makes >= pileOf(s, r!.out)) most.set(i, `You carry ${held} ${i}, enough for ${makes} ${r!.out}. Buy and gather no more of it until that is used.`); }
  }
  return most.size > 0 && [...most.values()].join(' ');
}
/** The same for what they gather. A woodcutter felled 388 logs, sold 45, and asked 14 each to the end. */
function heaped(s: WorldState, me: Character): string | false {
  const used = new Set((own(TRADES, me.job) ?? []).flatMap(name => Object.keys(own(s.rules.recipes, name)?.in ?? {})));
  const heaps = [...new Set(Object.values(s.rules.nodes).map(n => n.item))].filter(i => !used.has(i)).map(item => ({ item, n: stockOf(s, me, item) })).filter(x => x.n >= heapOf(s));
  const text = heaps.map(({ item, n }) => {
    const asks = Object.values(s.offers).filter(o => o.by === me.id && o.side === 'sell' && o.item === item).map(o => o.unitPrice);
    return `You have ${n} ${item} unsold${asks.length > 0 ? `, and ask ${Math.min(...asks)} each` : ''}.`;
  }).join(' ');
  return heaps.length > 0 && `${text} Get no more of it for now: ask less, so that more is bought, or earn in another way.`;
}
/** The best food for sale, for those who can well afford it and have nothing as good with them. */
function properFood(s: WorldState, me: Character): string | false {
  if (me.needs.fed >= HUNGRY_ENOUGH || me.coins < WELL_OFF || !s.rules.actions.take_offer.enabled) return false;
  const feeds = (item: string): number => own(s.rules.items, item)?.feeds ?? 0, carried = Math.max(0, ...me.items.map(k => feeds(k.item)));
  const o = Object.values(s.offers).filter(x => x.side === 'sell' && x.by !== me.id && feeds(x.item) > carried && x.unitPrice * 3 <= me.coins).sort((a, b) => feeds(b.item) - feeds(a.item) || a.unitPrice - b.unitPrice)[0];
  return !!o && `You can well afford proper food, better than what you carry: ${o.item} from ${nameOf(s, o.by)} for ${o.unitPrice}: {"type":"take_offer","offerId":"${o.id}","qty":1}`;
}

/** What they could buy of that right now: the cheapest that is open and that they can pay for, walk and all, and as much of it as that allows. */
function partFor(s: WorldState, me: Character, lacks: readonly (readonly [string, number])[]): Extract<Action, { type: 'take_offer' }> | undefined {
  if (!s.rules.actions.take_offer.enabled) return undefined;
  for (const o of Object.values(s.offers).filter(x => x.side === 'sell' && x.by !== me.id && lacks.some(([i]) => i === x.item) && isOpen(s, x, me)).sort((a, b) => a.unitPrice - b.unitPrice).slice(0, TRIES))
    for (let qty = Math.min(o.qty, lacks.find(([i]) => i === o.item)![1]); qty > 0; qty--) { const a = { type: 'take_offer' as const, offerId: o.id, qty }; if (actionError(s, me.id, a) === null && mayGo(s, me, a)) return a; }
  return undefined;
}
/** For those with more coins than they need: something of their own to spend them on, which pays the carpenter. */
function nicerHome(s: WorldState, me: Character): string | false {
  const wish = homeWish(s, me); if (wish?.stage) return moreHouse(s, me, wish.b, wish.stage);
  const home = wantsPiece(s, me), lacks = home ? partsFor(s, home, i => countItem(s, holderOf(me), i)) : [];
  if (!home || !s.rules.actions.build.enabled || (me.coins < PLENTY && lacks.length > 0)) return false;
  const said = `You could furnish your home with ${madeOf(s, home)}: ${PIECES[nextPiece(home)]} would come next, ${nextPiece(home) < USEFUL_PIECES ? 'and you would sleep faster and catch fewer colds' : 'a fine thing to look at'}.`;
  if (lacks.length === 0) return `${said} You have them: {"type":"build","furnishId":"${home.id}","piece":${nextPiece(home)}}`;
  const buy = partFor(s, me, lacks), o = buy && s.offers[buy.offerId];
  return !!o && `${said} ${nameOf(s, o.by)} sells ${o.item}${o.item === 'plank' ? 's' : ''} for ${o.unitPrice}: ${JSON.stringify(buy)}`;
}
/** The same for an upper floor or a larger house, one step at a time. */
function moreHouse(s: WorldState, me: Character, b: Building, stage: 1 | 2): string | false {
  const lacks = stageLacks(stage, i => countItem(s, holderOf(me), i)); if (!s.rules.actions.build.enabled || (me.coins < BUILDS_ON && lacks.length > 0)) return false;
  const said = `You could build on to your house: ${STAGES[stage]}, step ${(b.works ?? 0) + 1} of ${STAGE_STEPS}, for ${stageParts(stage)}. You would sleep better, and everyone would see how well you do.`;
  if (lacks.length === 0) return `${said} You have them: {"type":"build","enlargeId":"${b.id}"}`;
  const buy = partFor(s, me, lacks), o = buy && s.offers[buy.offerId];
  return !!o && `${said} ${nameOf(s, o.by)} sells ${o.item} for ${o.unitPrice}: ${JSON.stringify(buy)}`;
}
function furnished(home: Building): string {
  if (home.kind !== 'house') return '';
  const has = piecesOf(home).map(i => PIECES[i]!);
  const more = home.grade ? ` It has an upper floor${home.grade > 1 ? ' and more room than most' : ''}.` : '';
  return has.length === 0 ? more : `${more} You have added ${has.length > 1 ? `${has.slice(0, -1).join(', ')} and ` : ''}${has.at(-1)}.`;
}
const GATHERERS = new Set(['farmer', 'fisher', 'woodcutter', 'miner', 'forager']);
/** Whose work cannot be done at all without a tool, by the skill it takes. */
const TOOL_TRADES: Record<string, string> = { miner: 'mining', woodcutter: 'woodcutting', hunter: 'hunting' };
/** How near a beast has to be for people to notice it. */
const CLOSE = 6;
const LAST_USES = 10;
/** Four people saw a beast, went off "to get clear" to some spot in the same hills, and were wounded there. */
function getClear(s: WorldState, me: Character): string | false {
  if (!beastBy(s, me.pos) || (me.job === 'hunter' && me.hurtUntil === undefined) || !s.rules.actions.move.enabled) return false;
  const to = refuge(s, me.pos);
  return to !== null && `A beast is close to you. Beasts never come near a building. To be safe from it, go first: ${JSON.stringify({ type: 'move', to })}`;
}
/** A miner whose tool had worn out went on planning to dig for five hours, and picked herbs. */
function ownTool(s: WorldState, me: Character): string | false {
  const nodes = Object.values(s.rules.nodes).filter(n => n.tool && n.skill === own(TOOL_TRADES, me.job)), hunts = me.job === 'hunter', tool = hunts ? HANDY : nodes[0]?.tool;
  if (!tool) return false;
  const mine = me.items.filter(k => k.item === tool), limit = own(s.rules.items, tool)?.wearLimit;
  if (mine.length > 0) {
    const left = limit ? mine.reduce((n, k) => n + k.qty * (limit - k.wear), 0) : Infinity;
    return left <= LAST_USES && `Your ${tool} will break after ${left} more use${left === 1 ? '' : 's'}. Get another in time.`;
  }
  const o = Object.values(s.offers).filter(x => x.side === 'sell' && x.item === tool && x.by !== me.id).sort((a, b) => a.unitPrice - b.unitPrice)[0], maker = makerOf(s, tool);
  return `You have no ${tool}, and without one you cannot ${hunts ? 'hunt' : `gather ${[...new Set(nodes.map(n => n.item))].join(' or ')}`}. ${o ? `${nameOf(s, o.by)} sells one for ${o.unitPrice}${o.unitPrice > me.coins ? ', more than you have.' : `: {"type":"take_offer","offerId":"${o.id}","qty":1}`}` : `Nobody sells one${maker && maker.id !== me.id ? `: ask ${maker.name} for one` : ''}.`}`;
}
/** A tool for sale, for those who live by gathering and can well afford it. */
function handyTool(s: WorldState, me: Character): string | false {
  if (own(TOOL_TRADES, me.job)) return ownTool(s, me);
  if (!GATHERERS.has(me.job) || countItem(s, holderOf(me), HANDY) > 0 || !s.rules.actions.take_offer.enabled) return false;
  const o = Object.values(s.offers).filter(x => x.side === 'sell' && x.item === HANDY && x.by !== me.id && x.unitPrice * 2 <= me.coins).sort((a, b) => a.unitPrice - b.unitPrice)[0];
  return !!o && `With a tool you would gather much faster: ${nameOf(s, o.by)} sells one for ${o.unitPrice}: {"type":"take_offer","offerId":"${o.id}","qty":1}`;
}

/** Who is really ill or hungry, so that nobody has to imagine it. */
function inNeed(s: WorldState, id: Id): string {
  const others = Object.values(s.characters).filter(c => c.id !== id && !c.lodged), names = (xs: Character[]): string => xs.slice(0, PEOPLE).map(c => nameOf(s, c.id)).join(', ');
  const ill = others.filter(c => c.hurtUntil === undefined && (c.illUntil !== undefined || c.needs.health < 40)), hurt = others.filter(c => c.hurtUntil !== undefined), hungry = others.filter(c => c.needs.fed < 25);
  const n = others.length + 1, all = ` Only ${n} people live here, you among them. None of them has workers, family or guests besides these ${n}.`;
  return (hurt.length > 0 ? `Wounded by beasts: ${names(hurt)}. ` : '') + (ill.length + hungry.length === 0 ? `Nobody else in town is ill or going hungry.${own(s.characters, id)?.illUntil === undefined ? ' There is no fever or cough about.' : ''}` : [ill.length > 0 ? `Ill: ${names(ill)}.` : 'Nobody else is ill.', hungry.length > 0 ? `Going hungry: ${names(hungry)}.` : 'Nobody else goes hungry.'].join(' ')) + all;
}
/** What a kind of building is called. The one named after its owner's trade would sound like a person. */
/** What saying yes to an offer for a place would cost them, and leave them with. */
const sellingCosts = (s: WorldState, p: Proposal): string => { const gain = gainFrom(s, p), taken = p.give.coins - (gain ?? 0); return gain !== null && taken > 0 ? ` The laws take ${taken} for it, so you would ${gain < 0 ? `lose ${-gain}` : `keep ${gain}`}.` : ''; };
export const kindName = (kind: string): string => (kind === 'healer' ? 'healing house' : kind.replaceAll('_', ' '));
export const aKind = (kind: string): string => `${/^[aeiou]/.test(kindName(kind)) ? 'an' : 'a'} ${kindName(kind)}`;
/** What people call a building. */
export function placeName(s: WorldState, building: Id, by: Id): string {
  const b = own(s.buildings, building);
  if (!b) return 'a place that is gone';
  const kind = kindName(b.kind), alone = Object.values(s.buildings).filter(x => x.kind === b.kind).length === 1;
  return b.ownerId === by ? `my ${kind}` : alone || !b.ownerId ? `the ${kind}` : `${nameOf(s, b.ownerId)}'s ${kind}`;
}

const WEATHER: Record<Weather['kind'], string> = { clear: 'and the sky is clear', rain: 'and it rains: things grow, home and the inn are dry', storm: 'and there is a storm: home and the inn are dry', drought: 'and there is a drought, so little grows', snow: 'and it snows: little grows, home and the inn are warm' };
/** Roughly how long until something, as people say it. */
export function inTime(ticks: number): string {
  const days = ticks >= TICKS_PER_DAY ? Math.round(ticks / TICKS_PER_DAY) : 0, hours = Math.round(ticks / TICKS_PER_HOUR);
  return days >= 1 ? `in ${days} day${days === 1 ? '' : 's'}` : hours >= 1 ? `in ${hours} hour${hours === 1 ? '' : 's'}` : 'within the hour';
}
/** A change to the rules, in as few words as will do. */
function changeText(s: WorldState, c: RuleChange): string {
  const was: unknown = c.in === 'triggers' ? s.rules.triggers.find(t => t.id === c.key) : own<unknown>(s.rules[c.in] as Record<string, unknown>, c.key), plain = (x: unknown): boolean => typeof x === 'number' || typeof x === 'boolean';
  if (plain(was) && plain(c.to)) return `${c.key} from ${was} to ${c.to}`;
  return c.to === null ? `no more ${c.key}` : `${was === undefined ? 'new' : 'changed'}: ${c.key} ${quoted(JSON.stringify(c.to).replaceAll('"', ''), 200)}`;
}
function comingLaw(s: WorldState, l: Law, id: Id): string {
  const said = l.petitions.find(p => p.by === id);
  return `"${quoted(l.title, 60)}" (${l.id}) ${inTime(l.effectTick - s.tick)}: ${l.changes.slice(0, 5).map(c => changeText(s, c)).join('; ')}. The reason given: "${quoted(l.reason, 300)}" ${said ? `You spoke ${said.stance} it.` : `If it matters to you, speak for or against it: {"type":"petition","lawId":"${l.id}","stance":"against","text":"..."}`}`;
}

function market(s: WorldState, me: Character): string {
  const all = Object.values(s.offers), others = all.filter(o => o.by !== me.id);
  const place = (o: Offer): string => { const b = o.side === 'sell' ? shopOf(s, o, me) : undefined; return b && b.kind !== 'market' ? ` in the ${kindName(b.kind)}` : ''; };
  const line = (o: Offer): string => `${o.id}: ${o.qty} ${o.item} at ${o.unitPrice}, from ${nameOf(s, o.by)}${place(o)}${isOpen(s, o, me) ? '' : ', closed now'}`;
  const stall = unkept(s, me);
  // The best price for each thing first, then the rest.
  const best = (xs: Offer[], sign: number): Offer[] => {
    const sorted = xs.sort((a, b) => sign * (a.unitPrice - b.unitPrice)), first = new Map<string, Offer>();
    for (const o of sorted) if (!first.has(o.item)) first.set(o.item, o);
    return [...first.values(), ...sorted.filter(o => first.get(o.item) !== o)];
  };
  const prices = Object.keys(s.rules.items).flatMap(i => { const p = recentPrice(s, i); return p === null ? [] : [`${i} ${Math.round(p * 10) / 10}`]; });
  const waits = all.filter(o => o.by === me.id && o.side === 'kept'), own = all.filter(o => o.by === me.id && o.side !== 'kept'), sound = me.illUntil === undefined && me.hurtUntil === undefined;
  return section('Market', [
    ...best(others.filter(o => o.side === 'sell'), 1).slice(0, SELL).map(o => { const n = Math.floor(me.coins / o.unitPrice); return `For sale, ${line(o)}${!useful(s, me, o.item) ? ', no use to you' : enough(s, me, o.item) ? ', you have plenty' : o.item === 'medicine' && sound && countItem(s, holderOf(me), o.item) > 0 ? ', you carry some already' : n >= o.qty ? '' : n > 0 ? `, you can pay for ${n}` : ', too dear'}`; }),
    stall && `Nobody sells at the market stall. You could, for a tenth of what is sold: {"type":"wait","ticks":1200,"shopId":"${stall.id}"}`,
    ...best(others.filter(o => o.side === 'buy'), -1).slice(0, BUY).map(o => `Wanted, ${line(o)}`),
    ...waits.slice(0, 4).map(o => `${o.gift ? 'The town paid for' : 'Your'} ${o.qty} ${o.item}${o.gift ? ', which' : ' has come and'} waits for you at the ${kindName(shopOf(s, o, me)?.kind ?? 'market')}: {"type":"take_offer","offerId":"${o.id}","qty":${o.qty}}`),
    own.length > 0 && `Yours: ${own.slice(0, 6).map(o => `${o.id} ${o.side === 'sell' ? 'selling' : 'buying'} ${o.qty} ${o.item} at ${o.unitPrice}`).join(', ')}. Post again at a new price, or take_offer to take it back.`,
    prices.length > 0 && `Sold lately for: ${prices.join(', ')}`,
  ]);
}

function townWork(s: WorldState): string {
  const worn = Object.values(s.buildings).filter(b => b.ownerId === null && b.condition < 100), wage = fee(s);
  return section('Town work', [worn.length > 0 && wage > 0 && s.treasury >= wage && s.rules.actions.work_for.enabled && `Repair the ${worn[0]!.kind} for ${wage} coins: {"type":"work_for","employerId":"treasury","wage":${wage}}`]);
}
