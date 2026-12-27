import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { checkModel } from '@metaville/minds';
import { consoleMailer, smtpMailer, type Mailer } from './accounts/mail';
import type { AdminSettings } from './admin';
import { billingPath } from './billing';

export type MindSettings = {
  key: string; url?: string; model?: string;
  /** Dollars a day. */
  cap?: number;
  /** A limit of its own for one stretch of running, across days and restarts. */
  run?: { id: string; limit: number };
  /** False if nobody is to change the world. */
  world?: boolean;
  /** Where spending is kept, if not in the usual place. */
  billing?: string;
};

/** The settings, with what is missing filled in from `.env` and the key from `.deepseek-key`. */
export function settings(env: NodeJS.ProcessEnv, folder: string, say: (line: string) => void): NodeJS.ProcessEnv {
  if (env.METAVILLE_KEY_FILES === 'off') return env;
  const out = { ...env }, read = (name: string): string => { const p = join(folder, name); return existsSync(p) ? readFileSync(p, 'utf8') : ''; };
  for (const [k, v] of Object.entries(parseEnv(read('.env')))) if (!out[k]?.trim()) out[k] = v;
  const file = read('.deepseek-key').trim();
  if (file && process.platform !== 'win32' && (statSync(join(folder, '.deepseek-key')).mode & 0o077) !== 0) say('Others on this computer can read .deepseek-key. To keep it to yourself: chmod 600 .deepseek-key');
  if (!out.DEEPSEEK_API_KEY?.trim()) out.DEEPSEEK_API_KEY = file;
  return out;
}

/** wild: open land, where everyone has a hut and a plot and everything else has to be built. settled: a town that is there already. */
export type Land = 'wild' | 'settled';
export function landFrom(env: NodeJS.ProcessEnv): Land {
  const land = env.METAVILLE_LAND?.trim() || 'wild';
  if (land !== 'wild' && land !== 'settled') throw new Error(`METAVILLE_LAND must be wild or settled, not ${land}`);
  return land;
}

/** What is true of one run of a day or a week, from its first moment to its last. */
export type Manifest = { run: string; phase: 'rehearsal' | 'full' | 'quick'; seed: number; residents: 10 | 11 | 25; hours: number; start: string; dailyCap: number; limit: number; /** Times faster than usual, for a quick test. The hours are counted as if it were not. */ speed?: number; /** How it began. Runs from before there was a choice began settled. */ land?: Land };
export const FASTEST = 10;
/** With this the program that keeps a town running is told that it must not be started again as it is. */
export const REFUSED = 78;

/** For the owner's page. */
export function adminFrom(env: NodeJS.ProcessEnv): AdminSettings {
  const password = env.METAVILLE_ADMIN_PASSWORD?.trim(), from = env.METAVILLE_ORIGIN?.trim() || (env.METAVILLE_MODE?.trim() === 'public' ? env.METAVILLE_PUBLIC_URL?.trim() : '');
  let origin = '';
  if (from) try { origin = new URL(from).origin; } catch { throw new Error(`METAVILLE_ORIGIN must be an address such as http://192.168.1.5:8797, not ${from}`); }
  if (origin === 'null') throw new Error(`METAVILLE_ORIGIN must begin with http:// or https://, not ${from}`);
  return { ...(password ? { password } : {}), ...(origin ? { origin } : {}) };
}

export type AccountSettings = {
  /** local: only for people at this computer. public: for the internet. */
  mode: 'local' | 'public';
  /** Whether new people may come in. */
  open: boolean;
  mailer: Mailer;
  /** Locks the keys people add. Without it they are lost with the program. */
  master?: Buffer;
  /** Where what they spend is written down, and where DeepSeek is found, if not in the usual places. */
  billing?: string;
  url?: string;
  /** Where the town is found, without a / at the end. Links in mails begin with it. */
  publicUrl?: string;
  /** Whether the town is behind a proxy of its own. */
  trustProxy?: boolean;
};
/** On the internet anyone can guess at the owner's password. */
const SHORTEST_PASSWORD = 12;
const HOME = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
/** For people who send in characters. Throws, in plain words and without repeating what was set, if something is missing or unsafe. */
export function accountsFrom(env: NodeJS.ProcessEnv): AccountSettings {
  const get = (name: string): string => env[name]?.trim() ?? '', mode = get('METAVILLE_MODE') || 'local', signups = get('METAVILLE_SIGNUPS') || 'closed', at = get('METAVILLE_PUBLIC_URL') || (mode === 'local' ? get('METAVILLE_DEV_PAGE') : ''), host = get('METAVILLE_HOST');
  if (mode !== 'local' && mode !== 'public') throw new Error('METAVILLE_MODE must be local or public');
  if (signups !== 'open' && signups !== 'closed') throw new Error('METAVILLE_SIGNUPS must be open or closed');
  let url: URL | undefined;
  if (at) try { url = new URL(at); } catch { throw new Error('METAVILLE_PUBLIC_URL must be an address such as https://town.example'); }
  const proxy = get('METAVILLE_TRUST_PROXY') || '0';
  if (proxy !== '0' && proxy !== '1') throw new Error('METAVILLE_TRUST_PROXY must be 1, if the town is behind a proxy of its own, or left out');
  const open = signups === 'open', publicUrl = url?.origin, trustProxy = proxy === '1';
  if (mode === 'local') {
    if (open && host && !HOME.has(host)) throw new Error('With METAVILLE_SIGNUPS=open and METAVILLE_MODE=local the town can only be reached from this computer, so leave METAVILLE_HOST out');
    if (url && !HOME.has(url.hostname)) throw new Error('METAVILLE_PUBLIC_URL can only be somewhere else with METAVILLE_MODE=public');
    return { mode, open, trustProxy, mailer: consoleMailer, ...(publicUrl ? { publicUrl } : {}) };
  }
  const missing = ['METAVILLE_PUBLIC_URL', 'METAVILLE_SMTP_URL', 'METAVILLE_MAIL_FROM', 'METAVILLE_MASTER_KEY', 'METAVILLE_ADMIN_PASSWORD'].filter(n => !get(n));
  if (missing.length > 0) throw new Error(`METAVILLE_MODE=public also needs ${missing.join(', ')}`);
  if (get('METAVILLE_ADMIN_PASSWORD').length < SHORTEST_PASSWORD) throw new Error(`METAVILLE_ADMIN_PASSWORD must have at least ${SHORTEST_PASSWORD} letters when METAVILLE_MODE=public`);
  if (url!.protocol !== 'https:') throw new Error('METAVILLE_PUBLIC_URL must begin with https:// when METAVILLE_MODE=public');
  let mailer: Mailer;
  try { if (!/^smtps?:$/.test(new URL(get('METAVILLE_SMTP_URL')).protocol)) throw new Error(); mailer = smtpMailer(get('METAVILLE_SMTP_URL'), get('METAVILLE_MAIL_FROM')); } catch { throw new Error('METAVILLE_SMTP_URL must look like smtps://name:password@mail.example'); }
  return { mode, open, trustProxy, mailer, publicUrl: publicUrl! };
}

function dollars(name: string, text: string | undefined): number {
  const n = Number(text);
  if (!text?.trim() || !Number.isFinite(n) || n <= 0) throw new Error(`${name} must be a number of dollars above 0, not "${text ?? ''}"`);
  return n;
}

/** Undefined without a key. Throws, in plain words, if a setting makes no sense. */
export function mindsFrom(env: NodeJS.ProcessEnv): MindSettings | undefined {
  const key = env.DEEPSEEK_API_KEY?.trim();
  if (!key) return undefined;
  const model = env.METAVILLE_MODEL?.trim() || 'deepseek-flash', url = env.METAVILLE_DEEPSEEK_URL?.trim(), run = env.METAVILLE_RUN?.trim();
  checkModel(model);
  return {
    key, model, world: env.METAVILLE_WORLD_MIND?.trim() !== 'off', billing: billingPath(env), cap: env.METAVILLE_DAILY_CAP === undefined ? 10 : dollars('METAVILLE_DAILY_CAP', env.METAVILLE_DAILY_CAP),
    ...(url ? { url } : {}), ...(run ? { run: { id: run, limit: dollars('METAVILLE_RUN_LIMIT', env.METAVILLE_RUN_LIMIT) } } : {}),
  };
}
