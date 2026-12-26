import { JOBS } from '@metaville/shared';
import { $, call, goalsIn, mark, on, portrait, say, setGoals, usd, value, waiting, type Me } from './mine';

type Draft = { request: string; name: string; hair: string; shirt: string; job: string; personality: string; goals: string[]; instructions: string; dollars: string; step: Step };
type Step = 'character' | 'key' | 'check';
const HAIR = { Brown: '#5b3a29', Blond: '#e0b04c', Black: '#2e2a33', Red: '#a34e2b', Grey: '#8a8f98', Violet: '#7a4b8c', Copper: '#d98c5f', White: '#e6e0d4' };
const SHIRT = { Red: '#d2574a', Blue: '#4d7fc4', Green: '#5a9e57', Violet: '#9560b0', Orange: '#dd9a3c', Teal: '#3f9a9a', Pink: '#c45d8a', Grey: '#6b6f7d' };
const STEPS: Step[] = ['character', 'key', 'check'], KEEP = 'metaville-draft', POLL_MS = 1000;

const some = <T>(of: T[]): T => of[Math.floor(Math.random() * of.length)]!;
/** Kept in this tab until they are sent, so that nothing typed is lost. The key is never part of it. */
const draft: Draft = { request: crypto.randomUUID(), name: '', hair: some(Object.values(HAIR)), shirt: some(Object.values(SHIRT)), job: some([...JOBS]), personality: '', goals: [], instructions: '', dollars: '1', step: 'character', ...(JSON.parse(sessionStorage.getItem(KEEP) ?? '{}') as Partial<Draft>) };
const keep = (): void => sessionStorage.setItem(KEEP, JSON.stringify(draft));
const formOf = () => ({ name: draft.name, look: { hair: draft.hair, shirt: draft.shirt }, job: draft.job, personality: draft.personality, goals: draft.goals });
let me: Me | null = null;

function show(what: 'welcome' | 'waiting' | Step, focus = true): void {
  for (const id of ['welcome', 'waiting', ...STEPS]) $(id).hidden = id !== what;
  const n = STEPS.indexOf(what as Step);
  $('step').hidden = n < 0; $('step').textContent = `Step ${n + 1} of ${STEPS.length}: ${['who they are', 'your key', 'one last look'][n]}`;
  if (n >= 0) { draft.step = what as Step; keep(); }
  if (focus) { scrollTo(0, 0); $('title').focus(); }
}
const paint = (): void => { for (const id of ['portrait', 'portrait2']) portrait($<HTMLCanvasElement>(id), formOf()); };

function swatches(id: 'hair' | 'shirt', of: Record<string, string>): void {
  const box = document.createElement('div'); box.className = 'swatches';
  for (const [name, colour] of Object.entries(of)) {
    const label = document.createElement('label'), i = document.createElement('input'), dot = document.createElement('span');
    i.type = 'radio'; i.name = id; i.value = colour; i.checked = draft[id] === colour; i.setAttribute('aria-label', name); dot.style.background = colour;
    i.onchange = () => { draft[id] = colour; keep(); paint(); };
    label.append(i, dot); box.append(label);
  }
  $(id).append(box);
}
swatches('hair', HAIR); swatches('shirt', SHIRT);
$('job').append(...JOBS.map(j => { const o = document.createElement('option'); o.value = j; o.textContent = j.charAt(0).toUpperCase() + j.slice(1); return o; }));
for (const id of ['name', 'job', 'personality', 'instructions', 'dollars'] as const) { $<HTMLInputElement>(id).value = draft[id]; $(id).oninput = () => { draft[id] = value(id); keep(); if (id === 'name' || id === 'job') paint(); }; }
setGoals($('goals'), draft.goals); $('goals').oninput = () => { draft.goals = goalsIn($('goals')); keep(); };
if (draft.instructions) $<HTMLDetailsElement>('private').open = true;
paint();

on($('character'), async () => {
  const r = await call('POST', 'check', { form: formOf(), instructions: draft.instructions });
  if (gone(r.status)) return;
  mark($('character'), r.fields); say(r.error, r.error !== '');
  if (r.status === 200) { await look(); show('key'); }
});
on($('key'), async () => {
  const wrong: Record<string, string> = {}, secret = $<HTMLInputElement>('secret'), key = secret.value.trim(), dollars = Number(draft.dollars);
  if (!key && !me?.hasKey) wrong.key = 'Please add your DeepSeek key.'; else if (key && !$<HTMLInputElement>('key-agreed').checked) wrong.key = 'Please confirm below that the key may be tried and used.';
  if (!wrong.key) {
    const l = await call('POST', 'limit', { dollars }); if (gone(l.status)) return;
    if (l.error) wrong.dollars = l.error;
    else if (key) { const r = await call('POST', 'key', { key, agreed: true }); secret.value = ''; if (gone(r.status)) return; if (r.error) wrong.key = r.error; else $<HTMLInputElement>('key-agreed').checked = false; }
  }
  $('key-wrong').textContent = wrong.key ?? ''; $('dollars-wrong').textContent = wrong.dollars ?? '';
  if (wrong.key || wrong.dollars) { say(''); $(wrong.key ? 'secret' : 'dollars').focus(); return; }
  await look(); summary(); say(''); show('check');
});
on($('check'), async () => {
  const agreed = $<HTMLInputElement>('agreed').checked;
  $('agreed-wrong').textContent = agreed ? '' : 'Please confirm that you have read this.';
  if (!agreed) return say('');
  const r = await call('POST', 'character', { request: draft.request, form: formOf(), instructions: draft.instructions, agreed });
  if (gone(r.status)) return;
  if (Object.keys(r.fields).length > 0) { show('character'); mark($('character'), r.fields); return say(r.error, true); }
  if (r.error) return say(r.error, true);
  sessionStorage.removeItem(KEEP); say(''); await wait();
});
for (const b of document.querySelectorAll<HTMLButtonElement>('button.back')) b.onclick = () => { say(''); show(STEPS[STEPS.indexOf(draft.step) - 1]!); };

/** Signed out in the meantime. What was typed is still there afterwards. */
function gone(status: number): boolean { if (status === 401) { say('You are not signed in any more. What you typed is kept in this tab.', true); show('welcome'); } return status === 401; }
async function look(): Promise<Me | null> {
  const r = await call<Me>('GET');
  me = r.status === 200 ? r.json : null;
  if (r.status !== 200 && r.status !== 401 && r.status !== 404) say(r.error, true);
  if (me) {
    $('email').textContent = me.email;
    $('has-key').hidden = !me.hasKey; $('has-key').textContent = 'You have added a key already. Leave this empty to keep it.';
    $('estimate').textContent = `A character ${draft.instructions ? 'with private wishes ' : ''}usually costs about ${usd(me.estimate.from === 'own' ? me.estimate.perDay : draft.instructions ? 0.35 : 0.17)} a day. At the limit they live by habit until the next day.`;
  }
  return me;
}
function summary(): void {
  const line = (text: string): HTMLElement => { const p = document.createElement('p'); p.textContent = text; return p; }, p = me?.preview;
  $('summary').replaceChildren(line(`${draft.name}, ${draft.job}`), line(draft.personality), ...draft.goals.map(g => line(`Wants: ${g}`)), ...(draft.instructions ? [line('With private wishes')] : []), line(`At most ${usd(Number(draft.dollars))} a day`));
  $('gift').textContent = `${p?.kit ? `Some bread and a tool, and ${p.coins} coins from the treasury of the town.` : 'Nothing: you have had your gift already.'}${p?.wait ? ` ${waiting(p.wait)}` : ''}`;
}
async function wait(): Promise<void> {
  show('waiting');
  for (;;) {
    const m = await look();
    if (m && (m.state === 'living' || m.state === 'paused')) { location.assign(`/?watch=${m.characterId}`); return; }
    if (m?.wait) {
      $('wait').textContent = waiting(m.wait);
      // Only they can put this right.
      if (m.wait.reason === 'name' || m.wait.reason === 'trouble') { draft.request = crypto.randomUUID(); show('character'); if (m.wait.reason === 'name') mark($('character'), { name: waiting(m.wait) }); else say(waiting(m.wait), true); return; }
    } else if (m) { show('character'); return; }
    await new Promise(r => setTimeout(r, POLL_MS));
  }
}

void (async () => {
  const m = await look();
  if (!m) { show('welcome', false); const j = await fetch('/api/joining').then(r => r.json(), () => ({ open: false })) as { open: boolean }; $('closed').hidden = j.open; return; }
  if (m.state === 'waiting') return wait();
  if (m.state !== 'left') { location.replace('/me.html'); return; }
  // A step is only as good as those before it.
  const step = draft.step === 'check' && !m.hasKey ? 'key' : draft.step;
  if (step === 'check') summary();
  show(step, false);
})();
