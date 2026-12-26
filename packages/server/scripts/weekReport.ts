import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { TICKS_PER_DAY, type WorldEvent } from '@metaville/shared';
import { audit, deserialize } from '@metaville/sim';
import Database from 'better-sqlite3';
import { billingPath, settings, type Manifest } from '../src/index';
import { runDir } from './week';

/** One line of a run's log. */
export type Entry = {
  kind: 'started' | 'hour' | 'stopped' | 'gap' | 'paused' | 'finished' | 'gave up' | 'refused'; at: string; run: string; phase: Manifest['phase']; population: number;
  from?: string; why?: string; tick?: number; active?: number; behindMs?: number; memoryMb?: number; spent?: number; sales?: number; collapsed?: number; laws?: number; errors?: number; actions?: Record<string, number>;
};
/** What a day of the world was like. */
export type Day = { day: number; actions: Record<string, number>; prices: Record<string, number>; best: string; pairs: Record<string, number> };
export type Run = {
  m: Manifest; log: Entry[]; days: Day[]; names: Record<string, string>; problems: string[]; owner: Record<string, number>; laws: number;
  /** Dollars by UTC date: this run's, and everything paid with the same key. */
  spent: Record<string, { run: number; all: number }>;
};
const HOUR = 3_600_000, NEAR = 0.1;
const DONE = ['item_gathered', 'item_crafted', 'item_sold', 'item_eaten', 'talked', 'traded', 'gave', 'hired', 'offer_posted', 'building_built', 'building_repaired', 'befriended'];
const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);

/** Reads one run and nothing else. Throws if anything in it belongs to another. */
export function readRun(dir: string, money: string): Run {
  const m = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as Manifest, file = join(dir, 'week.log');
  const log = existsSync(file) ? readFileSync(file, 'utf8').split('\n').flatMap(l => { try { return l ? [JSON.parse(l) as Entry] : []; } catch { return []; /* the line being written as the power went */ } }) : [];
  for (const l of log) {
    if (l.run !== m.run || l.phase !== m.phase) throw new Error(`The log of ${m.run} holds a line of another run, ${l.run}`);
    if (l.kind === 'hour' && l.population !== m.residents) throw new Error(`The log of ${m.run} tells of ${l.population} people instead of ${m.residents}`);
  }
  const db = new Database(join(dir, 'world.db'), { readonly: true, fileMustExist: true });
  try {
    const meta = (key: string): unknown => { const v = db.prepare('SELECT value FROM meta WHERE key = ?').pluck().get(key) as string | undefined; return v === undefined ? undefined : JSON.parse(v); }, whose = meta('run') as { run: string; phase: string } | undefined;
    if (whose?.run !== m.run || whose.phase !== m.phase) throw new Error(`The town in ${dir} belongs to another run, ${whose?.run ?? 'which it does not name'}`);
    const s = deserialize(db.prepare('SELECT body FROM snapshots ORDER BY tick DESC LIMIT 1').pluck().get() as string);
    if (Object.keys(s.characters).length !== m.residents) throw new Error(`The town in ${dir} has ${Object.keys(s.characters).length} people instead of ${m.residents}`);
    const days = new Map<number, Day & { sold: Record<string, [coins: number, qty: number]>; earned: Record<string, number> }>();
    for (const { tick, body } of db.prepare(`SELECT tick, body FROM events WHERE type IN (${DONE.map(t => `'${t}'`).join()}) ORDER BY id`).iterate() as Iterable<{ tick: number; body: string }>) {
      const e = JSON.parse(body) as WorldEvent, n = Math.floor(tick / TICKS_PER_DAY) + 1; let d = days.get(n);
      if (!d) days.set(n, d = { day: n, actions: {}, prices: {}, best: '', pairs: {}, sold: {}, earned: {} });
      d.actions[e.type] = (d.actions[e.type] ?? 0) + 1;
      if (e.type === 'item_sold') { const p = d.sold[String(e.data.item)] ??= [0, 0]; p[0] += Number(e.data.total); p[1] += Number(e.data.qty); d.earned[e.actorId!] = (d.earned[e.actorId!] ?? 0) + Number(e.data.total); }
      if (e.type === 'talked' && e.targetId) { const pair = [e.actorId!, e.targetId].sort().join(' '); d.pairs[pair] = (d.pairs[pair] ?? 0) + 1; }
    }
    // A run begins and ends in the middle of a day, and half a day would look different only for that.
    const whole = [...days.values()].filter(d => d.day > 1 && d.day * TICKS_PER_DAY <= s.tick);
    for (const d of whole) { d.prices = Object.fromEntries(Object.entries(d.sold).map(([k, [c, q]]) => [k, c / q])); d.best = Object.entries(d.earned).sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''; }
    return {
      m, log, days: whole.map(({ day, actions, prices, best, pairs }) => ({ day, actions, prices, best, pairs })), names: Object.fromEntries(Object.values(s.characters).map(c => [c.id, c.name])), problems: audit(s),
      owner: (meta('owner_acts') ?? {}) as Record<string, number>, laws: db.prepare("SELECT COUNT(*) FROM events WHERE type = 'law_enacted'").pluck().get() as number, spent: spentBy(money, m.run),
    };
  } finally { db.close(); }
}
function spentBy(path: string, run: string): Run['spent'] {
  if (!existsSync(path)) return {};
  const db = new Database(path, { readonly: true });
  try {
    const rows = db.prepare('SELECT day, SUM(COALESCE(settled, amount)) AS n FROM reservations WHERE run = ? GROUP BY day ORDER BY day').all(run) as { day: string; n: number }[];
    return Object.fromEntries(rows.map(r => [r.day, { run: r.n / 1e9, all: ((db.prepare("SELECT amount FROM spending WHERE scope = 'town' AND day = ?").pluck().get(r.day) as number | undefined) ?? 0) / 1e9 }]));
  } finally { db.close(); }
}

/** How far apart two sets of shares are, from 0 to 1. */
function shares(a: Record<string, number>, b: Record<string, number>): number {
  const A = sum(Object.values(a)), B = sum(Object.values(b));
  if (A === 0 || B === 0) return A === B ? 0 : 1;
  return sum([...new Set([...Object.keys(a), ...Object.keys(b)])].map(k => Math.abs((a[k] ?? 0) / A - (b[k] ?? 0) / B))) / 2;
}
/** How much each day differs from the one before: what was done, prices, who earned most and who spoke with whom, in equal parts. */
export function alike(days: Day[]): { apart: { day: number; apart: number }[]; warnings: string[] } {
  const apart = days.slice(1).flatMap((d, i) => {
    const b = days[i]!;
    if (d.day !== b.day + 1) return [];
    const goods = [...new Set([...Object.keys(d.prices), ...Object.keys(b.prices)])], turn = goods.length === 0 ? 0 : sum(goods.map(g => { const x = d.prices[g], y = b.prices[g]; return x === undefined || y === undefined ? 1 : Math.min(1, Math.abs(x - y) / Math.max(0.1, y)); })) / goods.length;
    return [{ day: d.day, apart: (shares(d.actions, b.actions) + turn + (d.best === b.best ? 0 : 1) + shares(d.pairs, b.pairs)) / 4 }];
  });
  const near = new Set(apart.filter(x => x.apart < NEAR).map(x => x.day));
  return { apart, warnings: [...near].filter(d => near.has(d + 1)).map(d => `Days ${d - 1}, ${d} and ${d + 1} were nearly the same`) };
}

/** Stretches of time in which nothing is known of the town: those the log tells of, and holes in the log itself. */
function gapsOf(log: Entry[]): { from: number; to: number }[] {
  const told = log.flatMap(l => (l.kind === 'gap' && l.from ? [{ from: Date.parse(l.from), to: Date.parse(l.at) }] : [])), out = [...told];
  for (let i = 1; i < log.length; i++) { const from = Date.parse(log[i - 1]!.at), to = Date.parse(log[i]!.at); if (to - from > 1.5 * HOUR && !told.some(g => g.from < to && g.to > from)) out.push({ from, to }); }
  return out.sort((a, b) => a.from - b.from);
}
/** Whether something was sold in every stretch of so many hours of its waking time. */
function soldThroughout(hours: Entry[], within = 24): boolean {
  let since = 0;
  for (const h of hours) { if ((h.sales ?? 0) > 0) since = h.active!; else if (h.active! - since >= within) return false; }
  return hours.length > 0;
}

/** A page of plain text about a run, ending with what it had to show. */
export function weekText(r: Run): string {
  const { m, log } = r, hours = log.filter(l => l.kind === 'hour'), active = Math.max(0, ...log.map(l => l.active ?? 0)), gaps = gapsOf(log), actions: Record<string, number> = {}, when = (t: number | string): string => new Date(t).toISOString().slice(0, 16).replace('T', ' ');
  for (const h of hours) for (const [k, n] of Object.entries(h.actions ?? {})) actions[k] = (actions[k] ?? 0) + n;
  const planned = sum(Object.values(actions)), talk = planned ? (actions.talk ?? 0) / planned : 0, spent = Object.entries(r.spent), total = sum(spent.map(([, x]) => x.run)), { apart, warnings } = alike(r.days), pct = (n: number): string => `${Math.round(n * 100)}%`, quiet = hours.filter((h, i) => h.active! - (hours[i - 1]?.active ?? 0) > 0.5 && sum(Object.values(h.actions ?? {})) === 0).length, gaveUp = log.filter(l => l.kind === 'gave up').length, end = log.at(-1)?.kind;
  // Whoever had to start it again by hand did something, on the page or not.
  const again = log.filter(l => l.kind === 'started').length - 1, did: Record<string, number> = { ...r.owner, ...(again > 0 ? { 'started it again': again } : {}) }, acts = sum(Object.values(did));
  const most = (d: Day): string => Object.entries(d.actions).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${k.replaceAll('_', ' ')} ${pct(n / sum(Object.values(d.actions)))}`).join(', ');
  const must: [ok: boolean, what: string][] = [
    [hours.length > 0, `${m.residents} residents throughout`], [active >= m.hours - 1e-6, `All ${m.hours} hours accounted for`], [soldThroughout(hours), 'Something was sold in every 24 hours'], [r.laws > 0, `A law went from proposal to effect (${r.laws})`],
    [total <= m.limit && spent.every(([, x]) => x.all <= m.dailyCap + 1e-9), `Never over the limits ($${m.dailyCap} a day, $${m.limit} in all)`], [r.problems.length === 0, `Goods and coins add up${r.problems.length ? `: ${r.problems.slice(0, 3).join('; ')}` : ''}`],
    [acts === 0, `The owner had to do nothing${acts ? `, but did: ${Object.entries(did).map(([k, n]) => `${k} ${n}`).join(', ')}` : ''}`], [warnings.length === 0, 'No three days alike'], [quiet * 2 < hours.length, `People thought for themselves in most hours (${hours.length - quiet} of ${hours.length})`], [planned > 0 && talk < 0.3, `Talking is under 30% of what people planned (${pct(talk)})`],
  ];
  return [
    `${m.run}, begun ${when(m.start)} UTC`, `${m.residents} residents, ${active.toFixed(1)} of ${m.hours} hours lived. ${end === 'finished' ? 'Finished.' : end === 'gave up' ? 'It gave up.' : 'Not finished.'}`, '',
    `Stops            ${log.filter(l => l.kind === 'stopped').length}`, `Gave up          ${gaveUp}`, gaps.length === 0 ? 'No gaps' : `Gaps             ${gaps.map(g => `${when(g.from)} to ${when(g.to)}`).join('; ')}`,
    `Sales            ${sum(hours.map(h => h.sales ?? 0))}`, `Collapsed        ${sum(hours.map(h => h.collapsed ?? 0))}`, `Slowest tick     ${Math.max(0, ...hours.map(h => h.behindMs ?? 0))} ms late`, `Most memory      ${Math.max(0, ...hours.map(h => h.memoryMb ?? 0))} MB`, `Lines of errors  ${sum(hours.map(h => h.errors ?? 0))}`,
    `Planned          ${Object.entries(actions).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${pct(n / planned)}`).join(', ') || 'nothing'}`, `Hours on habit   ${quiet} of ${hours.length}, with no plan from any AI`, '',
    `Spent            $${total.toFixed(2)}`, ...spent.map(([day, x]) => `  ${day}     $${x.run.toFixed(2)}${x.all - x.run > 0.005 ? `, and $${(x.all - x.run).toFixed(2)} for other things` : ''}`), '',
    'Day by day (how different from the day before, 0 to 100%)', ...r.days.map(d => `  Day ${String(d.day).padEnd(4)} ${(apart.some(a => a.day === d.day) ? pct(apart.find(a => a.day === d.day)!.apart) : '-').padStart(4)}   ${most(d)}. Earned most: ${r.names[d.best] ?? 'nobody'}`), ...warnings.map(w => `  Warning: ${w}`), '',
    'What it had to show', ...must.map(([ok, what]) => `  ${ok ? 'ok' : 'NO'}   ${what}`),
  ].join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const at = process.argv.indexOf('--run');
  try { console.log(weekText(readRun(runDir(at < 0 ? undefined : process.argv[at + 1]), billingPath(settings(process.env, process.cwd(), () => {}))))); } catch (e) { console.error((e as Error).message); process.exit(1); }
}
