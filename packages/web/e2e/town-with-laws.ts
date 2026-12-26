import { applyTick, createWorld } from '@metaville/sim';
import { Store } from '../../server/src/store';

// A town with a law and a flood on their way, for the page to show.
const s = createWorld(1, 10), [a, b] = Object.keys(s.characters) as [string, string];
applyTick(s, [
  { kind: 'announce_law', title: 'A higher market fee', reason: 'The treasury is empty.', prediction: 'It fills.', changes: [{ in: 'values', key: 'tax.sale_percent', to: 9 }] },
  { kind: 'warn_disaster', disaster: 'flood', reason: 'The river is high.' },
]);
for (const l of Object.values(s.laws)) l.petitions.push({ by: a, stance: 'for', text: 'The road needs it.', tick: s.tick }, { by: b, stance: 'against', text: 'It will ruin me, and my bread will cost more than anyone can pay for it.', tick: s.tick });
const store = new Store(process.env.METAVILLE_DB!); store.saveSnapshot(s); store.close();
await import('../../server/src/run');
