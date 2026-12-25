import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import type { CallRecord } from '@metaville/minds';
import { TICKS_PER_SECOND, type Driver, type Id, type Input, type WorldEvent, type WorldState } from '@metaville/shared';
import Database from 'better-sqlite3';
import { billingPath } from '../src/billing';
import { settings } from '../src/settings';

export type Report = {
  hours: number; calls: number; spent: number; thoughts: number;
  /** Share of thoughts that led to a plan, retries included. Calls that never got an answer are left out. */
  usable: number;
  perThought: number; cached: number; unusableAnswers: number; failures: Record<string, number>;
  actions: Record<string, number>; sales: number; collapsed: string[];
  /** Share of all residents' time without an AI at the wheel. */
  habit: number;
  slowest: number;
};
const BAD = new Set(['unusable', 'blank', 'cut']);
const RETRY_WITHIN_MS = 300;

/** Reads the saved world and the spending. Changes neither, so the town may be running. */
export function report(worldPath: string, moneyPath: string, hours: number, now: number): Report {
  const calls = readCalls(moneyPath, now - hours * 3_600_000), sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
  // A second try begins the moment the first turns out badly, and belongs to the same thought.
  const last = new Map<Id, CallRecord>(), thoughts: CallRecord[][] = [];
  for (const c of calls.filter(x => x.kind === 'thought')) {
    const before = last.get(c.characterId!);
    if (before && BAD.has(before.result) && c.at - before.at - before.ms <= RETRY_WITHIN_MS) { thoughts.find(t => t.at(-1) === before)!.push(c); last.delete(c.characterId!); }
    else { thoughts.push([c]); last.set(c.characterId!, c); }
  }
  const answered = thoughts.filter(t => t.some(c => c.result === 'ok' || BAD.has(c.result))), used = calls.flatMap(c => (c.usage ? [c.usage] : []));
  const failures: Record<string, number> = {}, actions: Record<string, number> = {};
  for (const c of calls) if (c.result !== 'ok' && !BAD.has(c.result)) failures[c.result] = (failures[c.result] ?? 0) + 1;

  const db = new Database(worldPath, { readonly: true, fileMustExist: true });
  try {
    const end = Number(db.prepare("SELECT value FROM meta WHERE key = 'last_tick'").pluck().get() ?? 0), wanted = end - hours * 3600 * TICKS_PER_SECOND;
    const first = db.prepare('SELECT body FROM snapshots WHERE tick <= ? ORDER BY tick DESC LIMIT 1').get(wanted) ?? db.prepare('SELECT body FROM snapshots ORDER BY tick LIMIT 1').get();
    const s = JSON.parse((first as { body: string }).body) as WorldState, from = Math.max(wanted, s.tick);
    const drivers = new Map<Id, Driver>(Object.values(s.characters).map(c => [c.id, c.driver])), since = new Map<Id, number>();
    let ai = 0;
    const stop = (id: Id, tick: number): void => { if (drivers.get(id) !== 'routine') ai += Math.max(0, tick - Math.max(from, since.get(id) ?? from)); };
    for (const { tick, body } of db.prepare('SELECT tick, body FROM inputs WHERE tick > ? ORDER BY tick, seq').all(s.tick) as { tick: number; body: string }[]) {
      const x = JSON.parse(body) as Input;
      if (x.kind === 'set_driver') { stop(x.characterId, tick); drivers.set(x.characterId, x.driver); since.set(x.characterId, tick); }
      if (x.kind === 'plan' && tick > from) for (const a of x.actions) actions[a.type] = (actions[a.type] ?? 0) + 1;
    }
    for (const id of drivers.keys()) stop(id, end);
    const events = (type: string): WorldEvent[] => (db.prepare('SELECT body FROM events WHERE tick > ? AND type = ? ORDER BY id').pluck().all(from, type) as string[]).map(b => JSON.parse(b) as WorldEvent);
    const total = (end - from) * drivers.size, input = sum(used.map(u => u.hit + u.miss)), okThoughts = answered.filter(t => t.some(c => c.result === 'ok'));
    return {
      hours, calls: calls.length, spent: sum(calls.map(c => c.cost)), thoughts: thoughts.length,
      usable: answered.length ? okThoughts.length / answered.length : 0,
      perThought: thoughts.length ? sum(thoughts.flat().map(c => c.cost)) / thoughts.length : 0,
      cached: input ? sum(used.map(u => u.hit)) / input : 0, unusableAnswers: calls.filter(c => BAD.has(c.result)).length, failures, actions,
      sales: events('item_sold').length, collapsed: events('character_collapsed').map(e => s.characters[e.actorId!]?.name ?? e.actorId!),
      habit: total > 0 ? 1 - ai / total : 1, slowest: Math.max(0, ...calls.map(c => c.ms)),
    };
  } finally { db.close(); }
}

function readCalls(path: string, since: number): CallRecord[] {
  if (!existsSync(path)) return [];
  const db = new Database(path, { readonly: true });
  try {
    return (db.prepare('SELECT result, body FROM calls WHERE at >= ? ORDER BY at, rowid').all(since) as { result: CallRecord['result']; body: string }[])
      .map(r => ({ ...JSON.parse(r.body) as CallRecord, result: r.result }));
  } finally { db.close(); }
}

export function reportText(r: Report): string {
  const pct = (n: number): string => `${Math.round(n * 100)}%`, total = Object.values(r.actions).reduce((a, b) => a + b, 0);
  const list = (x: Record<string, number>, show: (n: number) => string): string => Object.entries(x).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${show(n)}`).join(', ') || 'none';
  return [
    `The last ${r.hours} hour(s)`,
    `Spent            $${r.spent.toFixed(4)} on ${r.calls} calls`,
    `Thoughts         ${r.thoughts}, at $${r.perThought.toFixed(5)} each`,
    `Usable           ${r.thoughts ? pct(r.usable) : 'no thoughts yet'} of thoughts, after a retry if needed (${r.unusableAnswers} answers could not be used)`,
    `Input cached     ${pct(r.cached)}`,
    `Slowest answer   ${(r.slowest / 1000).toFixed(1)} s`,
    `Failures         ${list(r.failures, String)}`,
    `Planned actions  ${list(r.actions, n => pct(n / total))}`,
    `Sales            ${r.sales}`,
    `Collapsed        ${r.collapsed.join(', ') || 'nobody'}`,
    `Time on habit    ${pct(r.habit)}`,
  ].join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const at = process.argv.indexOf('--hours'), hours = at < 0 ? 24 : Number(process.argv[at + 1]), env = settings(process.env, process.cwd(), () => {});
  const world = env.METAVILLE_DB ?? 'data/world.db';
  if (!(hours > 0)) { console.error('--hours must be a number above 0'); process.exit(1); }
  if (!existsSync(world)) { console.error(`There is no world in ${world} yet. Start one with: npm run dev`); process.exit(1); }
  console.log(reportText(report(world, billingPath(env), hours, Date.now())));
}
