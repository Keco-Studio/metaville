import { appendFileSync } from 'node:fs';
import { createWorld } from '@metaville/sim';
import { fakeDeepSeek } from '../../minds/test/fake';
import { startServer } from '../../server/src/main';
import { Store } from '../../server/src/store';

// A town that takes new people, with a stand-in for DeepSeek and mails that go into a file.
const fake = await fakeDeepSeek(), s = createWorld(1, 10); s.treasury += 9000; s.ledger.coins += 9000;
fake.by = (b, key) => (key.includes('bad') ? { status: 401 } : { usage: { hit: 0, miss: 60, out: 1 }, text: JSON.stringify(b.messages[0].content.includes('## You') ? { thought: 'What a lovely town this is.', actions: [{ type: 'wait', ticks: 50 }] } : { ok: true }) });
const env = process.env, store = new Store(env.METAVILLE_DB!); store.saveSnapshot(s); store.close();
await startServer({ port: Number(env.METAVILLE_PORT), dbPath: env.METAVILLE_DB!, seed: 1, residents: 10, accounts: { mode: 'local', open: true, master: Buffer.alloc(32, 5), billing: env.METAVILLE_BILLING_DB!, url: fake.url, mailer: { send: async (to, subject, text) => appendFileSync(env.MAILS!, `${JSON.stringify({ to, subject, text })}\n`) } } });
