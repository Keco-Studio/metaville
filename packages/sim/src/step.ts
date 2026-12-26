import { ActionSchema, MAX_PLAN, own, parseRules, type Action, type Character, type Input, type WorldEvent, type WorldState } from '@metaville/shared';
import { advance, fail, interrupt } from './actions';
import { runCreatures } from './creatures';
import { checkRulesAgainstWorld } from './effects';
import { applyLaw } from './laws';
import { expireOffers, releaseDisabled } from './market';
import { applyNature, runNature } from './nature';
import { arrive, edit, leave, lodge } from './newcomers';
import { routinePlan } from './routine';
import { runUpkeep } from './upkeep';

const ROUTINE_EVERY = 25;

/** Moves the world on by one tick. The only way the world changes. */
export function applyTick(s: WorldState, inputs: Input[]): WorldEvent[] {
  const events: WorldEvent[] = [];
  s.tick++;
  for (const input of inputs) applyInput(s, events, input);
  for (const ch of Object.values(s.characters)) {
    if (ch.driver === 'routine' && isTurn(s, ch)) ch.plan = routinePlan(s, ch.id);
    advance(s, events, ch);
  }
  expireOffers(s, events);
  runNature(s, events);
  runUpkeep(s, events);
  runCreatures(s, events);
  return events;
}

/** Idle characters think every few seconds, each on their own beat so the work is spread out. */
const isTurn = (s: WorldState, ch: Character): boolean =>
  ch.status === 'awake' && ch.current === null && ch.plan.length === 0 && (s.tick + Number(ch.id.slice(1))) % ROUTINE_EVERY === 0;

function applyInput(s: WorldState, events: WorldEvent[], input: Input): void {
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
  if (!ch) return;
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
  interrupt(ch);
  if (!actions.success) {
    ch.plan = [];
    if (!ch.current) fail(s, events, ch, 'invalid');
    return;
  }
  ch.plan = actions.data;
  if (input.thought) {
    ch.thought = input.thought;
    events.push({ tick: s.tick, type: 'thought', actorId: ch.id, data: { text: input.thought } });
  }
}

function hush(s: WorldState, ch: Character, text: string): void {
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
  s.rules = parsed.rules;
  s.ruleVersion++;
  releaseDisabled(s);
  events.push({ tick: s.tick, type: 'rules_changed', data: { version: s.ruleVersion } });
}
