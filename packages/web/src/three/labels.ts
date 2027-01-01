import { AREA_NAMES, type AreaView } from '@metaville/shared';
import { stackNames } from '../crowd';
import { el } from '../panel';
import type { Cast } from './cast';
import type { Lens } from './lens';
import { note } from './places';
import { along, at, clamp, TILE } from './space';

type Tag = { id: string; x: number; y: number; w: number; h: number; node: HTMLElement; walks?: boolean };
const signals: Record<string, string> = { talk: '•••', trade: '●', tune: '♫', asleep: 'z Z', ill: '✚', hurt: '✚' };
const text = (use: AreaView['use']) => AREA_NAMES[use].replace('the town ', '').replace(/^./, (c) => c.toUpperCase());

/** Project signs in CSS pixels, so type stays crisp even on a zoomed-out
 * phone. Incoming names and place descriptions never become markup. */
export class Labels {
  private surface = el('div', '', 'markers');
  private labels = new Map<string, HTMLElement>();
  private used = new Set<string>();
  private measure = document.createElement('canvas').getContext('2d')!;
  private widths = new Map<string, number>();
  constructor(private lens: Lens) {
    this.surface.setAttribute('aria-hidden', 'true');
    lens.canvas.after(this.surface);
    void document.fonts.ready.then(() => this.widths.clear());
  }
  private width(s: string) {
    if (this.widths.has(s)) return this.widths.get(s)!;
    this.measure.font = '900 13px "Nunito Variable", Arial, sans-serif';
    const w = Math.ceil(this.measure.measureText(s).width) + 17;
    this.widths.set(s, w);
    return w;
  }
  private get(id: string, style: string, s: string) {
    this.used.add(id);
    let label = this.labels.get(id);
    if (!label) {
      label = el('span');
      this.labels.set(id, label);
      this.surface.append(label);
    }
    if (label.className !== style) label.className = style;
    if (label.textContent !== s) label.textContent = s;
    return label;
  }
  private place(node: HTMLElement, x: number, y: number) {
    const spot = 'translate(' + Math.round(x) + 'px, ' + Math.round(y) + 'px) translateX(-50%)';
    if (node.style.transform !== spot) node.style.transform = spot;
  }
  private areas(areas: AreaView[]) {
    const signs = areas.map((a) => {
      const name = text(a.use);
      const p = this.lens.screen(at(a.x * TILE, (a.y + a.h) * TILE), 0);
      const w = this.width(name),
        h = 20;
      const node = this.get('site-' + a.use, 'district ' + a.use, name);
      return { node, id: a.use, w, h, x: p.x + w * 0.2, y: p.y + h };
    });
    const apart = stackNames(signs.map((s) => ({ ...s, w: s.w + 3, h: s.h + 2 })));
    const bounds = signs.map(({ node, id, w, h, x, y }) => {
      const top = Math.round(y - h - (apart.get(id) ?? 0));
      this.place(node, x, top);
      return { of: id, x: Math.round(x - w * 0.5), y: top, w, h };
    });
    note('signs', JSON.stringify(bounds));
    return signs;
  }
  draw(people: Cast, areas: AreaView[], watch: string | null, hover: string | null, visitor: string | null = null) {
    this.used.clear();
    const { lens } = this;
    const labels: Tag[] = [],
      faces: Tag[] = [];
    const districts = this.areas(lens.whole ? areas : []);
    const names = !lens.dragged && !lens.whole && lens.zoom >= 1;
    for (const [id, a] of people.residents) {
      if (!a.rig.root.visible) continue;
      const v = people.views.get(id)!;
      const p = a.rig.root.position;
      const emphasis = id === hover || (id === watch && !lens.dragged);
      const asleep = v.status === 'asleep' && !a.travel.moving;
      const lying = asleep || (v.status === 'collapsed' && !a.travel.moving);
      const spot = lying ? along(p, a.rig.root.rotation.y, -0.542 * a.travel.scale) : p;
      const head = lens.screen(spot, p.y + (lying ? 1.02 : 2.09) * a.travel.scale);
      if (head.x < 0 || head.x > lens.width || head.y > lens.height + 24 || head.y < 0) continue;
      const signal = asleep
        ? 'asleep'
        : v.status === 'collapsed' || v.hurt
          ? 'hurt'
          : (a.shown ?? (v.ill ? 'ill' : ''));
      // In the square the gold marker identifies the person under
      // control. Keep urgent signs and show a name on hover.
      if (visitor === id && !signal && id !== hover) {
        if (emphasis && lens.width > 480) this.place(this.get('traveller', 'traveller-pin', ''), head.x, head.y - 27);
        continue;
      }
      const visible = visitor ? id === hover : emphasis || (names && !a.travel.visit);
      if (!visible && !signal) continue;
      if (!emphasis && lens.zoom < 0.72) continue;
      const name = visible ? v.name : '';
      const words =
        (v.driver === 'human' ? '⚑ ' : '') + (signals[signal] ?? '') + (name && signal ? '  ' : '') + name;
      const label = this.get('person-' + id, 'badge ' + (emphasis ? 'focus ' : '') + signal, words);
      const w = this.width(words);
      const x = clamp(head.x, w * 0.5 + 2, lens.width - w * 0.5 - 2);
      labels.push({ node: label, id, x, y: head.y - 3, w: w + 2, h: 24, walks: a.travel.moving });
      faces.push({
        node: label,
        id,
        x: head.x,
        y: head.y + lens.scale * 1.36,
        w: lens.scale * 0.952,
        h: lens.scale * 1.36,
      });
    }
    const apart = stackNames(labels, [...faces, ...districts], 58);
    for (const tag of labels) this.place(tag.node, tag.x, tag.y - tag.h - (apart.get(tag.id) ?? 0));
    for (const [id, node] of this.labels)
      if (!this.used.has(id)) {
        this.labels.delete(id);
        node.remove();
      }
  }
}
