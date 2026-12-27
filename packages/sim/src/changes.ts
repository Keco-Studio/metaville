import { RULE_SECTIONS, own, parseRules, type Effect, type Expr, type ParsedRules, type RuleChange, type RuleSet } from '@metaville/shared';
import { defaultRules } from './defaultRules';

const NAME = /^[a-z][a-z0-9_.]{0,59}$/;
export const entryOf = (c: RuleChange): string => `${c.in}.${c.key}`;

/** What the rules say there now. Undefined if there is no such entry. */
export function entryNow(r: RuleSet, c: Pick<RuleChange, 'in' | 'key'>): unknown {
  return c.in === 'triggers' ? r.triggers.find(t => t.id === c.key) : own<unknown>(r[c.in], c.key);
}

/** The rules with these changes made, or why they cannot be. The rules given are left alone. */
export function applyChanges(r: RuleSet, changes: RuleChange[]): ParsedRules {
  const out = structuredClone(r), errors: string[] = [], seen = new Set<string>();
  for (const c of changes) {
    const name = entryOf(c);
    if (!RULE_SECTIONS.includes(c.in)) { errors.push(`${c.in}: no such part of the rules`); continue; }
    if (!NAME.test(c.key) || c.key in Object.prototype) { errors.push(`${name}: not a name that can be used`); continue; }
    if (seen.has(name)) { errors.push(`${name}: changed twice`); continue; }
    seen.add(name);
    if (c.to === undefined) { errors.push(`${name}: "to" is missing`); continue; }
    if (c.to === null && entryNow(r, c) === undefined) { errors.push(`${name}: there is no "${c.key}" to remove`); continue; }
    if (c.in !== 'triggers') {
      const table = (out[c.in] ??= {} as never) as Record<string, unknown>;
      if (c.to === null) delete table[c.key]; else table[c.key] = c.to;
      if (c.in === 'offices' && Object.keys(table).length === 0) delete out.offices;
      continue;
    }
    const i = out.triggers.findIndex(t => t.id === c.key);
    if (c.to === null) { out.triggers.splice(i, 1); continue; }
    const to = c.to as RuleSet['triggers'][number];
    if (typeof to !== 'object' || to.id !== c.key) { errors.push(`${name}: its id must be "${c.key}"`); continue; }
    if (i >= 0) out.triggers[i] = to; else out.triggers.splice(c.at ?? out.triggers.length, 0, to);
  }
  return errors.length > 0 ? { ok: false, errors } : parseRules(out);
}

/** The changes that put these entries back as they are now. */
export function undoOf(before: RuleSet, changes: RuleChange[]): RuleChange[] {
  const undo = changes.map((c): RuleChange => {
    const was = structuredClone(entryNow(before, c) ?? null), at = c.in === 'triggers' ? before.triggers.findIndex(t => t.id === c.key) : -1;
    return { in: c.in, key: c.key, to: was, ...(at >= 0 ? { at } : {}) };
  });
  // What was added goes first, and triggers return in their old order, so each lands in its old place.
  const order = (c: RuleChange): number => (c.to === null ? -1 : c.at ?? 0);
  return undo.sort((a, b) => order(a) - order(b));
}

const MONEY_VALUES = /^(property|tax|offer|work)\./;
const COMMERCE = new Set(['trade', 'post_offer', 'take_offer', 'give', 'work_for']);
const WEALTH = new Set<Effect['do']>(['transfer_item', 'transfer_coins', 'create_item', 'destroy_item', 'mint_coins', 'burn_coins', 'change_owner']);
/** Equal in content; the order of names does not matter. */
export const same = (a: unknown, b: unknown): boolean => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
const sorted = (x: unknown): unknown => (Array.isArray(x) ? x.map(sorted) : x !== null && typeof x === 'object'
  ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, sorted(v)])) : x);

/** The names of all values an expression, condition or effect reads. */
function reads(x: unknown, into: Set<string>): void {
  if (x === null || typeof x !== 'object') return;
  const e = x as Partial<Record<'val' | 'flag', unknown>>;
  if (typeof e.val === 'string') into.add(e.val);
  if (typeof e.flag === 'string') into.add(e.flag);
  for (const v of Object.values(x)) reads(v, into);
}

/** Values these changes set that the game itself does not know and no rule reads: setting them does nothing at all. */
export function unread(after: RuleSet, changes: RuleChange[]): string[] {
  const used = new Set(Object.keys(defaultRules().values));
  reads([after.actions, after.triggers], used);
  return changes.filter(c => c.in === 'values' && c.to !== null && !used.has(c.key)).map(c => c.key);
}

/** Whether something that happens can move wealth or ownership, directly or by setting a value that does. */
const touches = (effects: Effect[], money: (key: string) => boolean): boolean => effects.some(f => WEALTH.has(f.do) || (f.do === 'set_value' && money(f.key)));

/** Every value that has a say in who owns or pays what. Setting one can make others matter, so it goes round until nothing is added. */
function moneyValues(rules: RuleSet[]): (key: string) => boolean {
  const found = new Set<string>(), money = (key: string): boolean => MONEY_VALUES.test(key) || found.has(key);
  for (let before = -1; found.size > before;) {
    before = found.size;
    for (const r of rules) {
      for (const [name, a] of Object.entries(r.actions)) {
        reads([a.requires, a.coins] satisfies unknown[], found);
        if (COMMERCE.has(name)) reads(a.ticks satisfies Expr, found);
        if (COMMERCE.has(name) || touches(a.effects, money)) reads(a.effects, found);
      }
      for (const t of r.triggers) if (touches(t.effects, money)) reads(t, found);
    }
  }
  return money;
}

/** Whether a change reaches property, trade or money, and so needs the long notice. */
export function isMajor(before: RuleSet, after: RuleSet): boolean {
  const money = moneyValues([before, after]), union = (a: object, b: object): string[] => [...new Set([...Object.keys(a), ...Object.keys(b)])];
  if (union(before.values, after.values).some(k => money(k) && before.values[k] !== after.values[k])) return true;
  for (const name of union(before.actions, after.actions) as (keyof RuleSet['actions'])[]) {
    const a = before.actions[name], b = after.actions[name];
    if (same(a, b)) continue;
    if (COMMERCE.has(name) || a.enabled !== b.enabled || !same(a.requires, b.requires) || !same(a.coins, b.coins)) return true;
    if (!same(a.effects, b.effects) && (touches(a.effects, money) || touches(b.effects, money))) return true;
  }
  const by = (r: RuleSet) => new Map(r.triggers.map(t => [t.id, t])), old = by(before), now = by(after);
  return [...new Set([...old.keys(), ...now.keys()])].some(id => {
    const a = old.get(id), b = now.get(id);
    return !same(a, b) && [a, b].some(t => t && touches(t.effects, money));
  });
}

/** Whether every number lies between today's and the announced one, and everything else is one or the other. */
export function within(now: RuleSet, announced: RuleChange[], softened: RuleChange[]): boolean {
  return softened.every(c => {
    const said = announced.find(a => entryOf(a) === entryOf(c));
    return said !== undefined && between(entryNow(now, c), said.to, c.to);
  });
}
function between(now: unknown, said: unknown, x: unknown): boolean {
  if (typeof now === 'number' && typeof said === 'number') return typeof x === 'number' && x >= Math.min(now, said) && x <= Math.max(now, said);
  if (same(x, said) || (now !== undefined && same(x, now))) return true;
  const plain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
  if (!plain(now) || !plain(said) || !plain(x) || Array.isArray(now) !== Array.isArray(said) || Array.isArray(now) !== Array.isArray(x)) return false;
  const keys = Object.keys(x).sort().join();
  if (keys !== Object.keys(now).sort().join() || keys !== Object.keys(said).sort().join()) return false;
  return Object.keys(x).every(k => between(now[k], said[k], x[k]));
}
