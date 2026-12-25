import { checkModel, type Message, type Model, type Usage } from './prices';

/**
 * key: refused key. balance: no money. request: our request is wrong. busy: too many at once. down: their
 * trouble, or no connection. blank and cut: an answer that cannot be used.
 */
export type Failure = 'key' | 'balance' | 'request' | 'busy' | 'down' | 'timeout' | 'blank' | 'cut';
/** `usage` is null when DeepSeek never said what the call used. */
export type Answer = { ok: true; text: string; usage: Usage } | { ok: false; failure: Failure; usage: Usage | null };
export type Ask = (messages: Message[], maxTokens: number) => Promise<Answer>;

const STATUS: Record<number, Failure> = { 400: 'request', 401: 'key', 402: 'balance', 422: 'request', 429: 'busy' };

/** One request to DeepSeek. Never throws, and never says anything about the key. */
export function deepseek(o: { key: string; url?: string; model?: Model; timeoutMs?: number }): Ask {
  const { key, url = 'https://api.deepseek.com', model = 'deepseek-flash', timeoutMs = 45_000 } = o;
  checkModel(model);
  return async (messages, maxTokens) => {
    const fail = (failure: Failure, usage: Usage | null = null): Answer => ({ ok: false, failure, usage });
    const signal = AbortSignal.timeout(timeoutMs);
    let json: any;
    try {
      const res = await fetch(`${url}/chat/completions`, {
        method: 'POST', signal, redirect: 'error',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model, messages, max_tokens: maxTokens, stream: false,
          thinking: { type: 'disabled' }, response_format: { type: 'json_object' },
        }),
      });
      if (!res.ok) { await res.body?.cancel(); return fail(STATUS[res.status] ?? (res.status < 500 ? 'request' : 'down')); }
      json = JSON.parse(await res.text());
    } catch { return fail(signal.aborted ? 'timeout' : 'down'); }
    const choice = json?.choices?.[0], text = choice?.message?.content, usage = readUsage(json?.usage);
    if (!choice) return fail('down', usage);
    if (choice.finish_reason === 'length') return fail('cut', usage);
    if (choice.finish_reason === 'insufficient_system_resource') return fail('down', usage);
    if (typeof text !== 'string' || text.trim() === '' || !usage) return fail('blank', usage);
    return { ok: true, text, usage };
  };
}

function readUsage(u: any): Usage | null {
  const n = { hit: u?.prompt_cache_hit_tokens, miss: u?.prompt_cache_miss_tokens, out: u?.completion_tokens };
  const good = Object.values(n).every(x => Number.isSafeInteger(x) && x >= 0) && n.hit + n.miss === u.prompt_tokens;
  return good ? n : null;
}
