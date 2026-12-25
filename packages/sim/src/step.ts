import { MAX_PLAN, own, type Input, type WorldEvent, type WorldState } from '@metaville/shared';
import { advance, interrupt } from './actions';

/** Moves the world on by one tick. The only way the world changes. */
export function applyTick(s: WorldState, inputs: Input[]): WorldEvent[] {
  const events: WorldEvent[] = [];
  s.tick++;
  for (const input of inputs) applyInput(s, events, input);
  for (const ch of Object.values(s.characters)) advance(s, events, ch);
  return events;
}

function applyInput(s: WorldState, _events: WorldEvent[], input: Input): void {
  if (input.kind === 'set_rules') return;
  const ch = own(s.characters, input.characterId);
  if (!ch) return;
  if (input.kind === 'set_driver') {
    // The new driver starts fresh once the current step is over.
    ch.driver = input.driver; ch.plan = [];
    return;
  }
  if (ch.status === 'collapsed') return;
  ch.plan = structuredClone(input.actions.slice(0, MAX_PLAN));
  interrupt(ch);
}
