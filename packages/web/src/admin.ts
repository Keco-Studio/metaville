import { TICKS_PER_DAY, TICKS_PER_HOUR } from '@metaville/shared';
import { lawWords, type Changed } from './lawWords';
import { until, when } from './panel';
import { whatChanged } from './tabs';

type Numbers = { collapsed: number; fed: number; sales: number; treasury: number };
type Status = {
  tick: number; oldest: number; paused: boolean; behindMs: number; messages: { at: number; text: string }[]; people: number; thinking: number; collapsed: number;
  spending: { cap: number; today: number; residents: number; world: number; run: { id: string; limit: number; spent: number } | null } | null;
  reviews: { tick: number; text: string }[]; ideas: { tick: number; text: string }[];
  audits: { tick: number; tried: number; skipped: number; findings: { id: string; principle: string; question: string; evidence: string }[] }[];
  pending: { id: string; title: string; reason: string; prediction: string; major: boolean; effectTick: number; petitions: { stance: string }[]; changes: Changed[] }[];
  reports: { event: number; name: string; tick: number; text: string; times: number; sentIn: boolean }[]; suspended: { account: string; name: string; reason: string; at: number }[];
  /** Asked for, and done when the world goes on. */
  waiting: string[];
  past: { id: string; title: string; reason: string; prediction: string; outcome: string; tick: number; before: Numbers | null; after: { day1: Numbers | null; day3: Numbers | null } }[];
};

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T, value = (id: string): string => $<HTMLInputElement>(id).value;
const EVERY_MS = 3000;
/** What came from the town goes in as text, never as HTML. */
const p = (text: string, name = ''): HTMLElement => { const e = document.createElement('p'); e.textContent = text; e.className = name; return e; };
const usd = (n: number): string => `$${n.toFixed(n > 0 && n < 0.01 ? 4 : 2)}`;

function complain(text: string): void { $('error').textContent = text; $('error').hidden = text === ''; }

async function ask(method: string, what: string, body?: object): Promise<{ status: number; json: any }> {
  try {
    const r = await fetch(`/admin/api/${what}`, { method, ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    return { status: r.status, json: await r.json().catch(() => ({})) };
  } catch { return { status: 0, json: { error: 'The world does not answer. Is it running?' } }; }
}
/** Does something, then shows how things stand. */
async function act(what: string, body: object = {}): Promise<boolean> {
  const r = await ask('POST', what, body);
  complain(r.status === 200 ? '' : r.json.error ?? 'That did not work.');
  await look(r.status !== 200);
  return r.status === 200;
}

async function look(keepError = false): Promise<void> {
  const { status, json } = await ask('GET', 'status');
  if (status === 0) return complain(json.error);
  $('enter').hidden = status === 200; $('inside').hidden = status !== 200;
  if (status !== 200) return;
  if (!keepError && $('error').textContent!.includes('does not answer')) complain('');
  show(json as Status);
}

const drawn = new Map<string, string>();
/** Fills a list, but only if it has changed, so a button is never pulled away under a finger. */
function list(id: string, items: { lines: string[]; /** For who wants to know to the letter. */ exact?: string; button?: [text: string, press: () => void]; more?: [text: string, press: () => void][] }[]): void {
  const key = JSON.stringify(items.map(i => ({ ...i, more: i.more?.map(b => b[0]) })));
  if (drawn.get(id) === key) return;
  drawn.set(id, key);
  $(id).replaceChildren(...items.map(({ lines: [first, ...rest], exact, button, more = [] }) => {
    const li = document.createElement('li'); li.append(p(first!, rest.length > 0 ? 'title' : ''), ...rest.map(l => p(l)));
    if (exact) { const more = document.createElement('details'), title = document.createElement('summary'); title.textContent = 'Exactly'; more.append(title, p(exact)); li.append(more); }
    for (const [text, press] of [...(button ? [button] : []), ...more]) { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.onclick = press; li.append(b, ' '); }
    return li;
  }), ...(items.length === 0 ? [p('None yet.')] : []));
}
const sure = (text: string, what: string, body: object): void => { if (confirm(text)) void act(what, body); };

function show(s: Status): void {
  $('health').replaceChildren(p(`${s.paused ? 'Paused' : 'Running'}. ${when(s.tick)} (tick ${s.tick})${s.behindMs > 1000 ? `, ${(s.behindMs / 1000).toFixed(1)} s behind` : ''}`),
    p(`${s.people} people, ${s.thinking} thinking for themselves, ${s.collapsed} collapsed`), ...s.messages.slice(-5).map(m => p(`${new Date(m.at).toLocaleTimeString()}: ${m.text}`)));
  $('pause').textContent = s.paused ? 'Resume' : 'Pause'; $('pause').onclick = () => void act(s.paused ? 'resume' : 'pause');
  const m = s.spending; $('cap').hidden = !m;
  $('spending').replaceChildren(...(m ? [p(`${usd(m.today)} of ${usd(m.cap)} today: residents ${usd(m.residents)}, world mind ${usd(m.world)}`), ...(m.run ? [p(`This run (${m.run.id}): ${usd(m.run.spent)} of ${usd(m.run.limit)}`)] : [])] : [p('Minds are off, so nothing is spent.')]));
  list('reports', s.reports.map(r => ({
    lines: [`${r.name}: "${r.text}"`, `${when(r.tick)}, reported by ${r.times} ${r.times === 1 ? 'person' : 'people'}`],
    more: [['Hide', () => void act('hide', { event: r.event })], ['Leave it', () => void act('dismiss', { event: r.event })],
      ...(r.sentIn ? [['Suspend', () => { const reason = prompt(`Shut out whoever sent in ${r.name}? They are told this reason:`); if (reason !== null) void act('suspend', { event: r.event, reason }); }] as [string, () => void]] : [])],
  })));
  list('suspended', s.suspended.map(x => ({ lines: [x.name, `${new Date(x.at).toLocaleDateString()}: ${x.reason}`], button: ['Let them back', () => void act('lift', { account: x.account })] })));
  list('pending', s.pending.map(l => ({
    lines: [l.title, `${l.major ? 'Major' : 'Small'}, takes effect ${until(l.effectTick - s.tick)}. ${l.reason}`, `Promise: ${l.prediction}`, `${l.petitions.filter(x => x.stance === 'for').length} for, ${l.petitions.filter(x => x.stance === 'against').length} against`, ...l.changes.map(lawWords), ...(s.waiting.includes(l.id) ? ['Will be withdrawn when the world goes on.'] : [])],
    exact: JSON.stringify(l.changes.map(({ was: _, ...c }) => c)),
    ...(s.waiting.includes(l.id) ? {} : { button: ['Withdraw', () => sure(`Withdraw "${l.title}"?`, 'withdraw', { lawId: l.id })] as [string, () => void] }),
  })));
  list('past', s.past.map(l => ({
    lines: [l.title, `${l.outcome}, ${when(l.tick)}. ${l.reason}`, `Promise: ${l.prediction}`, ...(l.before && l.after.day1 ? [`After a day: ${whatChanged(l.before, l.after.day1)}`] : []), ...(l.before && l.after.day3 ? [`After three days: ${whatChanged(l.before, l.after.day3)}`] : []), ...(s.waiting.includes(l.id) ? ['Will be repealed when the world goes on.'] : [])],
    ...(l.outcome === 'enacted' && !s.waiting.includes(l.id) ? { button: ['Repeal', () => sure(`Repeal "${l.title}"? The rules go back at once. What happened stays.`, 'repeal', { lawId: l.id })] as [string, () => void] } : {}),
  })));
  list('reviews', [...s.reviews].reverse().map(r => ({ lines: [`${when(r.tick)}: ${r.text}`] }))); list('ideas', [...s.ideas].reverse().map(r => ({ lines: [r.text] })));
  // The last morning in full; of the ones before, only those that found something.
  list('audits', [...s.audits].reverse().filter((a, i) => i === 0 || a.findings.length > 0).map(a => ({ lines: [
    `${when(a.tick)}: ${a.tried} silly things tried in a copy of the town, ${a.findings.length === 0 ? 'and none of them worked' : `${a.findings.length} worked`}`,
    ...a.findings.map(f => `${f.question} Yes: ${f.evidence} (${f.principle}).`), ...(a.skipped > 0 ? [`${a.skipped} could not be tried here`] : [])] })));
  $('range').textContent = `From ${when(s.oldest)} to ${when(s.tick)}.`;
}

const form = (id: string, send: () => Promise<unknown>): void => { const f = $(id) as HTMLFormElement; f.onsubmit = e => { e.preventDefault(); void send(); }; };
$('enter').querySelector('form')!.onsubmit = e => { e.preventDefault(); void act('login', { password: value('password') }).then(() => { $<HTMLInputElement>('password').value = ''; }); };
form('cap', () => act('cap', { dollars: Number(value('dollars')) }));
form('rewind', async () => { if (await act('rewind', { tick: (Number(value('day')) - 1) * TICKS_PER_DAY + Number(value('hour')) * TICKS_PER_HOUR, confirm: value('confirm') })) $<HTMLInputElement>('confirm').value = ''; });
void look();
setInterval(() => { if (!$('inside').hidden) void look(true); }, EVERY_MS);
