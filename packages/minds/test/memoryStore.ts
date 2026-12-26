import type { WorldEvent } from '@metaville/shared';
import type { CallRecord, Memory, MindStore } from '../src/index';

/** A MindStore that lives in memory, for tests of the parts above it. */
export function testStore(): MindStore & { calls: CallRecord[]; memories: Memory[]; events: WorldEvent[]; total: Map<string, number> } {
  const total = new Map<string, number>(), calls: CallRecord[] = [], memories: Memory[] = [], events: WorldEvent[] = [];
  let n = 0;
  return {
    total, calls, memories, events,
    spent: (scope, day) => total.get(`${scope} ${day}`) ?? 0,
    tryReserve(scope, day, cap, worst) {
      const k = `${scope} ${day}`, had = total.get(k) ?? 0;
      if (had + worst > cap + 1e-12) return 'day';
      total.set(k, had + worst);
      let open = true;
      return { id: `r${++n}`, settle(actual) { if (open && actual !== null) total.set(k, total.get(k)! - worst + actual); open = false; } };
    },
    logCall: c => { calls.push(c); },
    unusable: id => { const c = calls.find(x => x.reservationId === id); if (c) c.result = 'unusable'; },
    remember: m => { memories.push(m); },
    handover: id => memories.filter(m => m.characterId === id && m.kind === 'own').at(-1),
    days: (id, limit) => memories.filter(m => m.characterId === id && m.kind === 'day').slice(-limit),
    notes: id => [...new Map(memories.filter(m => m.characterId === id && m.kind === 'note').map(m => [m.about, m])).values()],
    eventsAbout: (id, since, limit) => events.filter(e => e.tick > since && (e.actorId === id || e.targetId === id)).slice(-limit),
  };
}
