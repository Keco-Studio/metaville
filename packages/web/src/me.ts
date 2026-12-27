import { $, at, call, day, goalsIn, mark, on, portrait, say, setGoals, usd, value, waiting, type Me } from './mine';
import { sentence, when } from './panel';

const EVERY_MS = 5000;
const STATE: Record<Me['state'], string> = { waiting: 'On their way', living: 'Living in town', paused: 'Paused: they live by habit', lodged: 'Resting at the inn', left: '' };
const TROUBLE = {
  key: 'DeepSeek does not accept your key. Your character lives by habit until you add one that works.',
  balance: 'Your DeepSeek account has no money left. Add some there, then press "Try again".',
  limit: "Today's limit is used up. Your character lives by habit until 00:00 UTC, or until you raise it.",
};
let me: Me | null = null, first = true, drawn = '';

async function look(): Promise<void> {
  const r = await call<Me>('GET');
  if (r.status === 401 || r.status === 404) { location.replace('/signin.html'); return; }
  if (r.status !== 200) return say(r.error, true);
  me = r.json; show(me);
}
/** Does something, then shows how things stand. */
async function act(method: string, what: string, body: object, done: string): Promise<boolean> {
  const r = await call(method, what, body), form = what === 'goals' ? $('goals') : what === 'instructions' ? $('wishes') : null;
  if (form) mark(form, r.fields);
  await look(); say(r.error || done, r.error !== '');
  return r.error === '';
}

function show(m: Me): void {
  const c = m.character, p = (text: string): HTMLElement => { const e = document.createElement('p'); e.textContent = text; return e; };
  $('page').hidden = false; $('title').textContent = c?.name ?? 'Your character'; $('email').textContent = `Signed in as ${m.email}`;
  $('trouble').hidden = !m.trouble || m.state === 'left'; if (m.trouble) $('trouble').textContent = `${m.trouble === 'key' && !m.hasKey ? 'There is no key. Your character lives by habit until you add one.' : TROUBLE[m.trouble]}${m.troubleSince ? ` Since ${at(m.troubleSince)}.` : ''}`;
  $('none').hidden = m.state !== 'left' && m.state !== 'waiting'; $('again').textContent = m.wait ? waiting(m.wait) : m.preview?.wait ? waiting(m.preview.wait) : ''; $('none').querySelector('p')!.hidden = m.state === 'waiting'; $('none').querySelector<HTMLElement>('a')!.hidden = m.state === 'waiting';
  for (const id of ['who', 'goals', 'past', 'leave']) $(id).hidden = !c;
  if (c) {
    const key = JSON.stringify([c.name, c.job, c.look]); if (key !== drawn) { drawn = key; portrait($<HTMLCanvasElement>('portrait'), c); }
    $('how').replaceChildren(p(`${c.name}, ${c.job}`), p(`${STATE[m.state]}${m.state === 'living' ? m.thinking ? ', thinking for themselves' : ', by habit just now' : ''}`), p(`${c.coins} ${c.coins === 1 ? 'coin' : 'coins'}`));
    $<HTMLAnchorElement>('watch').href = `/?watch=${m.characterId}`;
    $('take').hidden = m.state !== 'living';
    const paused = m.state === 'paused' || (m.state === 'lodged' && !m.trouble); $('pause').textContent = paused ? 'Go on' : 'Pause'; $('pause').onclick = () => void act('POST', paused ? 'resume' : 'pause', {}, paused ? 'They think for themselves again.' : 'Paused.');
    const lines = [...m.events].reverse().flatMap(e => { const x = sentence(e, id => (id && m.names[id]) || 'Someone'); return x ? [`${when(e.tick)}: ${x}`] : []; });
    $('events').replaceChildren(...(lines.length > 0 ? lines : ['Nothing to tell yet.']).map(l => { const li = document.createElement('li'); li.textContent = l; return li; }));
  }
  const spent = usd(m.spentToday);
  $('spending').textContent = `${spent[0]!.toUpperCase()}${spent.slice(1)} of ${usd(m.limit)} spent today. ${m.estimate.from === 'own' ? `At this pace a day costs about ${usd(m.estimate.perDay)}.` : `A day usually costs about ${usd(m.estimate.perDay)}.`}`;
  $('has-key').textContent = m.keyAdded ? `Key added on ${day(m.keyAdded)}.` : 'No key.'; $('drop-key').hidden = !m.hasKey; $('retry').hidden = !(m.hasKey && (m.trouble === 'key' || m.trouble === 'balance'));
  // Only once, so that nothing is pulled away while it is being typed.
  if (first) { first = false; $<HTMLInputElement>('dollars').value = String(m.limit); $<HTMLInputElement>('instructions').value = m.instructions; if (c) { $<HTMLInputElement>('personality').value = c.personality; setGoals($('goals'), c.goals); } }
}

on($('limit'), () => act('POST', 'limit', { dollars: Number(value('dollars')) }, 'The limit is set.'));
on($('key'), async () => {
  const agreed = $<HTMLInputElement>('key-agreed');
  if (!agreed.checked) return say('Please confirm that the key may be tried and used.', true);
  const key = value('secret'); $<HTMLInputElement>('secret').value = '';
  if (await act('POST', 'key', { key, agreed: true }, 'The key works and is saved.')) agreed.checked = false;
});
on($('goals'), () => act('POST', 'goals', { personality: value('personality'), goals: goalsIn($('goals')) }, 'Saved.'));
on($('wishes'), () => act('POST', 'instructions', { instructions: value('instructions') }, 'Saved.'));
on($('leave'), async () => { if (await act('POST', 'leave', { confirm: value('confirm') }, 'They have left town.')) $<HTMLInputElement>('confirm').value = ''; });
on($('account'), async () => { const r = await call('DELETE', 'account', { confirm: value('delete').trim().toLowerCase() }); if (r.error) say(r.error, true); else location.replace('/'); });
$('retry').onclick = () => { say('One moment.'); void act('POST', 'retry', {}, 'It works again.'); };
$('drop-key').onclick = () => { if (confirm('Remove the key? Your character then lives by habit, and after seven days rests at the inn.')) void act('DELETE', 'key', {}, 'The key is removed.'); };
$('out').onclick = async () => { await fetch('/api/session', { method: 'DELETE' }); location.replace('/'); };
void look(); setInterval(() => { if (!document.hidden) void look(); }, EVERY_MS);
