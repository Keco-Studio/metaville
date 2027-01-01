import { dayOf, hourOf, isNight, TICKS_PER_HOUR, type CharacterView, type Id } from '@metaville/shared';
import { $, el, when } from './panel';
import { icon } from './three/icons';
import { appearance, willowPortrait } from './three/figure';
import { cast } from '../../shared/src/willow/village';
import type { TownScene } from './TownScene';

const pretty = (s: string) => s.replaceAll('_', ' ').replace(/^./, (x) => x.toUpperCase());
const n = (s: number) => String(s).padStart(2, '0');
const pageSize = 5;

function picture(target: Element, what: keyof typeof icon) {
  // Only compiled, local SVG illustrations. Town text is always a text node.
  if (target.getAttribute('data-shown') !== what) {
    target.innerHTML = icon[what];
    target.setAttribute('data-shown', what);
  }
}

export class TownBar {
  private offset = 0;
  private active: Id | null = null;
  private ids: Id[] = [];
  private before = '';
  private bearing = NaN;
  private visitor: Id | null = null;
  private portrait = '';
  private note = '';
  constructor(
    private scene: TownScene,
    private people: Map<Id, CharacterView>,
    private watch: (id: string) => void,
    private prices: () => void
  ) {
    for (const node of document.querySelectorAll<HTMLElement>('[data-icon]'))
      picture(node, node.dataset.icon as keyof typeof icon);
    $('tips').onclick = () => $<HTMLDialogElement>('guidebook').showModal();
    for (const button of document.querySelectorAll<HTMLButtonElement>('dialog .dismiss'))
      button.onclick = () => button.closest('dialog')!.close();
    $('previous').onclick = () => this.turn(-1);
    $('next').onclick = () => this.turn(1);
    $('north').onclick = () => scene.north();
    $('market').onclick = () => {
      if (!scene.market()) this.prices();
    };
    $('prices').onclick = () => {
      scene.leave();
      this.prices();
    };
    $('leave').onclick = () => scene.leave();
    const dial = $('north').firstElementChild as HTMLElement;
    scene.turned = (angle) => {
      if (Math.abs(angle - this.bearing) < 0.001) return;
      this.bearing = angle;
      dial.style.transform = 'rotate(' + angle + 'rad)';
    };
    scene.opened = () => this.building();
  }

  // The traveller uses the same controls, options and inventory as a local
  // player. Put them in the familiar card while the visitor is in control.
  traveller(id: Id | null) {
    const card = $('control-bar'),
      header = $('traveller-header');
    if (header.hidden) {
      header.hidden = $('working-hand').hidden = false;
      // The phone camera and walking controls sit just above the card,
      // including after a resize or when the contents wrap.
      new ResizeObserver(() => {
        const height = card.offsetHeight;
        $('stage').style.setProperty('--profile-height', height + 'px');
        this.scene.profileHeight = height;
      }).observe(card);
      const bag = $('open-bag');
      bag.setAttribute('aria-describedby', 'inventory');
      bag.append($('inventory'), el('i', '›'));
      card.querySelector('nav')!.before(bag);
      $('traveller').onclick = () => {
        this.fold(false);
        this.scene.recenter();
      };
      $('fold-profile').onclick = () => {
        this.fold(true);
        $('traveller').focus({ preventScroll: true });
      };
    }
    if (this.visitor === id) return;
    this.visitor = id;
    const take = $('take');
    if (id) {
      take.textContent = 'Let go';
      $('actions').before(take);
      this.fold(false);
      this.showVisitor();
    } else {
      take.textContent = 'Take control';
      $('view').before(take);
    }
  }

  fold(collapsed: boolean) {
    $('control-bar').toggleAttribute('data-folded', collapsed);
    $('traveller').setAttribute('aria-expanded', String(!collapsed));
    $('traveller').title = collapsed ? 'Open profile and follow' : 'Follow your villager';
  }

  private showVisitor() {
    const c = this.visitor && this.people.get(this.visitor);
    if (!c || this.portrait === appearance(c)) return;
    this.portrait = appearance(c);
    const button = $('traveller');
    button.querySelector('img')!.src = this.scene.photo(c);
    button.querySelector('strong')!.textContent = c.name;
    button.querySelector('span span')!.textContent = cast[willowPortrait(c)]?.role ?? pretty(c.job);
  }

  time(t: number) {
    const hour = hourOf(t),
      minute = Math.floor(((t % TICKS_PER_HOUR) * 60) / TICKS_PER_HOUR);
    const report = when(t);
    const stamp = minute > 0 && document.body.dataset.view === 'town' ? report : '';
    if ($('news-hour').textContent !== stamp) $('news-hour').textContent = stamp;
    const text = 'Day ' + dayOf(t) + ', ' + n(hour) + ':' + n(minute);
    if ($('clock').textContent !== text) $('clock').textContent = text;
    picture($('sun-clock').firstElementChild!, isNight(t) ? 'moon' : 'sun');
  }

  roster(focus: Id | null = this.active) {
    this.active = focus;
    this.ids = [...this.people.keys()];
    if (this.offset >= this.ids.length) this.offset = 0;
    this.paint();
  }
  activePerson(id: Id | null, locate: boolean) {
    this.active = id;
    if (locate && id) {
      const index = this.ids.indexOf(id);
      if (index >= 0) this.offset = Math.floor(index / pageSize) * pageSize;
    }
    this.paint();
  }
  private turn(step: number) {
    const pages = Math.ceil(this.ids.length / pageSize);
    if (pages > 1) {
      this.offset = ((this.offset / pageSize + step + pages) % pages) * pageSize;
      this.paint();
    }
  }
  refresh(changed: CharacterView[]) {
    const on = this.ids.slice(this.offset, this.offset + pageSize);
    if (changed.some((c) => on.includes(c.id))) this.paint();
  }
  private paint() {
    if (this.visitor) this.showVisitor();
    const faces = $('faces'),
      rail = $('roster');
    rail.hidden = !this.ids.length;
    $('previous').hidden = $('next').hidden = this.ids.length <= pageSize;
    const ids = this.ids.slice(this.offset, this.offset + pageSize);
    const list = ids.map((id) => this.people.get(id)).filter((v): v is CharacterView => !!v);
    const key = list.map((c) => appearance(c)).join('|');
    if (key !== this.before) {
      this.before = key;
      faces.replaceChildren(
        ...list.map((c) => {
          const card = document.createElement('button');
          card.type = 'button';
          card.title = c.name + ' · ' + pretty(c.job);
          card.setAttribute('aria-label', 'Watch ' + c.name);
          const img = document.createElement('img');
          img.alt = '';
          img.width = 64;
          img.height = 64;
          img.draggable = false;
          img.src = this.scene.photo(c);
          card.append(img, el('span', c.name));
          card.onclick = () => this.watch(c.id);
          return card;
        })
      );
    }
    [...faces.children].forEach((button, i) => {
      const pressed = String(list[i]?.id === this.active);
      if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
    });
  }

  building() {
    const b = this.scene.selected;
    $('inspector').hidden = !b;
    document.body.toggleAttribute('data-inspecting', !!b);
    if (!b) {
      this.note = '';
      return;
    }
    const owner = b.ownerId ? this.people.get(b.ownerId)?.name : undefined;
    const here = [...this.people.values()]
      .filter((c) => c.indoors === b.id || c.serves === b.id || c.atFire === b.id)
      .map((c) => c.name);
    const key = JSON.stringify([b, owner, here]);
    if (key === this.note) return;
    this.note = key;
    const lines: string[] = [];
    if (b.site) lines.push('Under construction');
    else if (b.condition <= 0) lines.push('In ruins');
    else if (b.works !== undefined) lines.push('Being extended');
    else if (b.sale) lines.push((b.sale.open ? 'Open' : 'Closed') + ' · ' + b.sale.wares);
    else if (b.kind === 'market' && !b.stock?.length) lines.push('No goods on offer');
    if (here.length) lines.push('Here now · ' + here.join(', '));
    if (!b.site && b.condition > 0 && b.condition < 100) lines.push('Condition ' + Math.round(b.condition) + '%');
    if (b.comfort) lines.push('Comfort ' + b.comfort);
    const market = b.kind === 'market';
    const title = b.kind === 'healer' ? 'Healing house' : pretty(b.kind);
    $('place-title').textContent = owner && !market ? owner + '’s ' + title.toLowerCase() : title;
    $('place-info').replaceChildren(...lines.map((s) => el('p', s)));
    $('prices').hidden = !market && !b.sale;
    $('stock').replaceChildren(
      ...(b.stock ?? [])
        .filter((i) => i.qty > 0)
        .map(({ item, qty }) => {
          const part = el('li');
          part.append(
            this.scene.product(item),
            el('b', String(qty)),
            document.createTextNode(' ' + item.replaceAll('_', ' '))
          );
          return part;
        })
    );
  }
}
