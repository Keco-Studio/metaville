import type { Option, Pos } from '@metaville/shared';
import { icon } from './icons';

export type Worksite = { id: string; kind: string; door?: Pos; name?: string };
export function atSite(o: Option, site: Worksite) {
  const a = o.action;
  if (site.kind === 'person') {
    return (
      o.group === 'people' &&
      (('targetId' in a && a.targetId === site.id) || ('employerId' in a && a.employerId === site.id))
    );
  }
  if (site.kind === 'market') return o.group === 'market';
  if (site.kind === 'inn' && (a.type === 'sleep' || a.type === 'eat')) return true;
  if ('targetId' in a && a.targetId === site.id && o.group === 'here') return true;
  return a.type === 'build' && 'siteId' in a && a.siteId === site.id;
}

// All the values, quantities, restrictions and prices remain the ones from
// optionsFor. The same product picture is used at the stall and in the bag.
export function illustrate(button: HTMLButtonElement, o: Option, render: (key: string) => HTMLElement) {
  const art = document.createElement('span');
  art.className = 'art';
  art.setAttribute('aria-hidden', 'true');
  const food = o.product;
  if (food === 'grain' || food === 'flour' || food === 'apple' || food === 'bread' || food === 'fish')
    art.innerHTML = icon[food];
  else if (food) art.append(render(food));
  else {
    const a = o.action;
    art.innerHTML =
      a.type === 'sleep'
        ? icon.sleep
        : a.type === 'move'
          ? icon.compass
          : o.group === 'market'
            ? icon.market
            : a.type === 'wait'
              ? icon.sun
              : o.group === 'people'
                ? icon.hand
                : icon.actions;
  }
  const description = document.createElement('span');
  const [label, ...details] = o.label.split(' · ');
  description.textContent = label;
  if (o.why) {
    button.title = o.label + ' · ' + o.why;
    // A missing ingredient belongs with its recipe. Some actions also
    // include prices or other terms, which must stay visible.
    if (o.action.type === 'craft' && o.why.startsWith('Need ') && details[0]?.startsWith('takes ')) details.shift();
    if (o.action.type === 'gather' && details.length >= 2) details.splice(0, 2);
    details.push(o.why);
  }
  if (details.length) {
    const small = document.createElement('small');
    small.textContent = details.join(' · ');
    description.append(small);
  }
  button.replaceChildren(art, description);
}
