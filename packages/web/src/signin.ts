// Opening a link from a mail only shows this page. The link is used when the button is pressed, because mail
// programs open links by themselves to look at them.
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const token = location.hash.slice(1), enter = $<HTMLFormElement>('in'), ask = $<HTMLFormElement>('ask');
// Not to stay in the history of a shared computer.
if (token) history.replaceState(null, '', location.pathname);
enter.hidden = !token; ask.hidden = !!token;

const say = (text: string, wrong = false): void => { $('said').textContent = text; $('said').classList.toggle('wrong', wrong); };
/** What went wrong in plain words, or null. */
async function send(path: string, body: object): Promise<string | null> {
  try {
    const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return r.ok ? null : ((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? 'Something went wrong. Please try again.';
  } catch { return 'The town cannot be reached. Please try again in a moment.'; }
}
function on(form: HTMLFormElement, work: () => Promise<void>): void {
  form.onsubmit = async e => { e.preventDefault(); const b = form.querySelector('button')!; b.disabled = true; say('One moment.'); await work(); b.disabled = false; };
}
on(enter, async () => {
  const no = await send('/api/session', { token });
  if (!no) {
    // On to what they came for.
    const me = await fetch('/api/me').then(r => (r.ok ? r.json() : null), () => null) as { state: string } | null;
    location.replace(!me ? '/' : me.state === 'left' || me.state === 'waiting' ? '/join.html' : '/me.html'); return;
  }
  say(no, true); enter.hidden = true; ask.hidden = false; $('email').focus();
});
on(ask, async () => {
  const no = await send('/api/session/link', { email: $<HTMLInputElement>('email').value });
  say(no ?? 'Look in your mail. If you can sign in, a link is there.', !!no);
});
// The link from the mail, opened in the tab that asked for it, only changes what is after the #, and the page would not notice.
addEventListener('hashchange', () => { if (location.hash.length > 1) location.reload(); });
