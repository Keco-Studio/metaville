import type { Action } from '@metaville/shared';
import { appendFileSync } from 'node:fs';
import { createItem, createWorld, distance, footprint, isWalkable } from '@metaville/sim';
import { fakeDeepSeek } from '../../minds/test/fake';
import { startServer } from '../../server/src/main';
import { Store } from '../../server/src/store';

// A town that takes new people, with a stand-in for DeepSeek and mails that go into a file.
const fake = await fakeDeepSeek(), s = createWorld(1, 10); s.treasury += 9000; s.ledger.coins += 9000;
fake.by = (b, key) => (key.includes('bad') ? { status: 401 } : { usage: { hit: 0, miss: 60, out: 1 }, text: JSON.stringify(b.messages[0].content.includes('## You') ? { thought: 'What a lovely town this is.', actions: [{ type: 'wait', ticks: 50 }] } : { ok: true }) });
const env = process.env, inn = Object.values(s.buildings).find(b => b.kind === 'inn')!, market = Object.values(s.buildings).find(b => b.kind === 'market')!;
if (env.BUSY) {
  const free = (b: typeof inn, far: number, from = 0) => { for (let y = 0; y < s.height; y++) for (let x = from; x < s.width; x++) if (isWalkable(s, { x, y }) && distance({ x, y }, footprint(s.rules, b)) === far && y > b.pos.y) return { x, y }; throw new Error('no room'); };
  for (const c of Object.values(s.characters)) { c.driver = 'human'; c.plan = []; }
  const { c11, c12 } = s.characters; c11!.pos = free(inn, 1); c12!.pos = free(market, 1);
  createItem(s, { kind: 'character', id: 'c11' }, 'plank', 5); createItem(s, { kind: 'character', id: 'c12' }, 'berries', 5);
  s.nodes.bush = { ...structuredClone(Object.values(s.nodes).find(n => n.kind === 'berry_bush')!), id: 'bush', pos: free(inn, 2, inn.pos.x + 3), amount: 5 };
}
if (env.PAIRS) s.rules = { ...s.rules, actions: { ...s.rules.actions, take_offer: { ...s.rules.actions.take_offer, requires: { cmp: '>=', a: { arg: 'qty' }, b: 2 } } } };
const store = new Store(env.METAVILLE_DB!); store.saveSnapshot(s); store.close();
const server = await startServer({ port: Number(env.METAVILLE_PORT), dbPath: env.METAVILLE_DB!, seed: 1, residents: 10, accounts: { mode: 'local', open: true, master: Buffer.alloc(32, 5), billing: env.METAVILLE_BILLING_DB!, url: fake.url, mailer: { send: async (to, subject, text) => appendFileSync(env.MAILS!, `${JSON.stringify({ to, subject, text })}\n`) } } });
if (env.BUSY) {
  const plan = (characterId: string, ...actions: Action[]) => server.submit({ kind: 'plan', characterId, actions });
  plan('c12', { type: 'post_offer', item: 'berries', side: 'sell', qty: 3, unitPrice: 2 }, { type: 'post_offer', item: 'bread', side: 'buy', qty: 3, unitPrice: 3 });
  // They keep asking the newcomer until it is agreed.
  setInterval(() => { const w = server.inside.state; if (w.characters.j1 && !Object.values(w.proposals).some(p => p.from === 'c11') && w.characters.c11!.items.some(k => k.item === 'plank' && k.qty === 5)) plan('c11', { type: 'trade', targetId: 'j1', give: { item: 'plank', qty: 1, coins: 0 }, want: { item: null, qty: 0, coins: 1 } }); }, 1000);
}
