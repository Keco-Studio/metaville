import { InputSchema, RuleChangeSchema, own, type Law, type RuleChange, type RuleSet, type WorldState } from '@metaville/shared';
import { isMajor, lawRefusal, lawful, same, unread, within, type NatureInput } from '@metaville/sim';
import { oneLine } from './observe';
import { isObject, readObject } from './reply';

export type { NatureInput };
export type WorldProposal =
  | { do: 'nothing'; reason: string }
  | { do: 'nature'; reason: string; input: NatureInput }
  | { do: 'law'; title: string; reason: string; prediction: string; changes: RuleChange[] }
  /** Adds new things only. `place` is how many of the new plant or creature appear with it. */
  | { do: 'content'; title: string; reason: string; prediction: string; changes: RuleChange[]; place?: { count: number } }
  /** For the owner. */
  | { do: 'idea'; text: string };
export type Decision = { do: 'proceed' | 'withdraw'; reason: string } | { do: 'soften'; reason: string; changes: RuleChange[] };

const NATURE = ['set_weather', 'set_season', 'warn_disaster', 'open_region', 'place'];
const CONTENT = ['items', 'nodes', 'recipes', 'buildings', 'species'] as const;
const PLACED = 4, PLACED_MOST = 8;

type Section = (typeof CONTENT)[number];
const LIMITS: { [K in Section]?: Record<string, { most: number } | { least: number }> } = {
  items: { feeds: { most: 60 }, heals: { most: 60 } }, recipes: { qty: { most: 5 }, ticks: { least: 50 } },
  nodes: { max: { most: 24 }, regrowPerDay: { most: 12 } }, buildings: { w: { most: 6 }, h: { most: 4 } },
};
const KINDS: { [K in Section]?: number } = { items: 60, recipes: 40, species: 20, buildings: 20 };

/** Which limit on content the changes break, or null. What was there before is left alone. */
function beyondLimits(before: RuleSet, after: RuleSet, changes: RuleChange[]): string | null {
  for (const c of changes) for (const [field, limit] of Object.entries(LIMITS[c.in as Section] ?? {})) {
    const n = (own<object>(after[c.in] as Record<string, object>, c.key) as Record<string, number> | undefined)?.[field];
    if (n === undefined) continue;
    if ('most' in limit && n > limit.most) return `${c.in}.${c.key} ${field}: at most ${limit.most}`;
    if ('least' in limit && n < limit.least) return `${c.in}.${c.key} ${field}: at least ${limit.least}`;
  }
  for (const [section, most] of Object.entries(KINDS) as [Section, number][]) {
    const n = Object.keys(after[section]).length;
    if (n > most && n > Object.keys(before[section]).length) return `at most ${most} ${section}`;
  }
  return null;
}

class Refused extends Error {}
const refuse = (why: string): never => { throw new Refused(why); };
/** Runs a reader whose refusals are answers. */
function attempt<T>(read: () => T): { ok: true; got: T } | { ok: false; why: string } {
  try { return { ok: true, got: read() }; } catch (e) { if (e instanceof Refused) return { ok: false, why: e.message.slice(0, 400) }; throw e; }
}

function words(json: Record<string, unknown>, field: string, max: number): string {
  const x = json[field], text = typeof x === 'string' ? oneLine(x, max) : '';
  return text || refuse(`"${field}" is missing`);
}
function readChanges(x: unknown): RuleChange[] {
  if (!Array.isArray(x) || x.length < 1 || x.length > 10) return refuse('"changes" must be a list of 1 to 10 changes');
  return x.map((raw, i) => {
    if (!isObject(raw)) return refuse(`changes.${i}: not a change`);
    const got = RuleChangeSchema.safeParse(Object.fromEntries(['in', 'key', 'to', 'at'].filter(k => Object.hasOwn(raw, k)).map(k => [k, raw[k]])));
    if (!got.success) { const e = got.error.issues[0]!; return refuse(`changes.${i}.${e.path.join('.')}: ${e.message}`); }
    return got.data as RuleChange;
  });
}
const why = (text: string | null): void => { if (text) refuse(text); };

export function readProposal(s: WorldState, text: string): { ok: true; proposal: WorldProposal } | { ok: false; why: string } {
  const r = attempt((): WorldProposal => {
    const json = readObject(text) ?? refuse('that was not valid json');
    switch (json.do) {
      case 'nothing': return { do: 'nothing', reason: words(json, 'reason', 300) };
      case 'idea': return { do: 'idea', text: words(json, 'text', 500) };
      case 'nature': return readNature(s, json);
      case 'law': case 'content': break;
      default: return refuse('"do" must be nothing, nature, law, content or idea');
    }
    const law = { title: words(json, 'title', 60), reason: words(json, 'reason', 300), prediction: words(json, 'prediction', 200), changes: readChanges(json.changes) };
    if (json.do === 'content') for (const c of law.changes) {
      if (!CONTENT.includes(c.in as Section)) refuse(`content cannot be in ${c.in}; propose a law`);
      if (c.to === null || own<unknown>(s.rules[c.in] as Record<string, unknown>, c.key) !== undefined) refuse(`content only adds, and ${c.in}.${c.key} is not new; propose a law`);
    }
    why(lawRefusal(s, law.changes));
    const next = lawful(s, law.changes);
    if (!next.ok) return refuse(next.reason);
    why(beyondLimits(s.rules, next.rules, law.changes));
    const idle = unread(next.rules, law.changes)[0];
    if (idle) refuse(`no rule reads ${idle}, so it would change nothing. Change a value that exists, or add a trigger that reads it`);
    if (json.do === 'law') return { do: 'law', ...law };
    if (!law.changes.some(c => c.in === 'nodes' || c.in === 'species')) return { do: 'content', ...law };
    // What grows or lives has to be put somewhere, or nobody will ever see it.
    const n = isObject(json.place) ? Number(json.place.count) : PLACED;
    return { do: 'content', ...law, place: { count: Number.isInteger(n) ? Math.min(PLACED_MOST, Math.max(1, n)) : PLACED } };
  });
  return r.ok ? { ok: true, proposal: r.got } : r;
}

function readNature(s: WorldState, json: Record<string, unknown>): WorldProposal {
  const reason = words(json, 'reason', 300), raw = json.input;
  if (!isObject(raw) || !NATURE.includes(raw.kind as string)) return refuse(`input.kind must be one of ${NATURE.join(', ')}`);
  const input_ = raw.kind === 'warn_disaster' ? { ...raw, reason: typeof raw.reason === 'string' && oneLine(raw.reason, 300) || reason } : raw;
  const got = InputSchema.safeParse(input_);
  if (!got.success) { const e = got.error.issues[0]!; return refuse(`input.${e.path.join('.')}: ${e.message}`); }
  const input = got.data as NatureInput;
  if (input.kind === 'place') {
    const [table, name] = 'node' in input.what ? [s.rules.nodes, input.what.node] : [s.rules.species, input.what.species];
    if (!own<unknown>(table, name)) refuse(`there is no "${name}"`);
  }
  return { do: 'nature', reason, input };
}

export function readDecision(s: WorldState, law: Law, text: string): { ok: true; decision: Decision } | { ok: false; why: string } {
  const r = attempt((): Decision => {
    const json = readObject(text) ?? refuse('that was not valid json'), reason = words(json, 'reason', 300);
    if (json.do === 'proceed' || json.do === 'withdraw') return { do: json.do, reason };
    if (json.do !== 'soften') return refuse('"do" must be proceed, withdraw or soften');
    const changes = readChanges(json.changes);
    if (!within(s.rules, law.announced, changes)) refuse('it goes further than what was announced');
    const next = lawful(s, changes);
    if (!next.ok) return refuse(next.reason);
    if (same(next.rules, s.rules)) refuse('it changes nothing; withdraw it instead');
    if (!law.major && isMajor(s.rules, next.rules)) refuse('it would become a major law');
    why(beyondLimits(s.rules, next.rules, changes));
    return { do: 'soften', reason, changes };
  });
  return r.ok ? { ok: true, decision: r.got } : r;
}
