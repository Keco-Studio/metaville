import { type Id, type WorldEvent } from '@metaville/shared';
import { line } from './chart';
import { $, el, sentence, when } from './panel';

type Numbers = { collapsed: number; fed: number; sales: number; treasury: number };
type Prices = { from: number; to: number; items: { item: string; name: string; last: number; points: [number, number | null][] }[] };
type Past = { title: string; reason: string; prediction: string; outcome: string; tick: number; for: number; against: number; before: Numbers | null; day1: Numbers | null; day3: Numbers | null };
type Name = (id: Id | undefined) => string;

const TABS = ['world', 'prices', 'laws', 'history'] as const, SPANS = [1, 7, 30], AGAIN_MS = 15_000;
type Tab = (typeof TABS)[number];
const OUTCOMES: Record<string, string> = { enacted: 'In force since', withdrawn: 'Dropped on', refused: 'Dropped after a trial on', failed: 'Broke the world on', repealed: 'Repealed on' };

export function whatChanged(a: Numbers, b: Numbers): string { return `collapsed ${a.collapsed} → ${b.collapsed}, food ${Math.round(a.fed)} → ${Math.round(b.fed)}, sales a day ${a.sales} → ${b.sales}, treasury ${a.treasury} → ${b.treasury}`; }

/** The four sheets of the panel. The slower three are fetched when opened. */
export function tabs(name: Name): void {
  let on: Tab = 'world', days = 1, round = 0;
  const get = async <T>(what: string): Promise<T> => { const r = await fetch(`/api/${what}`); if (!r.ok) throw new Error(String(r.status)); return await r.json() as T; };
  const at = (t: Tab): HTMLElement => $(`tab-${t}`), sheet = (t: Tab): HTMLElement => $(`sheet-${t}`);

  const show = (t: Tab): void => {
    on = t;
    for (const x of TABS) { at(x).setAttribute('aria-selected', String(x === t)); at(x).tabIndex = x === t ? 0 : -1; sheet(x).hidden = x !== t; }
    void load();
  };
  /** Fills the open sheet. An answer that comes after the viewer has moved on is dropped. */
  async function load(): Promise<void> {
    const t = on, mine = ++round, box = sheet(t).querySelector<HTMLElement>('.fill');
    if (t === 'world' || !box) return;
    try {
      const nodes = t === 'prices' ? prices(await get<Prices>(`prices?days=${days}`)) : t === 'laws' ? laws(await get<{ past: Past[] }>('laws')) : history(await get<Page>('history'));
      if (mine === round) box.replaceChildren(...nodes);
    } catch { if (mine === round && !box.querySelector('li')) box.replaceChildren(el('p', 'This could not be fetched just now. It will be tried again.')); }
  }

  type Page = { events: WorldEvent[]; more: number | null };
  const list = (items: HTMLElement[]): HTMLElement => { const ul = el('ul'); ul.append(...items); return ul; };
  const entry = (title: string, ...lines: (string | Element)[]): HTMLElement => { const li = el('li'); li.append(el('p', title, 'title'), ...lines.map(l => (typeof l === 'string' ? el('p', l) : l))); return li; };
  const prices = (p: Prices): HTMLElement[] => (p.items.length === 0 ? [el('p', 'Nothing has been sold in this time.')] : [
    el('p', `Coins for one of each, from ${when(p.from)} to ${when(p.to)}.`),
    list(p.items.map(i => { const ys = i.points.flatMap(x => (x[1] === null ? [] : [x[1]])); return entry(i.name, `${i.last} now, from ${Math.min(...ys)} to ${Math.max(...ys)}`, line(i.points.map(([x, y]) => ({ x, y })), { w: 280, h: 56, label: i.name, unit: 'coins' })); })),
  ]);
  const laws = ({ past }: { past: Past[] }): HTMLElement[] => (past.length === 0 ? [el('p', 'No law has come and gone yet. Those on their way are under World.')] : [list(past.map(l => entry(l.title,
    `${OUTCOMES[l.outcome] ?? 'Over since'} ${when(l.tick)}. ${l.reason}`, `The promise: ${l.prediction}`, ...(l.for + l.against > 0 ? [`${l.for} spoke for it, ${l.against} against`] : []),
    ...(l.before && l.day1 ? [`After a day: ${whatChanged(l.before, l.day1)}`] : []), ...(l.before && l.day3 ? [`After three days: ${whatChanged(l.before, l.day3)}`] : []),
  )))]);
  const told = (p: Page): HTMLElement[] => p.events.flatMap(e => { const text = sentence(e, name); return text ? [entry(when(e.tick), text)] : []; });
  const history = (p: Page): HTMLElement[] => {
    if (p.events.length === 0) return [el('p', 'Nothing worth remembering has happened yet.')];
    const ul = list(told(p)), more = el('button', 'Earlier', 'box') as HTMLButtonElement;
    let before = p.more;
    more.type = 'button'; more.hidden = before === null;
    more.onclick = async () => {
      more.disabled = true;
      // Reading back, so the sheet is no longer refreshed under the reader.
      round++;
      try { const q = await get<Page>(`history?before=${before}`); ul.append(...told(q)); before = q.more; more.hidden = before === null; } catch { /* Pressing again tries again. */ }
      more.disabled = false;
    };
    return [ul, more];
  };

  for (const t of TABS) at(t).onclick = () => show(t);
  $('tabs').onkeydown = e => {
    const i = TABS.indexOf(on), to = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : null;
    if (to === null) return;
    e.preventDefault(); show(TABS.at(to % TABS.length)!); at(on).focus();
  };
  $('spans').replaceChildren(...SPANS.map(n => {
    const b = el('button', n === 1 ? '1 day' : `${n} days`) as HTMLButtonElement;
    b.type = 'button'; b.setAttribute('aria-pressed', String(n === days));
    b.onclick = () => { days = n; for (const x of $('spans').children) x.setAttribute('aria-pressed', String(x === b)); void load(); };
    return b;
  }));
  const reading = (): boolean => on === 'history' && $('sheet-history').querySelectorAll('li').length > 50;
  setInterval(() => { if (!document.hidden && $('panel').offsetParent !== null && !reading()) void load(); }, AGAIN_MS);
}
