import type { IncomingMessage, ServerResponse } from 'node:http';

const MOST_BODY = 16 * 1024;

/** Something the person asking can be told. */
export class Refusal extends Error { constructor(readonly status: number, message: string) { super(message); } }

/** Something is wrong with what was filled in; says what, for each field. */
export class FormRefusal extends Refusal { constructor(readonly fields: Record<string, string>) { super(400, 'Please look at what is marked.'); } }

/** For every answer: only our own files may run in our pages, and no other site may show them. Styles may be in the page itself. */
export function guard(res: ServerResponse, secure: boolean): void {
  const rules = ["default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self'", "connect-src 'self'", "form-action 'self'", "frame-ancestors 'none'", "base-uri 'none'", "object-src 'none'"];
  res.setHeader('content-security-policy', rules.join('; ')); res.setHeader('x-frame-options', 'DENY'); res.setHeader('referrer-policy', 'no-referrer'); res.setHeader('x-content-type-options', 'nosniff');
  if (secure) res.setHeader('strict-transport-security', 'max-age=31536000');
}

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

export const cookie = (req: IncomingMessage, name: string): string | undefined => cookieIn(req.headers.cookie, name);
export function cookieIn(header: string | undefined, name: string): string | undefined {
  return header?.split(';').map(c => c.trim()).find(c => c.startsWith(`${name}=`))?.slice(name.length + 1);
}

/** Whether a request comes from this very computer, by its own name, and was not passed on by another program. */
export function fromHere(req: IncomingMessage): boolean {
  const from = req.socket.remoteAddress?.replace(/^::ffff:/, '') ?? '', passed = Object.keys(req.headers).some(h => h === 'forwarded' || h === 'via' || h.startsWith('x-forwarded'));
  try { return !passed && (from === '::1' || from.startsWith('127.')) && LOCAL.has(new URL(`http://${req.headers.host}`).hostname); } catch { return false; }
}

/** For things anyone who watches may do: the page it came from is on the same server. */
export function sameSite(req: IncomingMessage): boolean { try { return new URL(req.headers.origin ?? '').host === req.headers.host; } catch { return false; } }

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
