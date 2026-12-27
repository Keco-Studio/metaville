import { z } from 'zod';
import { own } from './own';
import { TERRAINS, type Terrain } from './world';

// The rules of the world, as data. The world mind may edit any of this; the engine only offers
// the fixed building blocks below, so no rule can run code, loop forever or reach outside the world.

export const ACTION_NAMES = [
  'move', 'gather', 'craft', 'build', 'eat', 'sleep', 'give', 'trade', 'post_offer', 'take_offer',
  'talk', 'work_for', 'befriend', 'hunt', 'petition', 'wait',
] as const;
export type ActionName = (typeof ACTION_NAMES)[number];

export const TRIGGER_EVENTS = [
  'day_start', 'hour_start', 'character_day', 'item_gathered', 'item_crafted', 'item_eaten',
  'item_sold', 'talked', 'building_built', 'character_collapsed',
] as const;
export type TriggerEvent = (typeof TRIGGER_EVENTS)[number];

export type Who = 'actor' | 'target' | 'target_owner' | 'treasury';
export type Expr =
  | number | { val: string } | { arg: string }
  | { stat: 'coins' | 'fed' | 'energy' | 'health'; of: Who }
  | { count: string; of: Who }
  | { op: '+' | '-' | '*' | '/' | 'min' | 'max'; a: Expr; b: Expr };
export type Cond =
  | boolean | { flag: string } | { cmp: '<' | '<=' | '=' | '>=' | '>'; a: Expr; b: Expr }
  | { all: Cond[] } | { any: Cond[] } | { not: Cond } | { may_use: 'target' };

/** The largest number a rule may hold, either side of zero. */
export const MAX_VALUE = 1_000_000;
const num = z.number().min(-MAX_VALUE).max(MAX_VALUE);
const count = z.number().int().min(0).max(1_000_000);
const positive = z.number().int().min(1).max(1_000_000);
const id = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/);
const key = z.string().regex(/^[a-z][a-z0-9_.]{0,59}$/);
const label = z.string().min(1).max(60);
const who = z.enum(['actor', 'target', 'target_owner', 'treasury']);
const terrain = z.enum(TERRAINS) as z.ZodType<Terrain>;

const ExprSchema: z.ZodType<Expr> = z.lazy(() => z.union([
  num,
  z.strictObject({ val: key }),
  z.strictObject({ arg: key }),
  z.strictObject({ stat: z.enum(['coins', 'fed', 'energy', 'health']), of: who }),
  z.strictObject({ count: id, of: who }),
  z.strictObject({ op: z.enum(['+', '-', '*', '/', 'min', 'max']), a: ExprSchema, b: ExprSchema }),
]));
const CondSchema: z.ZodType<Cond> = z.lazy(() => z.union([
  z.boolean(),
  z.strictObject({ flag: key }),
  z.strictObject({ cmp: z.enum(['<', '<=', '=', '>=', '>']), a: ExprSchema, b: ExprSchema }),
  z.strictObject({ all: z.array(CondSchema).max(20) }),
  z.strictObject({ any: z.array(CondSchema).max(20) }),
  z.strictObject({ not: CondSchema }),
  z.strictObject({ may_use: z.literal('target') }),
]));

const itemRef = z.union([id, z.strictObject({ arg: key })]);
export type ItemRef = z.infer<typeof itemRef>;

/** The shapes a new thing can have on screen. Others are drawn as the first. */
export const LOOKS = { species: ['round', 'long', 'tall', 'winged'], nodes: ['bush', 'stalk', 'mushroom', 'crystal'], buildings: ['cottage', 'hall', 'tower', 'stall'] } as const;
const colour = z.string().regex(/^#[0-9a-f]{6}$/i);
const LookSchema = z.strictObject({ shape: z.string().min(1).max(20), colour, accent: colour });
export type Look = z.infer<typeof LookSchema>;
/** For things invented after day one: what they are, and how to draw them. */
const invented = { about: z.string().min(1).max(160).optional(), look: LookSchema.optional() };

const EffectSchema = z.discriminatedUnion('do', [
  z.strictObject({ do: z.literal('transfer_item'), from: who, to: who, item: itemRef, qty: ExprSchema }),
  z.strictObject({ do: z.literal('transfer_coins'), from: who, to: who, amount: ExprSchema }),
  z.strictObject({ do: z.literal('create_item'), to: who, item: itemRef, qty: ExprSchema }),
  z.strictObject({ do: z.literal('destroy_item'), from: who, item: itemRef, qty: ExprSchema }),
  z.strictObject({ do: z.literal('mint_coins'), to: who, amount: ExprSchema }),
  z.strictObject({ do: z.literal('burn_coins'), from: who, amount: ExprSchema }),
  z.strictObject({ do: z.literal('change_need'), who, need: z.enum(['fed', 'energy', 'health']), by: ExprSchema }),
  z.strictObject({ do: z.literal('change_skill'), who, skill: id, by: ExprSchema }),
  z.strictObject({ do: z.literal('change_relationship'), a: who, b: who, by: ExprSchema }),
  z.strictObject({ do: z.literal('change_owner'), to: z.union([who, z.literal('nobody')]) }),
  z.strictObject({ do: z.literal('change_node'), by: ExprSchema }),
  z.strictObject({ do: z.literal('set_terrain'), to: terrain }),
  z.strictObject({ do: z.literal('set_value'), key, to: ExprSchema }),
  z.strictObject({ do: z.literal('announce'), text: z.string().min(1).max(200) }),
]);
export type Effect = z.infer<typeof EffectSchema>;

const actionRule = z.strictObject({
  enabled: z.boolean(), ticks: ExprSchema, requires: CondSchema, coins: ExprSchema, effects: z.array(EffectSchema).max(50),
});
const actions = z.strictObject(
  Object.fromEntries(ACTION_NAMES.map(n => [n, actionRule])) as Record<ActionName, typeof actionRule>,
);
const recordOf = <T extends z.ZodType>(k: z.ZodString, v: T) =>
  z.record(k, v).refine(r => Object.keys(r).length <= 200, 'at most 200 entries');

/** What someone who holds an office may do. build: have something built that belongs to everyone. plan: set ground aside for one use. */
export const OFFICE_POWERS = ['build', 'plan'] as const;
export type OfficePower = (typeof OFFICE_POWERS)[number];
/** Somebody decides for the town: how many, how they are chosen, for how many days, and what they may do. */
const OfficeSchema = z.strictObject({ name: label, chosenBy: z.enum(['vote', 'lot']), seats: positive.max(5), days: positive.max(30), powers: z.array(z.enum(OFFICE_POWERS)).min(1).max(OFFICE_POWERS.length), about: z.string().min(1).max(160).optional() });

export const RuleSetSchema = z.strictObject({
  values: recordOf(key, z.union([num, z.boolean()])),
  items: recordOf(id, z.strictObject({
    name: label, tags: z.array(id).max(10), feeds: count, heals: count, wearLimit: positive.nullable(), ...invented,
  })),
  nodes: recordOf(id, z.strictObject({
    item: id, max: positive, regrowPerDay: count, ticks: positive, skill: id, tool: id.nullable(), ...invented,
  })),
  recipes: recordOf(id, z.strictObject({
    in: z.record(id, positive), out: id, qty: positive, building: id.nullable(), ticks: positive, skill: id,
  })),
  buildings: recordOf(id, z.strictObject({
    name: label, w: positive.max(8), h: positive.max(8), cost: z.record(id, positive), decayPerDay: num.min(0), ...invented,
  })),
  /** `fierce` is the health it takes from whoever it hurts. Such a beast is hunted for what it drops, and makes no friends. */
  species: recordOf(id, z.strictObject({ name: label, habitat: terrain, eats: id, drops: id, helps: id, fierce: positive.max(60).optional(), ...invented })),
  actions,
  triggers: z.array(z.strictObject({
    id, on: z.enum(TRIGGER_EVENTS), when: CondSchema, effects: z.array(EffectSchema).max(500),
  })).max(100),
  /** There are none until a law makes one. */
  offices: z.record(id, OfficeSchema).refine(r => Object.keys(r).length <= 5, 'at most 5 offices').optional(),
});
export type RuleSet = z.infer<typeof RuleSetSchema>;

/** Values the engine reads, with the range each must stay in. Rules can add more. */
export const ENGINE_VALUES: Record<string, 'flag' | [min: number, max: number]> = {
  'property.enforced': 'flag',
  'property.min_condition': [0, 100],
  'food.spoil_days': [0, 1000],
  'tax.sale_percent': [0, 100],
  'needs.fed_per_day': [0, 10_000],
  'needs.energy_per_day': [0, 10_000],
  'needs.starve_per_day': [0, 10_000],
  'health.cold_percent': [0, 100],
  'move.ticks_per_tile': [1, 1000],
  'nature.growth': [0, 100],
  'offer.days': [0, 100],
  'work.public_wage': [0, 10_000],
  'town.spend_percent': [0, 100],
};

export type ParsedRules = { ok: true; rules: RuleSet } | { ok: false; errors: string[] };

const MAX_EXPR_DEPTH = 10;
/** Room for an expression of the greatest allowed depth inside a trigger's effect. */
const MAX_JSON_DEPTH = 20;

function tooDeep(json: unknown): boolean {
  let level: unknown[] = [json];
  for (let d = 0; level.length > 0; d++) {
    if (d > MAX_JSON_DEPTH) return true;
    level = level.flatMap(x => (x !== null && typeof x === 'object' ? Object.values(x) : []));
  }
  return false;
}

export function parseRules(json: unknown): ParsedRules {
  if (tooDeep(json)) return { ok: false, errors: [`nested deeper than ${MAX_JSON_DEPTH} levels`] };
  const out = RuleSetSchema.safeParse(json);
  if (!out.success) return { ok: false, errors: out.error.issues.map(i => `${i.path.join('.')}: ${i.message}`) };
  const errors = checkReferences(out.data);
  return errors.length > 0 ? { ok: false, errors } : { ok: true, rules: out.data };
}

function checkReferences(r: RuleSet): string[] {
  const errors: string[] = [];
  const bad = (path: string, what: string): void => { errors.push(`${path}: ${what}`); };
  const item = (path: string, x: string): void => { if (!own(r.items, x)) bad(path, `no item "${x}"`); };
  const building = (path: string, x: string): void => { if (!own(r.buildings, x)) bad(path, `no building "${x}"`); };

  const expr = (path: string, e: Expr, depth = 0): void => {
    if (depth > MAX_EXPR_DEPTH) return bad(path, `nested deeper than ${MAX_EXPR_DEPTH}`);
    if (typeof e === 'number' || 'arg' in e || 'stat' in e) return;
    if ('val' in e) { if (typeof own(r.values, e.val) !== 'number') bad(path, `no number "${e.val}"`); return; }
    if ('count' in e) return item(path, e.count);
    expr(path, e.a, depth + 1); expr(path, e.b, depth + 1);
  };
  const cond = (path: string, x: Cond, depth = 0): void => {
    if (depth > MAX_EXPR_DEPTH) return bad(path, `nested deeper than ${MAX_EXPR_DEPTH}`);
    if (typeof x === 'boolean' || 'may_use' in x) return;
    if ('flag' in x) { if (typeof own(r.values, x.flag) !== 'boolean') bad(path, `no flag "${x.flag}"`); return; }
    if ('cmp' in x) { expr(path, x.a, depth + 1); expr(path, x.b, depth + 1); return; }
    if ('not' in x) return cond(path, x.not, depth + 1);
    for (const y of 'all' in x ? x.all : x.any) cond(path, y, depth + 1);
  };
  const effects = (path: string, list: Effect[]): void => list.forEach((f, i) => {
    const p = `${path}.effects.${i}`;
    if ('item' in f && typeof f.item === 'string') item(p, f.item);
    if ('qty' in f) expr(p, f.qty);
    if ('amount' in f) expr(p, f.amount);
    if ('by' in f) expr(p, f.by);
    if (f.do === 'set_value') {
      expr(p, f.to);
      if (own(r.values, f.key) === undefined) bad(p, `no value "${f.key}"`);
    }
  });

  for (const [k, range] of Object.entries(ENGINE_VALUES)) {
    const v = own(r.values, k);
    if (range === 'flag') { if (typeof v !== 'boolean') bad(`values.${k}`, 'must be true or false'); }
    else if (typeof v !== 'number' || v < range[0] || v > range[1]) bad(`values.${k}`, `must be a number from ${range[0]} to ${range[1]}`);
  }
  for (const [k, n] of Object.entries(r.nodes)) {
    item(`nodes.${k}.item`, n.item);
    if (n.tool) item(`nodes.${k}.tool`, n.tool);
  }
  for (const [k, x] of Object.entries(r.recipes)) {
    for (const i of Object.keys(x.in)) item(`recipes.${k}.in.${i}`, i);
    item(`recipes.${k}.out`, x.out);
    if (x.building) building(`recipes.${k}.building`, x.building);
  }
  for (const [k, b] of Object.entries(r.buildings)) for (const i of Object.keys(b.cost)) item(`buildings.${k}.cost.${i}`, i);
  for (const [k, sp] of Object.entries(r.species)) { item(`species.${k}.eats`, sp.eats); item(`species.${k}.drops`, sp.drops); }
  for (const n of ACTION_NAMES) {
    const a = r.actions[n];
    expr(`actions.${n}.ticks`, a.ticks); expr(`actions.${n}.coins`, a.coins);
    cond(`actions.${n}.requires`, a.requires); effects(`actions.${n}`, a.effects);
  }
  r.triggers.forEach((t, i) => { cond(`triggers.${i}.when`, t.when); effects(`triggers.${i}`, t.effects); });
  if (new Set(r.triggers.map(t => t.id)).size < r.triggers.length) bad('triggers', 'ids must be unique');
  return errors;
}
