import type { IncomingMessage, ServerResponse } from 'node:http';

const MOST_BODY = 16 * 1024;

/** Something the person asking can be told. */
export class Refusal extends Error { constructor(readonly status: number, message: string) { super(message); } }

export function answer(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers }).end(JSON.stringify(body));
}

/** The body as an object. Refuses anything large or malformed. */
export async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const p of req as AsyncIterable<Buffer>) { size += p.length; if (size > MOST_BODY) throw new Refusal(413, 'That is too much.'); parts.push(p); }
  let x: unknown;
  try { x = JSON.parse(Buffer.concat(parts).toString() || '{}'); } catch { throw new Refusal(400, 'That was not valid json.'); }
  if (typeof x !== 'object' || x === null || Array.isArray(x)) throw new Refusal(400, 'That was not a json object.');
  return x as Record<string, unknown>;
}

export function cookie(req: IncomingMessage, name: string): string | undefined {
  return req.headers.cookie?.split(';').map(c => c.trim()).find(c => c.startsWith(`${name}=`))?.slice(name.length + 1);
}

const LOCAL = new Set(['127.0.0.1', 'localhost', '[::1]']);
/**
 * Whether a request comes from our own page. With a fixed `origin` only that one will do. Without, the page must be
 * open on this computer, so that no other site can reach in by pointing its own name here.
 */
export function fromOurPage(req: IncomingMessage, origin?: string): boolean {
  const from = req.headers.origin;
  if (!from) return false;
  if (origin) return from === origin;
  try { const u = new URL(from); return u.host === req.headers.host && LOCAL.has(u.hostname); } catch { return false; }
}
