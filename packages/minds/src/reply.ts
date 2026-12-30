import { ACTION_NAMES, ActionSchema, MAX_PLAN, hourOf, own, type Action, type ActionError, type ActionName, type Building, type Character, type Id, type WorldState } from '@metaville/shared';
import { feeFor, countItem, distance, explain, holderOf, mayUse, tile, usable } from '@metaville/sim';
import { aKind, barred, enough, nowhereToHave, oneLine, placeName, plenty } from './observe';
import { tried, workshop } from './sense';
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
  const me = s.characters[id]!, bed = bedtime(s, me), awake: Action[] = []; let lost = false;
  // What they say right after a sleep is about it.
  for (const a of actions) { if (a.type === 'sleep' && !bed) lost = true; else if (!lost || a.type !== 'talk') { lost = false; awake.push(a); } }
  if (awake.length === 0) return { ok: false, why: `It is only ${hourOf(s.tick)}:00 and you are not tired. Do something else than sleep.` };
  const { real, broke, why } = tried(s, id, awake);
  // Tobin said "five coins, as promised" with three in the purse.
  if (broke?.a.type === 'trade' && 'give' in broke.a)
    return { ok: false, why: `You ${broke.coins === me.coins ? 'have' : 'would have'} ${broke.coins} coins${broke.coins === me.coins ? '' : ' by then'} and cannot give ${s.characters[broke.a.targetId]!.name} ${broke.a.give.coins}${broke.coins < broke.a.give.coins ? '' : feeFor(s, id, broke.a) > 0 ? `, as handing it over costs ${feeFor(s, id, broke.a)} more` : ', as something else has to be paid before that'}. Offer what you have, or say that you cannot pay yet.` };
  if (real.length === 0) return { ok: false, why };
  return { ok: true, thought: plainWords(s, id, line(json.thought, 200)), actions: real };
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
  const form = (['accept', 'pave', 'roadTo', 'road', 'area', 'officeId', 'siteId', 'repairId', 'furnishId', 'enlargeId', 'gardenId', 'flowersId', 'snowmanId', 'buildingId'] as const).find(k => Object.hasOwn(raw, k)), forms = ActionSchema.options.filter(o => o.shape.type.value === raw.type);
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

/** The first thing an action names that is not there. */
function unknownName(s: WorldState, a: Action): string | undefined {
  const r = s.rules, lacks = (name: string | null, ...tables: Record<string, unknown>[]): string | undefined => (name === null || tables.some(t => own(t, name) !== undefined) ? undefined : name);
  switch (a.type) {
    case 'gather': return lacks(a.targetId, s.nodes, s.piles);
    case 'craft': return lacks(a.recipe, r.recipes) ?? lacks(a.targetId, s.buildings);
    case 'build': return 'pave' in a ? undefined : 'roadTo' in a ? lacks(a.roadTo, s.buildings) : 'siteId' in a ? lacks(a.siteId, s.buildings) ?? lacks(a.inviteId ?? null, s.characters) : 'repairId' in a ? lacks(a.repairId, s.buildings) : 'furnishId' in a ? lacks(a.furnishId, s.buildings) : 'enlargeId' in a ? lacks(a.enlargeId, s.buildings) : 'gardenId' in a ? lacks(a.gardenId, s.buildings) : 'flowersId' in a ? lacks(a.flowersId, s.buildings) : 'snowmanId' in a ? lacks(a.snowmanId, s.buildings) : 'area' in a ? undefined : lacks(a.kind, r.buildings);
    case 'eat': case 'post_offer': return lacks(a.item, r.items);
    case 'give': return lacks(a.targetId, s.characters) ?? lacks(a.item, r.items);
    case 'trade': return 'accept' in a ? lacks(a.accept, s.proposals) : 'buildingId' in a ? lacks(a.buildingId, s.buildings) : lacks(a.targetId, s.characters) ?? lacks(a.give.item, r.items) ?? lacks(a.want.item, r.items);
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
