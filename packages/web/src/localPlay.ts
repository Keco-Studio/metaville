import { JOBS, type Id } from '@metaville/shared';
import { $, el } from './panel';
import { icon } from './three/icons';
import type { TownScene } from './TownScene';

export type Joining = { open: boolean; signedIn: boolean; characterId: Id | null };
type Status = Joining & {
  solo: true;
  paused: boolean;
  speed: number;
  square?: number;
  returning?: boolean;
  waiting?: string | null;
};

const colours = {
  hair: {
    Chestnut: '#713924',
    Gold: '#e8aa51',
    Black: '#30212a',
    Copper: '#b84825',
    Walnut: '#51251b',
    Silver: '#d4c1ae',
    Plum: '#6c3653',
  },
  shirt: {
    Lagoon: '#137e77',
    Coral: '#bd4226',
    Blue: '#245992',
    Marigold: '#eda227',
    Meadow: '#539040',
    Violet: '#8c4379',
    Rose: '#cc6662',
  },
};

async function request(path: string, data?: object) {
  const r = await fetch(
    '/api/' + path,
    data ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {}
  );
  if (!r.ok) throw new Error((await r.json()).error || 'Please try again.');
  return (await r.json()) as Joining | Status;
}

/** The public game still uses its normal account and control lease. Only
 * an explicitly launched single-player town serves local controls. */
export class LocalPlay {
  private local?: Status;
  private waiting = false;
  private changing = false;
  private readonly dialog = $<HTMLDialogElement>('welcome');
  private readonly form = $<HTMLFormElement>('newcomer');
  constructor(
    private scene: TownScene,
    private joined: (j: Joining) => void,
    private take: () => void,
    private alert: (s: string) => void
  ) {
    this.read();
    // A new resident or speed change in another tab belongs to the same local town.
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.local && !this.changing) this.read();
    });
  }
  private async read() {
    try {
      this.update(await request('joining'));
    } catch {
      if (this.local) this.alert('Could not reach the town.');
    }
  }
  private update(s: Status | Joining) {
    this.joined(s);
    if (!('solo' in s) || !s.solo) return;
    if (s.square !== undefined && !s.characterId) {
      location.replace('/');
      return;
    }
    if (!this.local) this.setup();
    if (s.square !== undefined) {
      document.body.dataset.square = 'riverside';
      this.scene.visiting = true;
      const crest = $<HTMLButtonElement>('almanac');
      crest.disabled = false;
      crest.title = 'Return to Willowbrook';
      crest.setAttribute('aria-label', crest.title);
      crest.querySelector('strong')!.textContent = 'Riverside';
      crest.onclick = () => this.returnHome();
      $('ways').textContent =
        'Tap a workshop or the stall for actions. Tap a neighbour nearby to talk or trade. Let go to watch your villager and use the eye to explore. Tap the portrait to follow again. Press R or tap the Riverside crest to take your bag and coins home.';
    }
    this.local = s;
    document.body.toggleAttribute('data-local', true);
    $('time').hidden = false;
    $('create').hidden = !!s.characterId;
    $('speed').lastElementChild!.textContent = s.speed + '×';
    $('speed').title = 'Game speed ' + s.speed + '×. Click to change.';
    this.paused(s.paused);
    if (!s.characterId && s.waiting === 'soon') void this.arrival(false);
  }
  paused(paused: boolean) {
    if (!this.local) return;
    this.local.paused = paused;
    this.scene.pause(paused);
    const b = $('pause'),
      title = paused ? 'Resume' : 'Pause';
    if (b.title !== title || b.dataset.set === undefined) {
      b.title = title;
      b.dataset.set = '';
      b.setAttribute('aria-label', title);
      b.firstElementChild!.innerHTML = paused ? icon.play : icon.pause;
    }
    document.body.toggleAttribute('data-paused', paused);
  }
  private async returnHome() {
    if (this.changing || this.local?.square === undefined) return;
    this.changing = true;
    try {
      await request('willow/road', { person: null, revision: this.local.square });
      location.replace('/');
    } catch {
      this.alert('Could not return to Willowbrook. Check the connection or reload the game.');
      this.changing = false;
    }
  }
  private async time(data: { speed: number } | { paused: boolean }) {
    if (this.changing) return false;
    this.changing = true;
    try {
      this.update(await request('solo/time', data));
      return true;
    } catch {
      this.alert('Could not change the clock.');
      return false;
    } finally {
      this.changing = false;
    }
  }
  async ready() {
    return !this.local?.paused || this.time({ paused: false });
  }
  async play() {
    if (!(await this.ready())) return;
    this.take();
  }
  private setup() {
    $('ways').textContent =
      'Choose Play to move in. Return control lets your villager choose their own day. The town saves as you go.';
    $('pause').onclick = () => this.time({ paused: !this.local!.paused });
    $('speed').onclick = () => this.time({ speed: this.local!.speed === 1 ? 3 : this.local!.speed === 3 ? 10 : 1 });
    const job = $<HTMLSelectElement>('new-job'),
      input = $<HTMLInputElement>('new-name');
    for (const j of JOBS) job.append(new Option(j[0]!.toUpperCase() + j.slice(1), j));
    for (const kind of ['hair', 'shirt'] as const) {
      const row = el('div', '', 'dyes');
      for (const [title, hex] of Object.entries(colours[kind])) {
        const label = el('label'),
          radio = document.createElement('input');
        label.title = title;
        radio.type = 'radio';
        radio.name = kind;
        radio.value = hex;
        radio.checked = !row.children.length;
        radio.setAttribute('aria-label', title);
        radio.style.setProperty('--dye', hex);
        label.append(radio);
        row.append(label);
      }
      $(kind).append(row);
    }
    const model = () => {
      const data = new FormData(this.form);
      return {
        name: input.value.trim(),
        job: job.value,
        look: { hair: String(data.get('hair')), shirt: String(data.get('shirt')) },
      };
    };
    const paint = () => {
      const c = model();
      $<HTMLImageElement>('preview').src = this.scene.photo({ ...c, id: 'j', name: c.name || 'Robin' });
    };
    $('create').onclick = () => {
      this.note('');
      paint();
      this.dialog.showModal();
      input.focus();
      input.select();
    };
    let redraw = 0;
    this.form.oninput = () => {
      cancelAnimationFrame(redraw);
      redraw = requestAnimationFrame(paint);
    };
    this.form.onsubmit = async (e) => {
      e.preventDefault();
      if (this.waiting || this.changing) return;
      this.note('Moving in…');
      this.changing = true;
      try {
        await request('solo/enter', model());
        await this.arrival(true);
      } catch (e) {
        this.note(e instanceof Error ? e.message : 'Please try again.');
      } finally {
        this.changing = false;
      }
    };
  }
  private note(s: string) {
    $('welcome-note').hidden = !s;
    $('welcome-note').textContent = s;
  }
  private async arrival(play: boolean) {
    if (this.waiting) return;
    this.waiting = true;
    const b = $<HTMLButtonElement>('move-in');
    b.disabled = true;
    try {
      for (let j = 0; j < 24; j++) {
        await new Promise((done) => setTimeout(done, 260));
        const state = await request('joining');
        this.update(state);
        if (state.characterId) {
          if (play && this.dialog.open) {
            this.dialog.close();
            await this.play();
          }
          return;
        }
        if ('waiting' in state && state.waiting !== 'soon') break;
      }
      this.note('Your villager is still waiting to enter. Try again shortly.');
    } catch {
      this.note('Could not reach the town. Try again.');
    } finally {
      this.waiting = false;
      b.disabled = false;
    }
  }
}
