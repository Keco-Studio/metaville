import type { WorldEvent } from '@metaville/shared';

/** What the server tells signed-in people about themselves. */
export type Me = {
  email: string; tick: number; state: 'waiting' | 'living' | 'paused' | 'lodged' | 'left'; characterId: string | null; hasKey: boolean; keyAdded: number | null; limit: number; least: number; most: number; spentToday: number; estimate: { perDay: number; from: 'own' | 'usual' };
  trouble: 'key' | 'balance' | 'limit' | null; troubleSince: number | null; instructions: string; thinking: boolean;
  character: { name: string; job: string; look: Look; personality: string; goals: string[]; coins: number; status: string } | null;
  gift: { kit: boolean; coins: number } | null; wait: Wait | null; preview: { kit: boolean; coins: number; wait: Omit<Wait, 'place'> | null } | null; events: WorldEvent[]; names: Record<string, string>;
};
export type Look = { hair: string; shirt: string };
export type Wait = { reason: string; until: number | null; place: number };
export type Answer<T = object> = { status: number; json: T; error: string; fields: Record<string, string> };

export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
export const value = (id: string): string => $<HTMLInputElement>(id).value;
export const usd = (n: number): string => (n > 0 && n < 0.01 ? 'less than a cent' : `$${n.toFixed(2)}`);
export const day = (ms: number): string => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
export const at = (ms: number): string => `${day(ms)}, ${new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;

export async function call<T = object>(method: string, what = '', body?: object): Promise<Answer<T>> {
  try {
    const r = await fetch(`/api/me${what && `/${what}`}`, { method, ...(body || method !== 'GET' ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) } : {}) }), json = await r.json().catch(() => ({}));
    return { status: r.status, json, error: r.ok ? '' : json.error ?? 'Something went wrong. Please try again.', fields: json.fields ?? {} };
  } catch { return { status: 0, json: {} as T, error: 'The town cannot be reached. Please try again in a moment.', fields: {} }; }
}
export function say(text: string, wrong = false): void { $('said').textContent = text; $('said').classList.toggle('wrong', wrong); }

/** Puts what is wrong beside each field, takes away what is right again, and goes to the first. */
export function mark(form: HTMLElement, fields: Record<string, string>): void {
  let first: HTMLElement | null = null;
  for (const p of form.querySelectorAll<HTMLElement>('p.wrong')) {
    const name = p.id.replace(/-wrong$/, ''), text = fields[name] ?? '', field = form.querySelector<HTMLElement>(`#${name === 'look' ? 'hair' : name}`), input = field?.matches('input, select, textarea') ? field : field?.querySelector<HTMLElement>('input') ?? null;
    p.textContent = text;
    if (text) input?.setAttribute('aria-invalid', 'true'); else input?.removeAttribute('aria-invalid');
    if (text) { const box = p.closest('details'); if (box) box.open = true; first ??= input; }
  }
  first?.focus();
}
/** Keeps a button from being pressed twice while it works. */
export function on(form: HTMLElement, work: () => Promise<unknown>): void {
  (form as HTMLFormElement).onsubmit = async e => {
    e.preventDefault();
    const buttons = [...form.querySelectorAll('button')]; buttons.forEach(b => { b.disabled = true; }); say('One moment.');
    try { await work(); } finally { buttons.forEach(b => { b.disabled = false; }); if ($('said').textContent === 'One moment.') say(''); }
  };
}
/** With the town's own art. */
const pending = new WeakMap<HTMLCanvasElement, object>();
export function portrait(canvas: HTMLCanvasElement, c: { name: string; job: string; look: Look }): void {
  const ticket = {};
  pending.set(canvas, ticket);
  // Rapid name/colour changes can finish decoding in a different order.
  void import('./three/portraits').then(async ({ preview }) => {
    if (pending.get(canvas) !== ticket) return;
    const image = new Image();
    image.src = preview({ id: 'j', ...c });
    await image.decode();
    if (pending.get(canvas) !== ticket) return;
    canvas.width = image.width; canvas.height = image.height;
    canvas.getContext('2d')!.drawImage(image, 0, 0);
  }).catch(() => {
    // Account access still works on devices that cannot draw the town.
    if (pending.get(canvas) === ticket) canvas.style.backgroundImage = 'url(/crest.svg)';
  });
}
export const goalsIn = (box: HTMLElement): string[] => [...box.querySelectorAll('input')].map(i => i.value.trim()).filter(g => g !== '');
export const setGoals = (box: HTMLElement, goals: string[]): void => [...box.querySelectorAll('input')].forEach((x, i) => { x.value = goals[i] ?? ''; });
export function waiting(w: Omit<Wait, 'place'> & { place?: number }): string {
  const when = w.until ? ` That is on ${at(w.until)} at the latest.` : '', place = w.place && w.place > 1 ? ` There are ${w.place - 1} waiting before you.` : '';
  switch (w.reason) {
    case 'soon': return 'They are on their way.';
    case 'full': return `The town is full. They move in as soon as someone leaves.${place}`;
    case 'kits': return `Many people came this week, and the town has no more gifts to give for now.${when}${place}`;
    case 'address': return `Two people came from your network today already. They move in when a day has passed.${when}`;
    case 'cooldown': return `Someone of yours left town not long ago. They move in a day after that.${when}`;
    case 'name': return 'Someone with that name moved in just before them. Please choose another name.';
    default: return 'Something went wrong while they moved in. Please send them again.';
  }
}
