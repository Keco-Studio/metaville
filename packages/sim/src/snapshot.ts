import type { Character, WorldState } from '@metaville/shared';
import type { Talk } from './costs';
import { namePieces } from './furnish';
import { writeDownJobs } from './market';
import { RESERVE } from './principles';
import { RESIDENTS } from './residents';

export const cloneState = (s: WorldState): WorldState => structuredClone(s);
export const serialize = (s: WorldState): string => JSON.stringify(s);
/** Fields added since the first saved worlds are filled in here, so older saves keep working. */
export function deserialize(text: string): WorldState {
  const s = JSON.parse(text) as WorldState;
  // Petitions came with laws.
  if (!(s.laws as unknown)) { s.laws = {}; s.rules.actions.petition.enabled = true; }
  s.rules.actions.hunt ??= { ...s.rules.actions.befriend, ticks: 400 };
  s.weather ??= { kind: 'clear', untilTick: 0 }; s.season ??= 'summer'; s.disasters ??= {}; s.lastDisaster ??= null;
  s.rules.values['health.cold_percent'] ??= 20; s.rules.values['town.spend_percent'] ??= 30;
  for (const c of Object.values(s.characters)) {
    c.avoid ??= {}; c.thought ??= ''; c.lodged ??= false; c.joined ??= false;
    // For one version small talk was marked on the speaker. Only what habit was saying then can be told from words of their own.
    const old = c as Character & { chat?: string }, a = c.current?.action;
    if (old.chat !== undefined) { for (const x of [a, ...c.plan]) if (x?.type === 'talk' && x.text === old.chat && c.driver === 'routine') (x as Talk).small = true; delete old.chat; }
    const r = c.personality === '' ? RESIDENTS.find(x => x.name === c.name) : undefined;
    if (r) { c.personality = r.personality; c.goals = [...r.goals]; }
  }
  // For one version it was written down what the town had left for the day, not what it had spent: so much that no more is left now than then.
  const old = s.shopping as { left?: number; spent?: number } | undefined, share = Number(s.rules.values['town.spend_percent']) / 100;
  if (old && old.spent === undefined) { old.spent = share < 1 ? Math.max(0, Math.ceil((Math.floor(Math.max(0, s.treasury - RESERVE) * share) - (old.left ?? 0)) / (1 - share) - 1e-9)) : 0; delete old.left; }
  writeDownJobs(s); namePieces(s); return s;
}

/** cyrb53 over the saved form. For spotting differences, not for security. */
export function hashState(s: WorldState): string {
  const text = serialize(s);
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(16);
}
