import { TICKS_PER_DAY, TICKS_PER_HOUR, type Action, type Character, type Pos, type WorldEvent, type WorldState } from '@metaville/shared';
import { mayChat, type Talk } from './costs';
import { newId } from './inventory';
import { foldName, leave } from './newcomers';
import { distance, findPath, flood, footprint, tile } from './path';
import { NAMES } from './people';
import { int, pick } from './rng';
import { isWet, shelter } from './shelter';
import { beside } from './upkeep';

const journeys = [
  { job: 'forager', goal: 'Learn where the local herbs grow', ask: 'Which herbs grow well here?' },
  { job: 'carpenter', goal: 'Meet the local builders', ask: 'Who puts up the houses here?' },
  { job: 'fisher', goal: 'Look for a quiet stretch of water', ask: 'How has the fishing been lately?' },
  { job: 'baker', goal: 'Ask the farmers about their grain', ask: 'How is the grain coming along?' },
];
const colours = ['#a84835', '#397889', '#795ca0', '#d59226', '#4a803b'];

/** Only cross the boundary at an open pass connected to town, even after a region opens. */
function gates(s: WorldState, from: Pos): Pos[] {
  const seen = flood(s, from), out: Pos[] = [];
  for (let y = 2; y < s.height - 2; y++) for (let x = 2; x < s.width - 2; x++) {
    if (x !== 2 && y !== 2 && x !== s.width - 3 && y !== s.height - 3) continue;
    if (seen[y * s.width + x]) out.push({ x, y });
  }
  return out;
}

/** Two passes of daylight traffic, with more custom for a town with an inn. */
export function travel(s: WorldState, events: WorldEvent[]): void {
  // Each day has its own arrival times. Check at five-minute intervals.
  if (s.tick % 250 !== 0) return;
  const time = s.tick % TICKS_PER_DAY, day = Math.floor(s.tick / TICKS_PER_DAY);
  const clock = { s: day ^ s.terrain.length };
  const early = day === 0 ? 250 : int(clock, 1, 12) * 250;
  if (time !== 6 * TICKS_PER_HOUR + early && time !== 10 * TICKS_PER_HOUR + int(clock, 0, 16) * 250 &&
      time !== 15 * TICKS_PER_HOUR + int(clock, 0, 12) * 250) return;
  const move = s.rules.actions.move, all = Object.values(s.characters);
  if (!move.enabled || move.coins !== 0 || move.requires !== true || s.weather.kind === 'storm' || all.some(c => c.visit)) return;
  const inn = Object.values(s.buildings).find(b => b.kind === 'inn' && !b.site && b.condition > 0);
  if (time > 14 * TICKS_PER_HOUR && !inn) return;
  const rng = { s: s.rng.s ^ s.tick }, journey = pick(rng, journeys);
  const names = new Set(all.map(c => foldName(c.name))), free = NAMES.filter(n => !names.has(foldName(n)));
  const home = all.find(c => !c.joined && c.homeId);
  if (!home || !free.length) return;
  const entries = gates(s, home.pos);
  if (!entries.length) return;
  const gate = pick(rng, entries), id = newId(s, 'v'), name = pick(rng, free);
  s.characters[id] = {
    id, name, job: journey.job, look: { hair: pick(rng, ['#61391b', '#342537', '#e0b862', '#864338']), shirt: pick(rng, colours) },
    personality: 'Curious, travelling on foot', goals: [journey.goal, 'Leave by the pass before dark'], thought: journey.goal,
    visit: { gate, until: s.tick + int(rng, 2 * TICKS_PER_HOUR, 3 * TICKS_PER_HOUR), greeted: false },
    homeId: null, pos: { ...gate }, facing: 'down', needs: { fed: 95, energy: 95, health: 100 }, items: [], coins: 0,
    asking: {}, skills: {}, relationships: {}, status: 'awake', driver: 'routine', plan: [], current: null, lastError: null, avoid: {}, lodged: false, joined: false,
  };
  events.push({ tick: s.tick, type: 'arrived', actorId: id, data: { name, visiting: journey.job, coins: 0, kit: 0 } });
}

/** A visit uses the same walking, conversation, weather and rest rules as a resident. */
export function visitPlan(s: WorldState, ch: Character, events: WorldEvent[]): Action[] {
  const v = ch.visit!, rng = { s: s.tick ^ Number(ch.id.slice(1)) };
  const pause: Action = { type: 'wait', ticks: int(rng, 130, 340) };
  if (s.tick >= v.until) {
    ch.thought = 'Time to head back through the pass';
    if (!findPath(s, ch.pos, v.gate, false) || (v.gate.x !== 2 && v.gate.y !== 2 && v.gate.x !== s.width - 3 && v.gate.y !== s.height - 3)) {
      const exits = gates(s, ch.pos);
      if (!exits.length) return [pause];
      v.gate = pick(rng, exits);
    }
    if (distance(ch.pos, tile(v.gate)) === 0) { leave(s, events, ch); return []; }
    if (!s.rules.actions.move.enabled) return [pause];
    return ch.lastError ? [pause, { type: 'move', to: v.gate }] : [{ type: 'move', to: v.gate }];
  }
  if (isWet(s)) {
    const cover = shelter(s, ch);
    if (cover) return cover;
  }
  const locals = Object.values(s.characters).filter(c => !c.visit && c.status === 'awake' && !c.lodged);
  if (!v.greeted && locals.length && s.rules.actions.talk.enabled) {
    const peer = locals.find(c => c.job === (ch.job === 'baker' ? 'farmer' : ch.job)) ?? pick(rng, locals);
    const greeting: Talk = { type: 'talk', targetId: peer.id, text: journeys.find(j => j.job === ch.job)!.ask, small: true };
    if (mayChat(s, ch, greeting)) {
      v.greeted = true;
      return [greeting, pause];
    }
  }
  const stops = Object.values(s.buildings).filter(b => !b.site && b.condition > 0);
  const to = stops.length && beside(s, footprint(s.rules, pick(rng, stops)));
  return to ? [{ type: 'move', to }, pause] : [pause];
}
