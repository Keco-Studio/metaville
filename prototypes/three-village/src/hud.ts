import { keys, sites, type Place } from './landmarks.ts';
import {
  activity,
  duration,
  goods,
  labels,
  price,
  trade,
  work,
  Village,
  type Good,
  type Order,
  type Resident,
} from './village.ts';
import { crest, icon } from './icons.ts';
import type { Hit, View } from './view.ts';

const $ = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector<E>(s)!;
const art: Record<Place, string> = {
  field: icon.grain,
  mill: icon.flour,
  bakery: icon.bread,
  market: icon.market,
  orchard: icon.apple,
  jetty: icon.fish,
  well: icon.water,
  inn: icon.moon,
};
const notes: Record<Place, string> = {
  field: '+2 grain',
  mill: '2 grain → 1 flour',
  bakery: '1 flour → 2 bread',
  market: 'Buy & sell',
  orchard: '+2 apples',
  jetty: '+1 trout',
  inn: 'Full energy',
  well: '+18 energy',
};
const button = (cmd: string, content: string, label: string, cn = '') =>
  '<button class="' +
  cn +
  '" data-cmd="' +
  cmd +
  '" title="' +
  label +
  '" aria-label="' +
  label +
  '">' +
  content +
  '</button>';
const fmt = (n: number) => String(n).padStart(2, '0');
const bar = (kind: string, value: number) =>
  '<div class="meter ' + kind + '"><i style="width:' + value + '%"></i></div>';
const count = (ico: string, n: number) => '<span class="count">' + ico + '<b>' + n + '</b></span>';
type Page = 'profile' | 'actions' | 'spot' | 'market' | null;

export class Hud {
  sim: Village;
  view: View;
  images: string[];
  speed = 1;
  paused = false;
  selected: Resident | null = null;
  private site: Place | null = null;
  private page: Page = null;
  private lastPanel = '';
  private lastHeader = '';
  private lastFollow = false;
  private timer = 0;
  private dialog: HTMLDialogElement;
  private who: HTMLElement;
  private sheet: HTMLElement;
  private pin: HTMLElement;
  private message: HTMLElement;
  private hover: HTMLElement;
  constructor(sim: Village, view: View, images: string[]) {
    this.sim = sim;
    this.view = view;
    this.images = images;
    const faces = sim.people
      .map((c) =>
        button(
          'person-' + c.id,
          '<span class="face"><img alt="" src="' + images[c.id] + '"><i></i></span><b>' + c.look.name + '</b>',
          'Follow ' + c.look.name + ' · ' + c.look.role,
          'person'
        )
      )
      .join('');
    $('#hud').innerHTML = `
      <div class="identity frame">
        <div class="crest">${crest}</div>
        <div><h1>Willowbrook</h1><div class="calendar"><span id="day"></span><i></i><span id="sky"></span><time></time></div></div>
      </div>
      <div id="clock">
        <div class="timebox frame">
          ${button('pause', icon.pause, 'Pause', 'gold round')}
          ${button('speed', icon.fast + '<b>1×</b>', 'Change speed', 'speed')}
          ${button('skip', icon.moon, 'Skip to night', 'sky-switch')}
        </div>
        ${button('help', icon.guide, 'Field guide', 'frame round help')}
      </div>
      <div id="hover" hidden></div>
      <div id="pin" hidden><i></i></div>
      <section id="sheet" aria-label="Village details" class="paper" hidden></section>
      <div id="camera">
        ${button('home', icon.compass, 'Whole town', 'compass frame round')}
        <div class="zoombox frame">
          ${button('in', icon.plus, 'Zoom in')}
          ${button('out', icon.minus, 'Zoom out')}
        </div>
      </div>
      <div id="notice" role="status" hidden></div>
      ${button('market', icon.market + '<span>Market</span>', 'Open market', 'market-link frame')}
      ${button('actions', icon.hand + '<span></span>' + icon.next, 'Open actions', 'toolbar frame')}
      <nav aria-label="Residents" id="cast" class="frame">${faces}</nav>
      <dialog class="paper" aria-label="Field guide">
        ${button('dismiss', icon.close, 'Close field guide', 'close')}
        <div class="eyebrow">Metaville</div>
        <h2>Field guide</h2>
        <div class="lesson"><span>${icon.eye}</span><div><h3>Watch the town</h3>
        Choose a portrait to follow someone. Villagers work, eat, trade and return to the inn at night.</div></div>
        <div class="lesson"><span>${icon.hand}</span><div><h3>Take control</h3>
        Choose Actions or tap a workplace. Tap open ground or use WASD to walk. Let go to return to watching.</div></div>
        <div class="lesson"><span>${icon.bread}</span><div><h3>Make your first loaf</h3>
        Harvest wheat, grind two grain at the windmill and bake the flour. Eat a loaf or sell it at the market.</div></div>
        <div class="lesson"><span>${icon.compass}</span><div><h3>Explore</h3>
        Drag to pan. Scroll or pinch to zoom. Right-drag or press Q and E to turn. The compass returns to town view. Reload to start over.</div></div>
        ${button('dismiss', 'Back to town', 'Back to town', 'primary')}
      </dialog>`;
    this.dialog = $('dialog');
    this.who = $('#cast');
    this.sheet = $('#sheet');
    this.hover = $('#hover');
    this.pin = $('#pin');
    this.message = $('#notice');
    $('#hud').addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (el?.dataset.cmd) this.command(el.dataset.cmd);
      else if (e.target === this.dialog) {
        const r = this.dialog.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
          this.dialog.close();
      }
    });
    this.dialog.addEventListener('close', () => this.update());
    this.update();
  }
  get modal() {
    return this.dialog.open;
  }
  get stopped() {
    return this.paused || this.modal;
  }
  private setPage(page: Page) {
    this.page = page;
    this.lastPanel = '';
    this.sheet.scrollTop = 0;
    this.update();
  }
  private focus(c: Resident) {
    const prev = this.sim.control;
    if (prev && prev !== c) {
      this.sim.take(null);
      this.notify(prev.look.name + ' is back on their own.');
    }
    this.selected = c;
    this.site = null;
    this.view.frame(c, null);
    this.setPage('profile');
  }
  private town() {
    this.site = null;
    this.selected = this.sim.control;
    this.view.home(this.selected);
    this.setPage(null);
  }
  private back() {
    if ((this.page === 'spot' || this.page === 'actions' || this.page === 'market') && this.selected) {
      this.site = null;
      this.view.frame(this.selected, null);
      this.setPage('profile');
    } else this.town();
  }
  private openSite(id: Place) {
    this.site = id;
    this.view.frame(null, id);
    this.setPage(id === 'market' ? 'market' : 'spot');
  }
  private candidate() {
    return this.selected ?? this.sim.people.find((c) => c.look.job === this.site) ?? this.sim.people[0];
  }
  private issue(q: Order, c = this.sim.control) {
    if (!c) return;
    const err = this.sim.request(c, q);
    if (err) return this.notify(err);
    if (this.sim.control !== c) this.sim.take(c);
    this.selected = c;
    const fail = this.sim.assign(c, q);
    if (fail) {
      this.notify(fail);
      return;
    }
    this.paused = false;
    this.view.frame(c, null, false);
    if (q.site !== 'market') {
      this.site = null;
      this.setPage('profile');
    } else this.update();
  }
  click(hit: Hit) {
    this.hideHover();
    if (hit.person) {
      this.focus(hit.person);
      return;
    }
    if (hit.place) {
      this.openSite(hit.place);
      return;
    }
    if (this.sim.control) this.issue({ site: 'walk', point: hit.point });
    else if (this.page) this.town();
  }
  point(hit: Hit, x: number, y: number) {
    const name = hit.person
      ? hit.person.look.name + ' · ' + activity(hit.person)
      : hit.place
        ? sites[hit.place].name
        : '';
    if (!name) return this.hideHover();
    this.hover.textContent = name;
    this.hover.hidden = false;
    this.hover.style.left =
      Math.max(12, Math.min(innerWidth - this.hover.offsetWidth - 12, x - this.hover.offsetWidth / 2)) + 'px';
    this.hover.style.top = Math.max(7, y - 49) + 'px';
  }
  hideHover() {
    this.hover.hidden = true;
  }
  notify(text: string, ico = '') {
    this.message.innerHTML = ico + '<span>' + text + '</span>';
    this.message.hidden = false;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => (this.message.hidden = true), 2900);
  }
  walking() {
    const c = this.sim.control;
    if (!c) return;
    if (!this.view.following) this.view.frame(c, null, false);
    if (this.page !== 'profile') this.setPage('profile');
  }
  command(cmd: string) {
    const c = this.selected,
      s = this.sim;
    this.hideHover();
    if (this.modal) {
      if (cmd === 'dismiss' || cmd === 'close' || cmd === 'help') this.dialog.close();
      return;
    }
    const [action, k] = cmd.split('-');
    switch (action) {
      case 'home':
        this.town();
        break;
      case 'person':
        this.focus(s.people[Number(k)]);
        break;
      case 'in':
        this.view.zoom(0.78);
        break;
      case 'out':
        this.view.zoom(1 / 0.78);
        break;
      case 'pause':
        this.paused = !this.paused;
        break;
      case 'speed':
        this.speed = this.speed === 4 ? 1 : this.speed * 2;
        this.paused = false;
        break;
      case 'skip':
        s.skip();
        break;
      case 'help':
        this.dialog.showModal();
        break;
      case 'close':
        this.back();
        break;
      case 'market':
        this.openSite('market');
        break;
      case 'follow':
        if (c) this.view.frame(c, null);
        break;
      case 'take':
        if (c) {
          s.take(c);
          this.view.frame(c, null, false);
          this.setPage('actions');
        }
        break;
      case 'release':
        s.take(null);
        this.setPage('profile');
        break;
      case 'actions':
        if (s.control) this.setPage(this.page === 'actions' ? 'profile' : 'actions');
        else if (c) this.command('take');
        break;
      case 'eat':
        this.issue({ site: 'eat' });
        break;
      case 'trade':
        this.selected = this.candidate();
        s.take(this.selected);
        this.view.frame(this.selected, null);
        break;
      case 'buy':
      case 'sell':
        this.issue(trade(action, k as Good));
        break;
      case 'job':
        if (k === 'market') this.openSite(k);
        else this.issue(work(k as Exclude<Place, 'market'>), this.candidate());
        break;
    }
    this.update();
  }
  private profile(c: Resident) {
    const playing = this.sim.control === c;
    const bag = goods
      .filter((k) => c.bag[k] > 0)
      .map(
        (k) =>
          '<span class="stored" title="' +
          labels[k] +
          '">' +
          count(icon[k], c.bag[k]) +
          ' ' +
          labels[k] +
          (k === 'apple' && c.bag.apple > 1 ? 's' : '') +
          '</span>'
      )
      .join('');
    const pick = button('follow', icon.follow, 'Follow ' + c.look.name, 'recall');
    const bagLine = '<div class="bag">' + (bag || '<span class="empty">' + icon.bag + 'Empty bag</span>') + '</div>';
    const energy = Math.ceil(c.energy);
    return `
      <div class="bio">
        <img src="${this.images[c.id]}" alt="">
        <div><h2>${c.look.name}</h2><span>${c.look.role}</span></div>
        ${!this.view.following ? pick : ''}
      </div>
      <div class="task">
        <span>${playing ? icon.hand : icon.eye}</span>
        <b>${playing && !c.order && !c.moving ? 'You’re in control' : activity(c)}</b>
        ${c.order && !c.walk.length && c.left > 0 ? bar('progress', 0) : ''}
      </div>
      <div class="vitals">${icon.bolt}${bar('energy', energy)}<b>${energy}</b>${count(icon.coin, c.coins)}</div>
      ${bagLine}
      ${playing ? '<div class="pair">' + button('release', 'Let go', 'Let go', 'secondary') + button('actions', icon.actions + 'Actions', 'Actions', 'primary') + '</div>' : button('take', icon.hand + 'Take control', 'Take control of ' + c.look.name, 'primary')}`;
  }
  private menu(c: Resident) {
    const choices = keys
      .map((k) => {
        const job = sites[k],
          reason = k !== 'market' && this.sim.request(c, work(k));
        return button(
          'job-' + k,
          art[k] + '<span>' + job.verb + '<small>' + notes[k] + '</small></span>',
          job.verb + ' · ' + (reason || job.name),
          'job' + (reason ? ' unavailable' : '')
        );
      })
      .join('');
    return (
      '<div class="eyebrow">' +
      c.look.name +
      '</div><h2>Actions</h2>' +
      '<div class="actions">' +
      choices +
      '</div>' +
      button(
        'eat',
        icon.apple + 'Eat from bag',
        'Eat from bag',
        'secondary eat' + (this.sim.request(c, { site: 'eat' }) ? ' unavailable' : '')
      )
    );
  }
  private location(id: Place) {
    const s = sites[id],
      c = this.candidate();
    const verb = s.verb + (this.sim.control ? '' : ' as ' + c.look.name);
    return (
      '<div class="spot"><span>' +
      art[id] +
      '</span><h2>' +
      s.name +
      '</h2></div><p>' +
      s.desc +
      '</p>' +
      button('job-' + id, verb, verb, 'primary')
    );
  }
  private stall() {
    const c = this.candidate(),
      sim = this.sim,
      playing = sim.control === c;
    const trading = playing && c.order?.site === 'market';
    const rows = goods
      .map((k) => {
        const buy = sim.request(c, trade('buy', k)),
          sell = sim.request(c, trade('sell', k));
        const offer = (side: 'buy' | 'sell', err: string | null) =>
          '<button data-cmd="' +
          side +
          '-' +
          k +
          '" title="' +
          (err ?? (side === 'buy' ? 'Buy' : 'Sell') + ' one ' + labels[k].toLowerCase()) +
          '" aria-label="' +
          (side === 'buy' ? 'Buy' : 'Sell') +
          ' ' +
          labels[k] +
          '" ' +
          (err || trading ? 'disabled' : '') +
          '>' +
          (side === 'buy' ? 'Buy' : 'Sell') +
          '</button>';
        return (
          '<div class="row"><span>' +
          icon[k] +
          labels[k] +
          '</span><b>' +
          sim.stock[k] +
          '</b>' +
          count(icon.coin, price[k]) +
          (playing ? '<b>' + c.bag[k] + '</b>' + offer('buy', buy) + offer('sell', sell) : '') +
          '</div>'
        );
      })
      .join('');
    return `
      <div class="spot">${icon.market}<h2>Market</h2></div>
      <div class="board ${playing ? 'open' : ''}">
        <div class="row heading"><span>Goods</span><b>Stock</b><b>Price</b>${playing ? '<b>Bag</b><b>Trade</b>' : ''}</div>
        ${rows}
      </div>
      ${
        !playing
          ? button('trade', 'Trade as ' + c.look.name, 'Trade as ' + c.look.name, 'primary')
          : '<div class="trader"><img alt="" src="' +
            this.images[c.id] +
            '"><b>' +
            (trading ? activity(c) : c.look.name) +
            '</b>' +
            count(icon.coin, c.coins) +
            '</div>'
      }
    `;
  }
  private panel() {
    const c = this.selected;
    this.sheet.hidden = !this.page;
    $('#hud').dataset.page = this.page ?? '';
    if (!this.page) {
      this.view.setPanel(0);
      return;
    }
    const signature = [
      this.page,
      c?.id,
      this.site,
      this.sim.control?.id,
      c && activity(c),
      c && Math.ceil(c.energy),
      c?.coins,
      c && goods.map((k) => c.bag[k]),
      this.page === 'market' && goods.map((k) => this.sim.stock[k]),
    ].join('|');
    if (signature !== this.lastPanel || this.view.following !== this.lastFollow) {
      this.lastPanel = signature;
      this.lastFollow = this.view.following;
      const panel =
        this.page === 'profile'
          ? this.profile(c!)
          : this.page === 'actions'
            ? this.menu(c!)
            : this.page === 'market'
              ? this.stall()
              : this.location(this.site!);
      const focus = document.activeElement as HTMLElement | null;
      const cmd = focus && this.sheet.contains(focus) ? focus.dataset.cmd : null;
      this.sheet.innerHTML = button('close', icon.close, 'Close', 'close') + panel;
      if (cmd)
        this.sheet.querySelector<HTMLButtonElement>('[data-cmd="' + cmd + '"]')?.focus({ preventScroll: true });
      this.sheet.dataset.wide = String(this.page === 'actions' || (this.page === 'market' && !!this.sim.control));
      this.view.setPanel(this.sheet.offsetHeight + 112);
    }
    if (c?.order && c.left > 0) {
      const progress = this.sheet.querySelector<HTMLElement>('.progress i');
      if (progress) progress.style.width = 100 * (1 - c.left / duration[c.order.site]) + '%';
    }
  }
  private header() {
    const s = this.sim,
      min = Math.floor(s.minute),
      night = s.night;
    const signature = [this.paused, this.speed, s.day, min].join('|');
    if (signature === this.lastHeader) return;
    this.lastHeader = signature;
    $('#day').textContent = 'Day ' + s.day;
    $('time').textContent = fmt(Math.floor(min / 60)) + ':' + fmt(min % 60);
    $('#sky').innerHTML = night ? icon.moon : icon.sun;
    const change = (cmd: string, label: string, content: string) => {
      const el = $('[data-cmd="' + cmd + '"]');
      if (el.title === label) return;
      el.title = label;
      el.setAttribute('aria-label', label);
      el.innerHTML = content;
    };
    change('pause', this.paused ? 'Resume' : 'Pause', this.paused ? icon.play : icon.pause);
    change('skip', night ? 'Skip to morning' : 'Skip to night', night ? icon.sun : icon.moon);
    change('speed', 'Change speed · ' + this.speed + '×', icon.fast + '<b>' + this.speed + '×</b>');
    $('#clock').classList.toggle('frozen', this.paused);
  }
  resized() {
    this.lastPanel = '';
    this.update();
  }
  update() {
    const c = this.selected;
    this.header();
    this.panel();
    const playing = this.sim.control;
    $('.toolbar').hidden = !playing || !!this.page;
    if (playing && !this.page) $('.toolbar span').textContent = playing.look.name + ' · Actions';
    for (const p of this.sim.people) {
      const el = this.who.children[p.id] as HTMLElement;
      el.classList.toggle('chosen', p === c);
      el.classList.toggle('asleep', p.asleep);
      el.setAttribute('aria-pressed', String(p === c));
    }
    $('.compass svg').style.transform = 'rotate(' + -this.view.stage.yaw + 'rad)';
    for (const msg of this.sim.notices.splice(0))
      if (msg.id === c?.id) this.notify(msg.message, msg.item ? icon[msg.item] : '');
  }
  marker() {
    this.pin.hidden = !(
      this.selected &&
      this.view.following &&
      !this.selected.asleep &&
      !(this.selected.order?.site === 'inn' && !this.selected.walk.length) &&
      this.view.stage.width > 480
    );
    if (!this.pin.hidden) {
      const p = this.view.head(this.selected!);
      this.pin.style.transform = 'translate3d(' + Math.round(p.x) + 'px,' + Math.round(p.y) + 'px,0)';
    }
  }
}
