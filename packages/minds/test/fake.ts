import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Usage } from '../src/index';

export type FakeReply = { status?: number; text?: string; finish?: string; usage?: Usage | null; blankLines?: number; hang?: boolean; raw?: string };
export type Fake = { url: string; bodies: any[]; auth: string[]; reply(r: FakeReply): void; /** Answers by what is asked, instead of in order. */ by: ((body: any, key: string) => FakeReply) | null; most: number; close(): Promise<void> };

/** Stands in for DeepSeek on this machine. Each reply is used once, in order; the last one repeats. */
export async function fakeDeepSeek(): Promise<Fake> {
  const replies: FakeReply[] = [], bodies: any[] = [], auth: string[] = [], open = new Set<ServerResponse>(), me: Pick<Fake, 'by' | 'most'> = { by: null, most: 0 };
  const http = createServer((req, res) => {
    let body = '';
    req.on('data', d => { body += d; });
    req.on('end', () => {
      bodies.push(JSON.parse(body)); auth.push(String(req.headers.authorization));
      const r = me.by?.(bodies.at(-1), auth.at(-1)!.replace('Bearer ', '')) ?? (replies.length > 1 ? replies.shift() : replies[0]) ?? {};
      open.add(res); me.most = Math.max(me.most, open.size); res.on('close', () => open.delete(res));
      res.writeHead(r.status ?? 200, { 'content-type': 'application/json' });
      if (r.hang) { res.write('\n'); return; }
      if ((r.status ?? 200) !== 200) return void res.end(JSON.stringify({ error: { message: `refused ${req.headers.authorization}` } }));
      if (r.raw !== undefined) return void res.end(r.raw);
      const u = r.usage === undefined ? { hit: 2000, miss: 1000, out: 300 } : r.usage;
      res.write('\n'.repeat(r.blankLines ?? 0));
      res.end(JSON.stringify({
        choices: [{ message: { role: 'assistant', content: r.text ?? '{}' }, finish_reason: r.finish ?? 'stop' }],
        ...(u ? { usage: { prompt_tokens: u.hit + u.miss, prompt_cache_hit_tokens: u.hit, prompt_cache_miss_tokens: u.miss, completion_tokens: u.out } } : {}),
      }));
    });
  });
  await new Promise<void>(ok => http.listen(0, '127.0.0.1', ok));
  return Object.assign(me, {
    url: `http://127.0.0.1:${(http.address() as AddressInfo).port}`, bodies, auth,
    reply: (r: FakeReply) => { replies.push(r); },
    close: () => new Promise<void>(ok => { for (const r of open) r.destroy(); http.close(() => ok()); http.closeAllConnections(); }),
  }) as Fake;
}
