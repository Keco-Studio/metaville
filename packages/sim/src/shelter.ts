import { TICKS_PER_HOUR, hourOf, own, type Action, type Building, type Character, type Disaster, type Offer, type Pos, type WorldState } from '@metaville/shared';
import { usable } from './kinds';
import { takesCoins } from './effects';
import { RULE_WORK, evalExpr } from './expr';
import { isNewLand } from './needs';
import { distance, footprint, isWalkable, tile } from './path';
import { int, pick } from './rng';

export const isWet = (s: WorldState): boolean => ['rain', 'storm', 'snow'].includes(s.weather.kind);

/** Where someone may sit out the weather: their own home, and any inn. */
const roofs = (s: WorldState, ch: Character): Building[] => {
  const home = own(s.buildings, ch.homeId);
  return [...(home && !home.site ? [home] : []), ...Object.values(s.buildings).filter(b => b.kind === 'inn' && b !== home && usable(s, b))];
};

/** After work and before dark, when people sit together at the inn. */
const isEvening = (s: WorldState): boolean => { const h = hourOf(s.tick); return h >= 17 && h < 21; };
const PLACES = 4;
const at = (s: WorldState, p: Pos, b: Building): boolean => distance(p, footprint(s.rules, b)) <= 1;
/** Whether an inn is full without them, counting whoever is on the way there and not whoever is on the way out. A home always has room. */
function full(s: WorldState, ch: Character, b: Building): boolean {
  if (b.kind !== 'inn') return false;
  const bound = (c: Character): Pos => [c.current?.action, ...c.plan].reduce<Pos>((p, a) => (a?.type === 'move' ? a.to : p), c.pos);
  return Object.values(s.characters).filter(c => c.id !== ch.id && c.status === 'awake' && at(s, bound(c), b)).length >= PLACES;
}

/** Whoever stands there of an evening is in the inn, so nobody goes there only for a stroll. */
export const atInn = (s: WorldState, p: Pos): boolean => isEvening(s) && Object.values(s.buildings).some(b => b.kind === 'inn' && at(s, p, b));

/** Whether they talk with somebody who stands at the same roof. */
function chatting(s: WorldState, ch: Character): boolean {
  const a = ch.current!.action, other = a.type === 'talk' ? own(s.characters, a.targetId) : undefined;
  return !!other && roofs(s, ch).some(b => at(s, ch.pos, b) && at(s, other.pos, b));
}

const OF_WEATHER: Record<WorldState['weather']['kind'], string> = {
  clear: 'It was a fine day today.', rain: 'Listen to that rain.', storm: 'What a storm. I am glad to be in here.', snow: 'It is good to be in out of the snow.', drought: 'We could do with some rain.',
};
const OF_SEASON: Record<WorldState['season'], string> = {
  spring: 'Everything is in bloom again.', summer: 'These summer evenings are the best.', autumn: 'Have you seen the colours in the woods?', winter: 'A warm fire is the best thing in winter.',
};
/** What is said otherwise before the evening. */
const BY_DAY: Record<string, string> = { clear: 'It is a fine day.', summer: 'I like these long summer days.' };
const ASKING = 'How are things with you';
/** Two people who have just had a word need not have the same one again. */
const LATELY = 2 * TICKS_PER_HOUR;
export const spokenLately = (s: WorldState, a: Character, b: Character): boolean => s.tick - (own(a.spoke, b.id) ?? -LATELY) < LATELY;
/** The price by law. One that cannot be worked out is taken for too high. */
function priceOf(s: WorldState, ch: Character, a: Action & { type: 'talk' }): number {
  try { return evalExpr({ state: s, events: [], actorId: ch.id, targetId: a.targetId, args: { base_ticks: 1, targetId: a.targetId, text: a.text }, work: { left: RULE_WORK }, depth: 0 }, s.rules.actions.talk.coins); } catch { return Infinity; }
}
/** Whether a word costs them nothing, by the price of talking or by any law that takes its coin when somebody talks. Nobody pays to pass the time of day. */
const isFree = (s: WorldState, ch: Character, a: Action & { type: 'talk' }): boolean => s.rules.actions.talk.enabled && priceOf(s, ch, a) === 0 && !takesCoins(s.rules.actions.talk.effects) && !s.rules.triggers.some(t => t.on === 'talked' && takesCoins(t.effects));
/** Whoever is asked that at the inn, and lives by habit, turns round and says how it is. */
export function answer(s: WorldState, by: Character, asked: Character, text: string): void {
  if (by.driver !== 'routine' || asked.driver !== 'routine' || !text.startsWith(ASKING) || asked.current?.action.type !== 'wait' || (shelterOf(s, asked)?.kind !== 'inn' && !isNewLand(s))) return;
  const how = asked.hurtUntil !== undefined ? 'Not so well. I have a wound that will not close.' : asked.illUntil !== undefined ? 'I have been better. It is this cold.' : asked.needs.fed < 40 ? 'I could do with a meal, to be honest.'
    : asked.coins < 10 ? 'I have hardly a coin left, to be honest.' : asked.needs.energy < 40 ? 'Tired, but well.' : asked.coins >= 150 ? 'Very well. I cannot complain about business.' : 'Well enough, thank you.';
  const reply: Action & { type: 'talk' } = { type: 'talk', targetId: by.id, text: how }; if (!isFree(s, asked, reply)) return;
  asked.current = null; asked.plan.unshift(reply);
}
const OF_WORK: Record<string, string> = {
  farmer: 'I have been thinking about the fields.', miller: 'I still hear the millstones turning.', baker: 'The oven will want lighting early again.', fisher: 'You need patience for fish, I always say.',
  woodcutter: 'My arms know every tree in that forest.', miner: 'It is good to see the sky after the mine.', carpenter: 'I look at every table and see how it was made.', cook: 'A good soup cannot be hurried.',
  healer: 'I would rather see people here than in my sickbed.', forager: 'You would not believe what grows out there.', hunter: 'You have to be quiet out there, with the beasts.',
};
/** Where some of them have to stand before anybody can say so. */
const WORKS_AT: Record<string, string> = { miller: 'mill', baker: 'bakery', healer: 'healer' };
const MANY: Record<string, string> = { plank: 'planks', tool: 'tools', meal: 'hot meals', pie: 'pies' };
const COMING: Record<Disaster['kind'], string> = { blight: 'A blight', flood: 'A flood', wildfire: 'A wildfire', quake: 'An earthquake' };
const SELLING = 'I am selling ';
const selling = (s: WorldState, o: Offer): string => `${SELLING}${own(MANY, o.item) ?? (own(s.rules.items, o.item)?.name ?? o.item).toLowerCase()} at the market, ${o.unitPrice} coin${o.unitPrice === 1 ? '' : 's'} apiece.`;
const greeting = (s: WorldState, other: Character): string => `Good ${hourOf(s.tick) >= 5 && !isEvening(s) && hourOf(s.tick) < 21 ? 'day' : 'evening'}, ${other.name}.`;
/** What they were going to say, or only a greeting if what they wanted to sell is gone by now. */
export const stillSo = (s: WorldState, ch: Character, other: Character, text: string): string => (text.startsWith(SELLING) && !Object.values(s.offers).some(o => o.by === ch.id && o.side === 'sell' && selling(s, o) === text) ? greeting(s, other) : text);
/** What there is to tell besides: what they sell, who is unwell, how their house is, what is on its way. */
function tidings(s: WorldState, ch: Character, other: Character): string[] {
  const out: string[] = [], at = own(WORKS_AT, ch.job), work = !at || Object.values(s.buildings).some(b => b.kind === at && usable(s, b)) ? own(OF_WORK, ch.job) : undefined, home = own(s.buildings, ch.homeId);
  if (work) out.push(work);
  const sells = Object.values(s.offers).find(o => o.by === ch.id && o.side === 'sell');
  if (sells) out.push(selling(s, sells));
  const unwell = Object.values(s.characters).find(c => c.id !== ch.id && c.id !== other.id && (c.hurtUntil !== undefined || c.illUntil !== undefined));
  if (unwell) out.push(`Poor ${unwell.name} has ${unwell.hurtUntil !== undefined ? 'a wound to heal' : 'a cold'}, I hear.`);
  if (home && home.ownerId === ch.id && home.condition < 50) out.push('The roof at home wants mending.');
  else if (home && home.ownerId === ch.id && home.comfort) out.push('It is getting quite cosy at my place.');
  const coming = Object.values(s.disasters)[0];
  if (coming) out.push(`${COMING[coming.kind]} is on its way, they say.`);
  return out;
}
/** A few words between two people who live by habit. Only what is so. */
function smallTalk(s: WorldState, ch: Character, other: Character): string {
  const late = isEvening(s), felt = [ch.hurtUntil !== undefined && 'That wound of mine still hurts.', ch.illUntil !== undefined && 'I cannot shake off this cold.', ch.needs.energy < 40 && (late ? 'I am tired tonight.' : 'I am tired today.'), ch.coins < 10 && 'I am short of coins again.'].filter(x => x !== false);
  return pick(s.rng, [greeting(s, other), (own(late || isWet(s) ? {} : BY_DAY, s.weather.kind) ?? OF_WEATHER[s.weather.kind]), (own(late ? {} : BY_DAY, s.season) ?? OF_SEASON[s.season]), ...(isNewLand(s) && spokenLately(s, ch, other) ? [] : [`${ASKING}, ${other.name}?`]), ...felt, ...tidings(s, ch, other)]);
}

/** By day: a word to whoever stands beside them with nothing to do either. Not every time, or nobody would ever be done. */
export function greet(s: WorldState, ch: Character): Action | null {
  const h = hourOf(s.tick); if (h < 5 || h >= 21) return null;
  const idle = Object.values(s.characters).filter(c => c.id !== ch.id && !spokenLately(s, ch, c) && c.driver === 'routine' && c.status === 'awake' && c.current?.phase === 'doing' && c.current.action.type === 'wait' && distance(ch.pos, tile(c.pos)) <= 2);
  if (idle.length === 0 || int(s.rng, 1, 2) > 1) return null;
  const other = pick(s.rng, idle), word: Action & { type: 'talk' } = { type: 'talk', targetId: other.id, text: smallTalk(s, ch, other) }; return isFree(s, ch, word) ? word : null;
}

/** The building someone is resting, thinking or having a bite in: until the rain or snow is over, or of an evening at the inn. */
export const shelterOf = (s: WorldState, ch: Character): Building | undefined =>
  (isWet(s) || isEvening(s)) && ch.status === 'awake' && !ch.lodged && (ch.current ? ch.current.phase === 'doing' && (['wait', 'eat'].includes(ch.current.action.type) || chatting(s, ch)) : ch.plan.length === 0)
    ? roofs(s, ch).find(b => at(s, ch.pos, b) && (isWet(s) || b.kind === 'inn')) : undefined;

/** Rests at the inn, or at home, and now and then has a word with someone at the inn first. */
function sit(s: WorldState, ch: Character, here: Building, wait: Action): Action[] {
  if (here.kind !== 'inn') return [wait];
  // Whoever has a mind of their own finds their own words, and is not bothered with these.
  const company = Object.values(s.characters).filter(c => c.id !== ch.id && c.driver !== 'ai' && shelterOf(s, c) === here && c.current?.action.type !== 'talk');
  if (company.length === 0 || int(s.rng, 1, 3) > 1) return [wait];
  const other = pick(s.rng, company);
  const word: Action & { type: 'talk' } = { type: 'talk', targetId: other.id, text: smallTalk(s, ch, other) }; return isFree(s, ch, word) ? [word, wait] : [wait];
}

/** Habit: with nothing to do in wet weather, go in, and look out again after a while. */
export function shelter(s: WorldState, ch: Character): Action[] | null {
  if (!isWet(s)) return null;
  const wait: Action = { type: 'wait', ticks: int(s.rng, 100, 250) }, all = roofs(s, ch).filter(b => !full(s, ch, b));
  if (all.length === 0) return null;
  const here = all.find(b => at(s, ch.pos, b));
  if (here) return sit(s, ch, here, wait);
  return goIn(s, pick(s.rng, all), wait);
}

/** Habit: over to the inn after work, if there is a place left, and home or about again later on. */
export function evening(s: WorldState, ch: Character): Action[] | null {
  if (!isEvening(s)) return null;
  const wait: Action = { type: 'wait', ticks: int(s.rng, 100, 250) }, inns = roofs(s, ch).filter(b => b.kind === 'inn'), here = inns.find(b => at(s, ch.pos, b));
  if (here) {
    if (int(s.rng, 1, 6) === 1) return null;
    return sit(s, ch, here, wait);
  }
  const free = inns.filter(b => !full(s, ch, b));
  return free.length > 0 && int(s.rng, 1, 2) === 1 ? goIn(s, pick(s.rng, free), wait) : null;
}

function goIn(s: WorldState, b: Building, wait: Action): Action[] | null {
  const r = footprint(s.rules, b), free: Pos[] = [];
  for (let x = r.x; x < r.x + r.w; x++) { const p = { x, y: r.y + r.h }; if (isWalkable(s, p)) free.push(p); }
  return free.length > 0 ? [{ type: 'move', to: pick(s.rng, free) }, wait] : null;
}
