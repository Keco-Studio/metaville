import { own, type Id, type Input, type WorldEvent, type WorldState } from '@metaville/shared';

type Batch = { inputs: Input[]; from?: { id: Id; generation: number } };

/** Whether an AI may act for this character right now. */
export function eligible(s: WorldState, id: Id): boolean {
  const c = own(s.characters, id);
  return c !== undefined && c.status === 'awake' && c.driver !== 'human';
}

/**
 * What the world is told on its next tick. Each character has a generation, a number that moves on whenever
 * something makes older answers worthless. An answer carries the number it was asked under, and is dropped
 * whole if that has passed by the time the tick begins.
 */
export class Inbox {
  private batches: Batch[] = [];
  private readonly generations = new Map<Id, number>();

  /** Goes up when the world is replaced, and every generation with it. */
  private era = 0;

  generation(id: Id): number { return this.era + (this.generations.get(id) ?? 0); }
  /** Makes every answer still on its way for this character worthless. */
  drop(id: Id): void { this.generations.set(id, (this.generations.get(id) ?? 0) + 1); }
  /** Forgets all that waits, and makes everything still on its way worthless. */
  dropAll(): void { this.batches = []; this.era += 1e6; }

  /** From anyone but a mind. Kept in the form it is saved in, so a replay sees exactly the same. */
  submit(input: Input): void {
    if (input.kind === 'set_driver') this.drop(input.characterId);
    this.batches.push({ inputs: [copy(input)] });
  }
  /** From a mind: all of it happens, or none. */
  submitBatch(id: Id, generation: number, inputs: Input[]): void { this.batches.push({ inputs: inputs.map(copy), from: { id, generation } }); }

  /** Everything still worth doing. Called just before it is logged. */
  drain(s: WorldState): Input[] {
    const batches = this.batches;
    this.batches = [];
    return batches.filter(({ from }) => !from || (from.generation === this.generation(from.id) && eligible(s, from.id))).flatMap(b => b.inputs);
  }

  /** What just happened can make answers worthless too. */
  seen(events: WorldEvent[]): void {
    for (const e of events) {
      if (e.type === 'hired' && e.targetId) this.drop(e.targetId);
      if ((e.type === 'character_collapsed' || e.type === 'lodged' || e.type === 'left') && e.actorId) this.drop(e.actorId);
    }
  }
}
const copy = (input: Input): Input => JSON.parse(JSON.stringify(input)) as Input;
