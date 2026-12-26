import { createWorld } from '@metaville/sim';
import { startServer } from '../../server/src/main';
import { Store } from '../../server/src/store';

// A town in which one person keeps saying something rude to whoever is next to them. The camera is on them.
const s = createWorld(1, 10), [a, b] = Object.values(s.characters);
for (const c of Object.values(s.characters)) c.driver = 'human';
b!.pos = { ...a!.pos };
const store = new Store(process.env.METAVILLE_DB!); store.saveSnapshot(s); store.close();
const server = await startServer({ port: Number(process.env.METAVILLE_PORT), dbPath: process.env.METAVILLE_DB!, seed: 1, residents: 10, admin: { password: process.env.METAVILLE_ADMIN_PASSWORD! } });
const say = (): void => server.submit({ kind: 'plan', characterId: a!.id, actions: [{ type: 'talk', targetId: b!.id, text: 'You smell of old fish' }] });
say(); const again = setInterval(say, 4000);
// Until somebody objects.
setInterval(() => { const db = new Store(process.env.METAVILLE_DB!); const heard = db.db.prepare("SELECT 1 FROM reports").get(); db.close(); if (heard) clearInterval(again); }, 500);
