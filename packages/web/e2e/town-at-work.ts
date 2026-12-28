import type { Action } from '@metaville/shared';
import { createItem, createWorld, distance, footprint, isWalkable } from '@metaville/sim';
import { startServer } from '../../server/src/main';
import { Store } from '../../server/src/store';

// A town in which every workplace is busy for as long as anyone looks, and one person is at home in bed.
const env = process.env, s = createWorld(1, 10), JOBS: [job: string, recipe: string][] = [['cook', 'meal'], ['baker', 'bread'], ['miller', 'flour'], ['carpenter', 'plank'], ['healer', 'medicine']];
s.tick = Number(env.AT ?? 9) * 3000;
if (env.RAIN) s.weather = { kind: 'rain', untilTick: s.tick + 72000 } as typeof s.weather;
for (const c of Object.values(s.characters)) { c.driver = 'human'; c.plan = []; c.needs = { fed: 100, energy: 100, health: 100 }; }
const beside = (kind: string, id?: string) => { const b = id ? s.buildings[id]! : Object.values(s.buildings).find(x => x.kind === kind)!, r = footprint(s.rules, b); for (let y = r.y + r.h; y >= r.y - 1; y--) for (let x = r.x - 1; x <= r.x + r.w; x++) if (isWalkable(s, { x, y }) && distance({ x, y }, r) === 1) return { b, pos: { x, y } }; throw new Error(`No way to the ${kind}`); };
const work = JOBS.map(([job, recipe]) => {
  const c = Object.values(s.characters).find(x => x.job === job)!, r = s.rules.recipes[recipe]!, { b, pos } = beside(r.building!); c.pos = pos;
  for (const [item, n] of Object.entries(r.in)) createItem(s, { kind: 'character', id: c.id }, item, n * 40);
  createItem(s, { kind: 'character', id: c.id }, r.out, 8);
  const a: Action = { type: 'craft', recipe, targetId: b.id }; return { id: c.id, actions: Array.from({ length: 5 }, () => a) };
});
const sleeper = Object.values(s.characters).find(c => c.job === 'fisher')!; sleeper.pos = beside('house', sleeper.homeId!).pos; sleeper.needs.energy = 5;
const store = new Store(env.METAVILLE_DB!); store.saveSnapshot(s); store.close();
const server = await startServer({ port: Number(env.METAVILLE_PORT), dbPath: env.METAVILLE_DB!, seed: 1, residents: 10 });
server.submit({ kind: 'plan', characterId: sleeper.id, actions: [{ type: 'sleep' }] });
const again = (): void => { for (const w of work) if (!server.inside.state.characters[w.id]!.plan.length) server.submit({ kind: 'plan', characterId: w.id, actions: w.actions }); };
again(); setInterval(again, 1000);
setInterval(() => { const b = server.inside.state.buildings[sleeper.homeId!]!; b.pieces = b.comfort === 3 ? { 0: 1, 2: 1 } : { 0: 1, 1: 1, 2: 1 }; b.comfort = Object.keys(b.pieces).length; }, 3000);
