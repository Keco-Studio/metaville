import type { Id, WorldEvent } from '@metaville/shared';
import type { Memory, MemoryStore, MindStore } from '@metaville/minds';
import type { BillingStore } from './billing';
import type { Store } from './store';

type Row = { character: Id; tick: number; kind: Memory['kind']; about: Id | null; text: string };
const toMemory = (r: Row): Memory => ({ characterId: r.character, tick: r.tick, kind: r.kind, about: r.about, text: r.text });

/** What the characters remember. Kept with the world, so going back in time takes it along. */
export class MemoryBook implements MemoryStore {
  private readonly sql;

  constructor(store: Store) {
    const db = store.db;
    this.sql = {
      add: db.prepare('INSERT INTO memories (character, tick, kind, about, text) VALUES (?, ?, ?, ?, ?)'),
      handover: db.prepare(`SELECT * FROM memories m WHERE character = ? AND kind = 'own'
        AND NOT EXISTS (SELECT 1 FROM events WHERE json_extract(body, '$.actorId') = m.character AND tick >= m.tick AND type = 'thought')
        ORDER BY tick DESC, id DESC LIMIT 1`),
      days: db.prepare("SELECT * FROM memories WHERE character = ? AND kind = 'day' ORDER BY tick DESC, id DESC LIMIT ?"),
      notes: db.prepare("SELECT * FROM memories WHERE id IN (SELECT MAX(id) FROM memories WHERE character = ? AND kind = 'note' GROUP BY about) ORDER BY id"),
      events: db.prepare(`SELECT id, body FROM events WHERE json_extract(body, '$.actorId') = @id AND tick > @since AND type <> 'thought'
        UNION SELECT id, body FROM events WHERE json_extract(body, '$.targetId') = @id AND tick > @since AND type <> 'thought'
        ORDER BY id DESC LIMIT @limit`),
    };
  }

  remember(m: Memory): void { this.sql.add.run(m.characterId, m.tick, m.kind, m.about, m.text); }
  handover(id: Id): Memory | undefined {
    const row = this.sql.handover.get(id) as Row | undefined;
    return row && toMemory(row);
  }
  days(id: Id, limit: number): Memory[] { return (this.sql.days.all(id, limit) as Row[]).reverse().map(toMemory); }
  notes(id: Id): Memory[] { return (this.sql.notes.all(id) as Row[]).map(toMemory); }
  eventsAbout(id: Id, since: number, limit: number): WorldEvent[] {
    return (this.sql.events.all({ id, since, limit }) as { body: string }[]).reverse().map(r => JSON.parse(r.body) as WorldEvent);
  }
}

/** Both halves of what minds need kept. */
export function mindStore(store: Store, billing: BillingStore): MindStore {
  const book = new MemoryBook(store);
  return {
    spent: (scope, day) => billing.spent(scope, day),
    tryReserve: (scope, day, cap, worst, runId) => billing.tryReserve(scope, day, cap, worst, runId),
    logCall: c => billing.logCall(c),
    unusable: id => billing.unusable(id),
    remember: m => book.remember(m),
    handover: id => book.handover(id),
    days: (id, limit) => book.days(id, limit),
    notes: id => book.notes(id),
    eventsAbout: (id, since, limit) => book.eventsAbout(id, since, limit),
  };
}
