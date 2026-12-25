import { own, type Character, type Cond, type Expr, type Id, type RuleSet, type Who, type WorldEvent, type WorldState } from '@metaville/shared';
import { countItem, type Holder } from './inventory';

export type RuleContext = {
  state: WorldState;
  events: WorldEvent[];
  actorId?: Id;
  targetId?: Id;
  args: Record<string, string | number>;
  /** Shared by everything one rule does. */
  work: { left: number };
  depth: number;
};

export const RULE_WORK = 200;

/** Thrown when a rule uses up its work; caught by whoever started the rule. */
export class WorkLimit extends Error {}

export function spend(c: RuleContext): void {
  if (c.work.left <= 0) throw new WorkLimit();
  c.work.left--;
}

export const num = (r: RuleSet, key: string): number => {
  const v = own(r.values, key);
  return typeof v === 'number' ? v : 0;
};
export const flag = (r: RuleSet, key: string): boolean => own(r.values, key) === true;

/** The building, node or creature an action is aimed at. */
export function ownable(s: WorldState, id: Id | undefined): { ownerId: Id | null } | undefined {
  return own(s.buildings, id) ?? own(s.nodes, id) ?? own(s.creatures, id);
}

export function whoId(c: RuleContext, w: Who): Id | undefined {
  if (w === 'actor') return c.actorId;
  if (w === 'target') return c.targetId;
  if (w === 'target_owner') return ownable(c.state, c.targetId)?.ownerId ?? undefined;
  return undefined;
}
export const whoCharacter = (c: RuleContext, w: Who): Character | undefined => own(c.state.characters, whoId(c, w));

/** Someone or something that can hold goods. The treasury holds only coins. */
export function whoHolder(c: RuleContext, w: Who): Holder | undefined {
  const id = whoId(c, w);
  if (own(c.state.characters, id)) return { kind: 'character', id: id! };
  if (own(c.state.piles, id)) return { kind: 'pile', id: id! };
  return undefined;
}

export function mayUse(s: WorldState, actorId: Id | undefined, targetId: Id | undefined): boolean {
  if (!flag(s.rules, 'property.enforced')) return true;
  const owner = ownable(s, targetId)?.ownerId;
  return owner == null || owner === actorId;
}

const finite = (n: number): number => (Number.isFinite(n) ? n : 0);

export function evalExpr(c: RuleContext, e: Expr): number {
  spend(c);
  if (typeof e === 'number') return e;
  if ('val' in e) return num(c.state.rules, e.val);
  if ('arg' in e) { const v = own(c.args, e.arg); return typeof v === 'number' ? finite(v) : 0; }
  if ('stat' in e) {
    if (e.stat === 'coins' && e.of === 'treasury') return c.state.treasury;
    const p = whoCharacter(c, e.of);
    return !p ? 0 : e.stat === 'coins' ? p.coins : p.needs[e.stat];
  }
  if ('count' in e) { const h = whoHolder(c, e.of); return h ? countItem(c.state, h, e.count) : 0; }
  const a = evalExpr(c, e.a), b = evalExpr(c, e.b);
  switch (e.op) {
    case '+': return finite(a + b);
    case '-': return finite(a - b);
    case '*': return finite(a * b);
    case '/': return finite(a / b);
    case 'min': return Math.min(a, b);
    case 'max': return Math.max(a, b);
  }
}

export function evalCond(c: RuleContext, x: Cond): boolean {
  spend(c);
  if (typeof x === 'boolean') return x;
  if ('flag' in x) return flag(c.state.rules, x.flag);
  if ('may_use' in x) return mayUse(c.state, c.actorId, c.targetId);
  if ('all' in x) return x.all.every(y => evalCond(c, y));
  if ('any' in x) return x.any.some(y => evalCond(c, y));
  if ('not' in x) return !evalCond(c, x.not);
  const a = evalExpr(c, x.a), b = evalExpr(c, x.b);
  switch (x.cmp) {
    case '<': return a < b;
    case '<=': return a <= b;
    case '=': return a === b;
    case '>=': return a >= b;
    case '>': return a > b;
  }
}
