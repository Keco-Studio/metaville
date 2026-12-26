import type { IncomingMessage, ServerResponse } from 'node:http';
import { gzipSync } from 'node:zlib';
import { TICKS_PER_DAY, TICKS_PER_HOUR, own } from '@metaville/shared';
import type { History } from './history';
import { Refusal, answer } from './http';
import type { WorldLoop } from './loop';
import type { Store } from './store';

const FRESH_MS = 10_000, MOST_KEPT = 100, PAGE = 50, LAWS = 50;
/** In-game days to look back, and how many ticks one point stands for. */
const SPANS: Record<string, number> = { 1: TICKS_PER_HOUR, 7: TICKS_PER_HOUR, 30: 4 * TICKS_PER_HOUR };

/** The slower facts about the town, for anyone. Worked out at most once in ten seconds, however many ask. */
export class Facts {
  private readonly kept = new Map<string, { until: number; plain: Buffer; small: Buffer }>();

  constructor(private readonly loop: WorldLoop, private readonly store: Store, private readonly history: History) { loop.onLoad(() => this.kept.clear()); }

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
    history: q => {
      const before = only(q, 'before');
      if (before !== null && !/^\d{1,15}$/.test(before)) throw new Refusal(400, 'Before which event? Give its number.');
      return { key: `history ${before}`, work: () => this.store.milestones(before === null ? Number.MAX_SAFE_INTEGER : Number(before), PAGE) };
    },
  };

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
