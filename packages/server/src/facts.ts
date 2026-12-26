import type { IncomingMessage, ServerResponse } from 'node:http';
import { gzipSync } from 'node:zlib';
import { TICKS_PER_DAY, TICKS_PER_HOUR, own, type WorldEvent } from '@metaville/shared';
import type { History } from './history';
import { Refusal, answer } from './http';
import type { WorldLoop } from './loop';
import type { Store } from './store';

const FRESH_MS = 10_000, MOST_KEPT = 100, PAGE = 50, LAWS = 50;
/** Half a real hour away, how long one price counts for, and how many coins make a change of fortune. */
const LONG_AGO = 9000, SLOT = 18_000, NOTABLE = 20;
const coins = (n: number): string => `${n} ${n === 1 ? 'coin' : 'coins'}`;
/** In-game days to look back, and how many ticks one point stands for. */
const SPANS: Record<string, number> = { 1: TICKS_PER_HOUR, 7: TICKS_PER_HOUR, 30: 4 * TICKS_PER_HOUR };

/** The slower facts about the town, for anyone. Worked out at most once in ten seconds, however many ask. */
export class Facts {
  private readonly kept = new Map<string, { until: number; plain: Buffer; small: Buffer }>();

  constructor(private readonly loop: WorldLoop, private readonly store: Store, private readonly history: History) { loop.onLoad(() => this.kept.clear()); }

  /** Works everything out anew. */
  refresh(): void { this.kept.clear(); }

  /** Answers if the request is for a fact. */
  handle(req: IncomingMessage, res: ServerResponse): boolean {
    if (!req.url?.startsWith('/api/')) return false;
    try {
      const url = new URL(req.url, 'http://localhost'), what = own(this.all, url.pathname.slice('/api/'.length));
      if (!what) throw new Refusal(404, 'There is no such thing.');
      if (req.method !== 'GET') throw new Refusal(405, 'Not like that.');
      const { key, work } = what(url.searchParams), now = Date.now();
      let k = this.kept.get(key);
      if (!k || k.until <= now) {
        const plain = Buffer.from(JSON.stringify(work()));
        this.kept.delete(key); this.kept.set(key, k = { until: now + FRESH_MS, plain, small: gzipSync(plain) });
        if (this.kept.size > MOST_KEPT) this.kept.delete(this.kept.keys().next().value!);
      }
      const small = /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''));
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'public, max-age=10', vary: 'accept-encoding', 'x-content-type-options': 'nosniff', ...(small ? { 'content-encoding': 'gzip' } : {}) }).end(small ? k.small : k.plain);
    } catch (e) {
      if (e instanceof Refusal) answer(res, e.status, { error: e.message });
      else answer(res, 500, { error: 'That did not work.' });
    }
    return true;
  }

  /** What each can answer. Checks what was asked first, so that only good questions are kept. */
  private readonly all: Record<string, (q: URLSearchParams) => { key: string; work(): object }> = {
    prices: q => {
      const days = only(q, 'days'), each = days === null ? undefined : own(SPANS, days);
      if (!each) throw new Refusal(400, 'Ask for 1, 7 or 30 days.');
      return { key: `prices ${days}`, work: () => this.prices(Number(days), each) };
    },
    laws: () => ({ key: 'laws', work: () => ({ past: this.history.laws(Infinity).filter(p => p.outcome !== 'refused' || p.law.id.startsWith('l')).slice(-LAWS).reverse().map(({ law: l, outcome, tick, before, after }) => ({
      id: l.id, title: l.title, reason: l.reason, prediction: l.prediction, outcome, tick, for: l.petitions.filter(p => p.stance === 'for').length, against: l.petitions.filter(p => p.stance === 'against').length, before, day1: after.day1, day3: after.day3,
    })) }) }),
    since: q => {
      const world = only(q, 'world'), tick = only(q, 'tick');
      if (!world || world.length > 60 || !tick || !/^\d{1,15}$/.test(tick)) throw new Refusal(400, 'Say which world, and since which tick.');
      const here = this.store.worldId(), from = Number(tick);
      if (world !== here || this.loop.state.tick - from < LONG_AGO) return { key: 'nothing missed', work: () => ({ world: here, days: 0, lines: [] }) };
      // Those who left within the same hour share an answer.
      const hour = Math.floor(from / TICKS_PER_HOUR) * TICKS_PER_HOUR;
      return { key: `since ${hour}`, work: () => this.missed(hour) };
    },
    history: q => {
      const before = only(q, 'before');
      if (before !== null && !/^\d{1,15}$/.test(before)) throw new Refusal(400, 'Before which event? Give its number.');
      return { key: `history ${before}`, work: () => this.store.milestones(before === null ? Number.MAX_SAFE_INTEGER : Number(before), PAGE) };
    },
  };

  /** What a returning viewer missed, what matters most first. */
  private missed(tick: number): object {
    const { store } = this, s = this.loop.state, name = (id: string | undefined): string => own(s.characters, id)?.name ?? 'someone';
    const thing = (id: unknown): string => String(id).replaceAll('_', ' '), all = store.since(tick, ['law_enacted', 'disaster_struck', 'character_collapsed', 'building_built', 'placed', 'region_opened', 'item_sold']), of = (type: string): WorldEvent[] => all.filter(e => e.type === type);
    const lines = of('law_enacted').slice(-3).reverse().map(e => `The law "${e.data.title}" took effect`);
    lines.push(...[...new Set(of('disaster_struck').map(e => e.data.disaster))].map(d => `A ${d} struck the town`));
    const down = [...new Set(of('character_collapsed').map(e => e.actorId))], built = of('building_built'), sold = of('item_sold');
    if (down.length > 0) lines.push(down.length === 1 ? `${name(down[0])} collapsed` : `${down.length} people collapsed`);
    if (built.length > 0) lines.push(built.length === 1 ? `${name(built[0]!.actorId)} built a ${thing(built[0]!.data.kind)}` : `${built.length} buildings were built, the last by ${name(built.at(-1)!.actorId)}`);
    const land = of('region_opened').at(-1), came = [...new Set(of('placed').map(e => thing(e.data.what)))];
    if (land) lines.push(`New land was opened in the ${land.data.side}`);
    if (came.length > 0) lines.push(`New in town: ${came.slice(0, 3).join(', ')}`);
    const big = sold.reduce<WorldEvent | null>((best, e) => (!best || Number(e.data.total) > Number(best.data.total) ? e : best), null);
    if (big) lines.push(`The biggest sale: ${name(big.actorId)} sold ${big.data.qty} ${thing(big.data.item)} to ${name(big.targetId)} for ${coins(Number(big.data.total))}`);
    lines.push(...this.turns(tick), ...this.fortunes(tick));
    return { world: store.worldId(), days: Math.round((s.tick - tick) / TICKS_PER_DAY), lines: lines.slice(0, 8) };
  }
  /** The price that rose most and the one that fell most. */
  private turns(tick: number): string[] {
    const ends = new Map<string, [first: number, last: number]>();
    for (const { item, price } of this.store.sales(tick, SLOT)) { const p = Math.round(price * 10) / 10; ends.set(item, [ends.get(item)?.[0] ?? p, p]); }
    const by = [...ends].map(([item, [a, b]]) => ({ item, a, b, turn: b / Math.max(0.1, a) })).sort((x, y) => y.turn - x.turn), up = by[0], down = by.at(-1), label = (i: string): string => own(this.loop.state.rules.items, i)?.name ?? i.replaceAll('_', ' ');
    return [...(up && up.turn >= 1.2 ? [`${label(up.item)} went from ${up.a} to ${coins(up.b)}`] : []), ...(down && down.turn <= 0.8 ? [`${label(down.item)} fell from ${down.a} to ${coins(down.b)}`] : [])];
  }
  private fortunes(tick: number): string[] {
    const then = this.store.coinsAt(tick);
    if (!then) return [];
    const by = Object.values(this.loop.state.characters).flatMap(c => (then.has(c.id) ? [{ name: c.name, n: c.coins - then.get(c.id)! }] : [])).sort((a, b) => b.n - a.n), up = by[0], down = by.at(-1), rich = up && up.n >= NOTABLE, poor = down && down.n <= -NOTABLE;
    return rich && poor ? [`${up.name} is ${coins(up.n)} richer, and ${down.name} ${-down.n} poorer`] : rich ? [`${up.name} is ${coins(up.n)} richer`] : poor ? [`${down.name} is ${coins(-down.n)} poorer`] : [];
  }

  private prices(days: number, each: number): object {
    const s = this.loop.state, to = s.tick, from = Math.max(0, to - days * TICKS_PER_DAY), first = Math.floor(from / each), last = Math.floor(to / each), items = new Map<string, Map<number, number>>();
    for (const { item, slot, price } of this.store.sales(from, each)) items.set(item, (items.get(item) ?? new Map<number, number>()).set(slot, price));
    const tidy = (n: number): number => Math.round(n * 100) / 100;
    return { from, to, items: [...items].map(([item, at]) => ({
      item, name: own(s.rules.items, item)?.name ?? item.replaceAll('_', ' '), last: tidy([...at].at(-1)![1]),
      // Where nothing was sold there is no price.
      points: Array.from({ length: last - first + 1 }, (_, i) => [(first + i) * each, at.has(first + i) ? tidy(at.get(first + i)!) : null]),
    })).sort((a, b) => a.name.localeCompare(b.name)) };
  }
}

function only(q: URLSearchParams, name: string): string | null {
  const all = q.getAll(name);
  if (all.length > 1) throw new Refusal(400, `Give ${name} once.`);
  return all[0] ?? null;
}
