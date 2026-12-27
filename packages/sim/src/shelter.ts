import { hourOf, own, type Action, type Building, type Character, type Pos, type WorldState } from '@metaville/shared';
import { usable } from './kinds';
import { distance, footprint, isWalkable } from './path';
import { int, pick } from './rng';

export const isWet = (s: WorldState): boolean => ['rain', 'storm', 'snow'].includes(s.weather.kind);

/** Where someone may sit out the weather: their own home, and any inn. */
const roofs = (s: WorldState, ch: Character): Building[] => {
  const home = own(s.buildings, ch.homeId);
  return [...(home ? [home] : []), ...Object.values(s.buildings).filter(b => b.kind === 'inn' && b !== home && usable(s, b))];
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
const ASKING = 'How are things with you';
/** Whoever is asked that at the inn, and lives by habit, turns round and says how it is. */
export function answer(s: WorldState, by: Character, asked: Character, text: string): void {
  if (by.driver !== 'routine' || asked.driver !== 'routine' || !text.startsWith(ASKING) || asked.current?.action.type !== 'wait' || shelterOf(s, asked)?.kind !== 'inn') return;
  const how = asked.hurtUntil !== undefined ? 'Not so well. I have a wound that will not close.' : asked.illUntil !== undefined ? 'I have been better. It is this cold.' : asked.needs.fed < 40 ? 'I could do with a meal, to be honest.'
    : asked.coins < 10 ? 'I have hardly a coin left, to be honest.' : asked.needs.energy < 40 ? 'Tired, but well.' : asked.coins >= 150 ? 'Very well. I cannot complain about business.' : 'Well enough, thank you.';
  asked.current = null; asked.plan.unshift({ type: 'talk', targetId: by.id, text: how });
}
/** A few words between two people who live by habit. Only what is so. */
function smallTalk(s: WorldState, ch: Character, other: Character): string {
  const felt = [ch.hurtUntil !== undefined && 'That wound of mine still hurts.', ch.illUntil !== undefined && 'I cannot shake off this cold.', ch.needs.energy < 40 && 'I am tired tonight.', ch.coins < 10 && 'I am short of coins again.'].filter(x => x !== false);
  return pick(s.rng, [`Good ${isEvening(s) ? 'evening' : 'day'}, ${other.name}.`, OF_WEATHER[s.weather.kind], OF_SEASON[s.season], `${ASKING}, ${other.name}?`, ...felt]);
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
  return [{ type: 'talk', targetId: other.id, text: smallTalk(s, ch, other) }, wait];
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
