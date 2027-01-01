import { ActionSchema, MAX_PLAN, TICKS_PER_DAY, TICKS_PER_HOUR, own, parseRules, type Action, type Character, type Input, type WorldEvent, type WorldState } from '@metaville/shared';
import { advance, fail, interrupt } from './actions';
import { runBeasts } from './beasts';
import { runCallings } from './callings';
import { runCreatures } from './creatures';
import { checkRulesAgainstWorld } from './effects';
import { applyLaw, takeRules } from './laws';
import { expireOffers } from './market';
import { applyNature, runNature } from './nature';
import { arrive, edit, leave, lodge } from './newcomers';
import { isWalkable } from './path';
import { comeIn, leaveErrand, leaveShop, routinePlan, stopForTonight } from './routine';
import { namePieces } from './furnish';
import { byHand } from './hearth';
import { keepLanes } from './skittles';
import { travel, visitPlan } from './travel';
import { townShops } from './town';
import { ageABit, collapse, onTheHour, runUpkeep } from './upkeep';

import { atHome, runSquare, travelBetween } from './willow';

const ROUTINE_EVERY = 25;

/** Moves the world on by one tick. The only way the world changes. */
export function applyTick(s: WorldState, inputs: Input[]): WorldEvent[] {
  const events: WorldEvent[] = [];
  s.tick++;
  for (const input of inputs) applyInput(s, events, input);
  if (s.willow) atHome(s, events);
  if (s.travel) travel(s, events);
  for (const ch of keepLanes(s)) fail(s, events, ch, 'bad_target', ch.current!.action);
  // Arrivals have already joined. Only a visitor walking out can change the roster during this tick.
  let people = Object.values(s.characters);
  for (const ch of people) {
    comeIn(s, ch); leaveShop(s, ch); leaveErrand(s, ch);
    if (goesOn(s, ch)) continue;
    if (ch.driver === 'routine' && isTurn(s, ch)) ch.plan = ch.visit ? visitPlan(s, ch, events) : namePieces(s, routinePlan(s, ch.id));
    if (ch.visit && !s.characters[ch.id]) { people = Object.values(s.characters); continue; }
    stopForTonight(s, ch); fall(s, events, ch); advance(s, events, ch, people); fall(s, events, ch);
  }
  expireOffers(s, events);
  runNature(s, events);
  runUpkeep(s, events); townShops(s, events);
  runCallings(s, events);
  runCreatures(s, events);
  runBeasts(s, events);
  for (const ch of people) fall(s, events, ch);
  return events;
}

/** Most people, most of the time, are in the middle of something: one tick less to go, as `advance` would find. Says whether that was all. */
function goesOn(s: WorldState, ch: Character): boolean {
  const cur = ch.current;
  if (cur === null || cur.ticksLeft <= 1 || ch.needs.health === 0 || ch.lodged || ch.status === 'collapsed' || !s.rules.actions[cur.action.type].enabled) return false;
  cur.ticksLeft--; return true;
}

/** Whoever has lost the last of their health falls where they are, before they take another step. */
const fall = (s: WorldState, events: WorldEvent[], ch: Character): void => { if (ch.needs.health === 0 && !ch.lodged) collapse(s, events, ch); };
/** Idle characters think every few seconds, each on their own beat so the work is spread out. */
export const isTurn = (s: WorldState, ch: Character): boolean =>
  ch.status === 'awake' && ch.current === null && ch.plan.length === 0 && (s.tick + Number(ch.id.slice(1))) % ROUTINE_EVERY === 0;

function applyInput(s: WorldState, events: WorldEvent[], input: Input): void {
  if (input.kind === 'willow') return runSquare(s, events, input.batch);
  if (input.kind === 'journey') return travelBetween(s, events, input.trip);
  if (input.kind === 'set_rules') return setRules(s, events, input.rules);
  if (input.kind === 'arrive') return arrive(s, events, input);
  if ('characterId' in input) return applyToCharacter(s, events, input);
  switch (input.kind) {
    case 'announce_law': case 'amend_law': case 'withdraw_law': case 'delay_law': case 'enact_law': case 'repeal_law': return applyLaw(s, events, input);
    default: return applyNature(s, events, input);
  }
}

function applyToCharacter(s: WorldState, events: WorldEvent[], input: Exclude<Extract<Input, { characterId: string }>, { kind: 'arrive' }>): void {
  const ch = own(s.characters, input.characterId);
  if (!ch || ch.visit) return;
  switch (input.kind) {
    case 'lodge': return lodge(s, events, ch, input.on);
    case 'edit_character': return edit(ch, input);
    case 'leave': return leave(s, events, ch);
    case 'hush': return hush(s, ch, input.text);
  }
  if (input.kind === 'set_driver') {
    // The new driver starts fresh once the current step is over.
    ch.driver = input.driver; ch.plan = [];
    return;
  }
  if (ch.status === 'collapsed' || ch.lodged) return;
  const actions = ActionSchema.array().max(MAX_PLAN).safeParse(input.actions);
  // A continuation in the same direction keeps the time already spent on the next tile.
  const next = actions.success && actions.data.length === 1 && actions.data[0], cur = ch.current;
  if (next && next.type === 'move' && cur?.action.type === 'move' && cur.path.length) {
    const first = cur.path[0]!, dx = first.x - ch.pos.x, dy = first.y - ch.pos.y;
    const n = (next.to.x - ch.pos.x) * dx + (next.to.y - ch.pos.y) * dy;
    if (n > 0 && n <= 3 && next.to.x === ch.pos.x + dx * n && next.to.y === ch.pos.y + dy * n) {
      const path = Array.from({ length: n }, (_, i) => ({ x: ch.pos.x + dx * (i + 1), y: ch.pos.y + dy * (i + 1) }));
      if (!input.thought && path.every(p => isWalkable(s, p))) {
        cur.path = path; cur.action = next; ch.plan = []; return;
      }
    }
  }
  interrupt(ch);
  if (!actions.success) {
    ch.plan = [];
    if (!ch.current) fail(s, events, ch, 'invalid');
    return;
  }
  ch.plan = namePieces(s, actions.data.map(a => byHand(s, a)), ch.current?.action);
  if (input.face && ch.plan.length === 0 && !ch.current) ch.facing = input.face;
  if (input.thought) {
    ch.thought = input.thought;
    events.push({ tick: s.tick, type: 'thought', actorId: ch.id, data: { text: input.thought } });
  }
}

/** Takes a line out of everything that can still be seen of them. */
export function hush(s: WorldState, ch: Character, text: string): void {
  if (ch.thought === text) ch.thought = '';
  const says = (a: Action): boolean => 'text' in a && a.text === text;
  ch.plan = ch.plan.filter(a => !says(a));
  if (ch.current && says(ch.current.action)) ch.current = null;
  for (const l of Object.values(s.laws)) l.petitions = l.petitions.filter(p => p.by !== ch.id || p.text !== text);
}

function setRules(s: WorldState, events: WorldEvent[], json: unknown): void {
  // Checked here as well as at the edges, because a bad rule set is the one input that can break everything.
  const parsed = parseRules(json);
  const errors = parsed.ok ? checkRulesAgainstWorld(s, parsed.rules) : parsed.errors;
  if (!parsed.ok || errors.length > 0) {
    events.push({ tick: s.tick, type: 'rules_rejected', data: { errors: errors.join('\n') } });
    return;
  }
  takeRules(s, parsed.rules);
  events.push({ tick: s.tick, type: 'rules_changed', data: { version: s.ruleVersion } });
}

/** For a copy of the town in which a plan is tried out: the rest of a sleep, for the sleeper alone, but for what comes with the hour and at dawn. They wake as hungry as they will be, at the hour it will be, and what the laws ask by then is taken. */
export function sleepThrough(s: WorldState, id: string): void {
  const ch = s.characters[id]!, at = s.tick, people = Object.values(s.characters); while (ch.status === 'asleep' && s.tick < at + TICKS_PER_DAY) { s.tick++; advance(s, [], ch, people); ageABit(s, ch); if (s.tick % TICKS_PER_HOUR === 0) onTheHour(s, []); }
}
/** In such a copy: so much time goes by over some work, with what comes with the hour. */
export function letPass(s: WorldState, ticks: number): void {
  const till = s.tick + ticks; for (let t = (Math.floor(s.tick / TICKS_PER_HOUR) + 1) * TICKS_PER_HOUR; t <= till; t += TICKS_PER_HOUR) { s.tick = t; onTheHour(s, []); } s.tick = till;
}
