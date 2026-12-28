import { ACTION_NAMES, ActionSchema, MAX_PLAN, hourOf, own, type Action, type ActionError, type ActionName, type Building, type Character, type Id, type WorldState } from '@metaville/shared';
import { countItem, distance, explain, holderOf, mayUse, tile, usable } from '@metaville/sim';
import { aKind, barred, enough, nowhereToHave, oneLine, placeName, plenty } from './observe';
import { Rehearsal } from './rehearse';
import { MOST_PLANS } from './prompt';

export type Plan = { thought: string; actions: Action[] };
/** `missing` is what the answer named that is not there, if that is all that was wrong. */
type Wrong = { ok: false; why: string; missing?: string };
export type Reply = ({ ok: true } & Plan) | Wrong;
export type DaySummary = { summary: string; notes: { about: Id; text: string }[] };

type Loose = Record<string, unknown>;
export const isObject = (x: unknown): x is Loose => typeof x === 'object' && x !== null && !Array.isArray(x);
const line = (x: unknown, max: number): string => (typeof x === 'string' ? oneLine(x, max) : '');

/** The object in an answer, even with a few words or a fence around it. */
export function readObject(text: string): Loose | null {
  const from = text.indexOf('{'), to = text.lastIndexOf('}');
  for (const t of [text, text.slice(from, to + 1)]) {
    try { const x: unknown = JSON.parse(t); if (isObject(x)) return x; } catch { /* try the next */ }
  }
  return null;
}

/** Checks an answer against the rules of the game, mends small slips, and otherwise says what is wrong with it. */
export function readReply(s: WorldState, id: Id, text: string): Reply {
  const json = readObject(text);
  return json ? readPlan(s, id, json) : { ok: false, why: 'That was not valid json.' };
}

/** Each plan is judged on its own. One good one is enough. */
export function readPlans(s: WorldState, id: Id, text: string): { ok: true; plans: Plan[] } | Wrong {
  const json = readObject(text);
  if (!json) return { ok: false, why: 'That was not valid json.' };
  const read = (Array.isArray(json.plans) ? json.plans.slice(0, MOST_PLANS) : [json]).map((p: unknown) => (isObject(p) ? readPlan(s, id, p) : { ok: false as const, why: 'A plan must be an object.' }));
  const plans = read.flatMap(r => (r.ok ? [{ thought: r.thought, actions: r.actions }] : []));
  const missing = read.flatMap(r => (r.ok ? [] : [r.missing]));
  return plans.length > 0 ? { ok: true, plans } : { ok: false, ...(missing[0] !== undefined && missing.every(m => m === missing[0]) ? { missing: missing[0] } : {}), why: read.flatMap((r, i) => (r.ok ? [] : [`plans.${i}: ${r.why}`])).join(' ') || 'Give at least one plan in "plans".' };
}

/** Which plan was chosen, counted from 0. Anything but the bare number asked for is no choice. */
export function readChoice(text: string, of: number): number | null {
  let x: unknown;
  try { x = JSON.parse(text); } catch { return null; }
  const n = isObject(x) && Object.keys(x).length === 1 ? x.choice : null;
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= of ? n - 1 : null;
}

function readPlan(s: WorldState, id: Id, json: Loose): Reply {
  if (!Array.isArray(json.actions) || json.actions.length === 0) return { ok: false, why: 'Give at least one action in "actions".' };
  const actions: Action[] = [];
  for (const [i, raw] of json.actions.slice(0, MAX_PLAN).entries()) {
    const type = isObject(raw) ? raw.type : undefined;
    if (!isObject(raw) || !ACTION_NAMES.includes(type as ActionName)) return { ok: false, why: `actions.${i}: there is no action ${JSON.stringify(type ?? raw)?.slice(0, 60)}.` };
    const got = readAction(s, id, raw as Loose & { type: ActionName });
    if (typeof got === 'string') return { ok: false, why: `actions.${i} (${type}): ${got}.` };
    if ('missing' in got) return { ok: false, why: `actions.${i} (${type}): there is no "${got.missing}".`, missing: got.missing };
    actions.push(got);
  }
  const me = s.characters[id]!, awake = bedtime(s, me) ? actions : actions.filter(a => a.type !== 'sleep');
  if (awake.length === 0) return { ok: false, why: `It is only ${hourOf(s.tick)}:00 and you are not tired. Do something else than sleep.` };
  const { real, unpaid, why } = tried(s, id, awake);
  // Coins that come in on the way are not foreseen. Tobin said "five coins, as promised" with three in the purse.
  let left = me.coins;
  for (const a of awake) if ((real.includes(a) || unpaid.includes(a)) && a.type === 'trade' && 'give' in a && a.give.coins > 0 && (left -= a.give.coins) < 0)
    return { ok: false, why: `You have ${me.coins} coins and cannot give ${s.characters[a.targetId]!.name} ${me.coins - left}. Offer what you have, or say that you cannot pay yet.` };
  if (real.length === 0) return { ok: false, why };
  return { ok: true, thought: plainWords(s, id, line(json.thought, 200)), actions: real };
}
/** What may be otherwise by the time they get there. */
const PASSING = new Set<ActionError>(['asleep', 'busy']);
/** The part of a plan that can be done and makes sense, gone through step by step as it would go; and why the first of the others cannot be. */
function tried(s: WorldState, id: Id, plan: Action[]): { real: Action[]; unpaid: Action[]; why: string } {
  const r = new Rehearsal(s, id), real: Action[] = [], unpaid: Action[] = []; let why = '', lost = false;
  for (const asked of plan) {
    // Words planned for right after a deed are about it.
    if (lost && asked.type === 'talk') continue;
    lost = false;
    const a = placed(r.s, r.me, asked), senseless = pointless(r.s, r.me, a);
    if (senseless) { why ||= senseless; continue; }
    const error = r.do(a);
    if (!error || PASSING.has(error)) { real.push(a); continue; }
    if (error === 'no_coins') unpaid.push(asked);
    why ||= `${a.type === 'post_offer' && error === 'bad_target' ? 'There is no market here yet.' : explain(error, a)} (${a.type}) Do something that you can do now.`; lost = a.type !== 'talk';
  }
  return { real, unpaid, why };
}
/** Where no workshop is named, or one that is no use, the nearest they may work in will do. */
function placed(s: WorldState, me: Character, a: Action): Action {
  if (a.type !== 'craft' || !own(s.rules.recipes, a.recipe)?.building) return a;
  const to = own(s.buildings, a.targetId), kind = s.rules.recipes[a.recipe]!.building;
  if (to && (barred(s, me, to) || (to.kind === kind && usable(s, to)))) return a;
  const other = workshop(s, me.id, a.recipe); return other ? { ...a, targetId: other } : a;
}
/** Why there is no sense in it, though the rules might let them. */
function pointless(s: WorldState, me: Character, a: Action): string | null {
  if (a.type === 'craft') {
    const r = own(s.rules.recipes, a.recipe), out = r?.out ?? '', n = plenty(s, me, out), at = own(s.buildings, a.targetId), kind = r?.building;
    if (n > 0) return `You have ${n} ${out} unsold. Do something else than make more of it.`;
    if (at && barred(s, me, at)) return keptOut(s, me, at);
    if (kind && !(at?.kind === kind && usable(s, at))) {
      const all = Object.values(s.buildings).filter(b => b.kind === kind), theirs = all.find(b => usable(s, b)); if (theirs) return keptOut(s, me, theirs);
      return `${out[0]!.toUpperCase()}${out.slice(1)} takes ${aKind(kind)}, and ${all.some(b => !b.site) ? 'the one here has to be repaired first' : 'none stands here. Nobody can make it now'}. Do something else.`;
    }
  }
  if (a.type === 'trade' && 'want' in a && a.want.item !== null && nowhereToHave(s, a.want.item, me)) return `Nobody in town can sell you ${a.want.item}, and nobody can make it now. Do something else than ask for it.`;
  const paid = paidFor(s, me, a), item = paid || gathered(s, a), n = item ? enough(s, me, item, paid ? onTheWay(s, me, item, a) : 0) : 0;
  if (n === 0) return null;
  const mine = countItem(s, holderOf(me), item) === 0 && Object.values(s.offers).find(o => o.by === me.id && o.side === 'sell' && o.item === item);
  return mine ? `You have ${n} ${item} up for sale already. If you need it, take some back: ${JSON.stringify({ type: 'take_offer', offerId: mine.id, qty: 1 })}.` : `You have ${n} ${item} already${paid && countItem(s, holderOf(me), item) < n ? ', or on the way' : ''}. Do something else than ${paid ? 'buy' : 'get'} more.`;
}
const keptOut = (s: WorldState, me: Character, b: Building): string => `Only ${own(s.characters, b.ownerId)?.name ?? 'its owner'} may use ${placeName(s, b.id, me.id)}. Buy what is made there, or do something else.`;
/** What they have ordered or asked for against coins and may still get. Asking the same person again takes the place of asking before. */
const onTheWay = (s: WorldState, me: Character, item: string, a: Action): number =>
  Object.values(s.offers).reduce((n, o) => n + (o.by === me.id && o.side === 'buy' && o.item === item ? o.qty : 0), 0)
  + Object.values(s.proposals).reduce((n, p) => n + (p.kind === 'trade' && p.from === me.id && p.want.item === item && p.give.coins > 0 && !(a.type === 'trade' && 'want' in a && a.targetId === p.to) ? p.want.qty : 0), 0);
/** What they would get by gathering. Digging and sowing bring nothing yet. */
function gathered(s: WorldState, a: Action): string { const n = a.type === 'gather' ? own(s.nodes, a.targetId) : undefined; return n && !n.tilled ? own(s.rules.nodes, n.kind)?.item ?? '' : ''; }
/** What they would pay coins for by this, or nothing. */
function paidFor(s: WorldState, me: Character, a: Action): string {
  if (a.type === 'post_offer') return a.side === 'buy' ? a.item : '';
  if (a.type === 'take_offer') { const o = own(s.offers, a.offerId); return o && o.side === 'sell' && o.by !== me.id ? o.item : ''; }
  if (a.type !== 'trade') return '';
  if ('want' in a) return a.give.coins > 0 ? a.want.item ?? '' : '';
  const p = own(s.proposals, a.accept);
  return p?.kind === 'trade' && p.want.coins > 0 ? p.give.item ?? '' : '';
}
/** A plan lasts about an hour, so one made at eight may end in bed. Whole evenings were slept away before. */
const bedtime = (s: WorldState, c: Character): boolean => hourOf(s.tick) >= 20 || hourOf(s.tick) < 5 || c.needs.energy < 30 || (c.illUntil ?? c.hurtUntil) !== undefined;

/** Ids are for the game. Everyone watching reads the name of the person or place instead. */
export function plainWords(s: WorldState, by: Id, text: string): string {
  const out = text.replace(/(\s*\(\s*)?\b([bcjna]\d+)\b(\s*\))?/g, (all: string, open: string | undefined, id: string, close: string | undefined, at: number) => {
    const who = own(s.characters, id), place = own(s.buildings, id), thing = own(s.nodes, id)?.kind ?? own(s.creatures, id)?.species;
    if (!who && !place && !thing) return all;
    const before = text.slice(0, at).trimEnd().toLowerCase(), said = (who ? who.name : place ? place.kind : thing!).replaceAll('_', ' ');
    // "Oren (c13)" and "the mill b24" have said it already.
    if ((open && close) || before.endsWith(said.toLowerCase())) return open && !close ? all : '';
    return `${open ?? ''}${who ? who.name : place ? placeName(s, id, by) : `the ${said}`}${close ?? ''}`;
  });
  return line(out.replace(/ +([,.;:!?])/g, '$1'), 200);
}

const bundle = (x: unknown): unknown => (isObject(x) ? { item: x.item ?? null, qty: x.item == null ? 0 : x.qty ?? 1, coins: x.coins ?? 0 } : x);

function readAction(s: WorldState, id: Id, raw: Loose & { type: ActionName }): Action | { missing: string } | string {
  if (!s.rules.actions[raw.type].enabled) return 'not allowed by the laws';
  // Two actions come in more than one form, told apart by one field.
  const form = (['accept', 'pave', 'roadTo', 'road', 'area', 'officeId', 'siteId', 'repairId', 'furnishId'] as const).find(k => Object.hasOwn(raw, k)), forms = ActionSchema.options.filter(o => o.shape.type.value === raw.type);
  const schema = forms.find(o => form && form in o.shape) ?? forms[0]!;
  const x: Loose = {};
  for (const k of Object.keys(schema.shape)) if (Object.hasOwn(raw, k)) x[k] = raw[k];
  if ('why' in x) x.why = plainWords(s, id, line(x.why, 120)).slice(0, 120);
  if ('text' in x) x.text = plainWords(s, id, line(x.text, 200));
  if (raw.type === 'trade' && !form) { x.give = bundle(x.give); x.want = bundle(x.want); }
  if (raw.type === 'craft' && x.targetId === undefined) x.targetId = workshop(s, id, String(x.recipe));
  const parsed = schema.safeParse(x);
  if (!parsed.success) { const e = parsed.error.issues[0]!; return `${e.path.join('.') || 'form'}: ${e.message}`; }
  const a = parsed.data as Action, missing = unknownName(s, a);
  return missing === undefined ? a : { missing };
}

/** The nearest building where this recipe can be made. */
function workshop(s: WorldState, id: Id, recipe: string): Id | null {
  const kind = own(s.rules.recipes, recipe)?.building, me = tile(s.characters[id]!.pos);
  return Object.values(s.buildings).filter(b => b.kind === kind && usable(s, b) && mayUse(s, id, b.id)).sort((a, b) => distance(a.pos, me) - distance(b.pos, me))[0]?.id ?? null;
}

/** The first thing an action names that is not there. */
function unknownName(s: WorldState, a: Action): string | undefined {
  const r = s.rules, lacks = (name: string | null, ...tables: Record<string, unknown>[]): string | undefined => (name === null || tables.some(t => own(t, name) !== undefined) ? undefined : name);
  switch (a.type) {
    case 'gather': return lacks(a.targetId, s.nodes, s.piles);
    case 'craft': return lacks(a.recipe, r.recipes) ?? lacks(a.targetId, s.buildings);
    case 'build': return 'pave' in a ? undefined : 'roadTo' in a ? lacks(a.roadTo, s.buildings) : 'siteId' in a ? lacks(a.siteId, s.buildings) ?? lacks(a.inviteId ?? null, s.characters) : 'repairId' in a ? lacks(a.repairId, s.buildings) : 'furnishId' in a ? lacks(a.furnishId, s.buildings) : 'area' in a ? undefined : lacks(a.kind, r.buildings);
    case 'eat': case 'post_offer': return lacks(a.item, r.items);
    case 'give': return lacks(a.targetId, s.characters) ?? lacks(a.item, r.items);
    case 'trade': return 'accept' in a ? lacks(a.accept, s.proposals) : lacks(a.targetId, s.characters) ?? lacks(a.give.item, r.items) ?? lacks(a.want.item, r.items);
    case 'take_offer': return lacks(a.offerId, s.offers);
    case 'talk': return lacks(a.targetId, s.characters);
    case 'work_for': return a.employerId === 'treasury' ? undefined : lacks(a.employerId, s.characters);
    case 'befriend': case 'hunt': return lacks(a.targetId, s.creatures);
    case 'petition': return 'road' in a ? undefined : 'lawId' in a ? lacks(a.lawId, s.laws) : 'area' in a ? lacks(a.area, s.plan?.areas ?? {}) : lacks(a.officeId, s.offices ?? {}) ?? lacks(a.choiceId, s.characters);
    default: return undefined;
  }
}

export function readSummary(s: WorldState, id: Id, text: string): DaySummary | null {
  const json = readObject(text), summary = line(json?.summary, 400);
  if (!json || !summary) return null;
  const notes = (Array.isArray(json.notes) ? json.notes : []).flatMap((n: unknown) => {
    const about = isObject(n) ? n.about : null, note = isObject(n) ? line(n.text, 160) : '';
    return typeof about === 'string' && about !== id && own(s.characters, about) && note ? [{ about, text: note }] : [];
  });
  return { summary, notes: notes.slice(0, 5) };
}
