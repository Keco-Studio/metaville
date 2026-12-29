import type { Action, Bundle, Dashboard, Option } from '@metaville/shared';
import './menu.css';

/** "2 to 4" or "2, 3 or 5". */
export const numbers = (all: readonly number[]): string => (all.length > 2 && all.at(-1)! - all[0]! === all.length - 1 ? `${all[0]} to ${all.at(-1)}` : all.length > 1 ? `${all.slice(0, -1).join(', ')} or ${all.at(-1)}` : `only ${all[0]}`);

export class ActionMenu {
  private board?: Dashboard;
  private readonly groups: HTMLSelectElement;
  private readonly list: HTMLElement;
  private readonly form: HTMLFormElement;

  constructor(private readonly dialog: HTMLDialogElement, private readonly trigger: HTMLButtonElement, private readonly send: (action: Action) => void) {
    this.groups = dialog.querySelector('select')!;
    this.list = dialog.querySelector('ul')!;
    this.form = dialog.querySelector('form')!;
    this.groups.onchange = () => this.draw();
    dialog.querySelector('button')!.onclick = () => this.close();
    dialog.addEventListener('close', () => { if (!trigger.closest('[hidden]')) trigger.focus(); });
    this.list.onkeydown = e => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
      const buttons = [...this.list.querySelectorAll('button:not(:disabled)')] as HTMLButtonElement[];
      if (!buttons.length) return;
      const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
      buttons[e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus();
      e.preventDefault();
    };
  }

  update(board: Dashboard): void {
    this.trigger.disabled = false;
    const changed = JSON.stringify(board.options) !== JSON.stringify(this.board?.options);
    this.board = board;
    if (changed && this.dialog.open && this.form.hidden) this.draw();
  }

  open(): void {
    if (!this.board || this.dialog.open) return;
    this.draw();
    this.dialog.showModal();
    this.groups.focus();
  }

  close(): void { this.dialog.close(); }
  reset(): void { this.board = undefined; this.trigger.disabled = true; this.close(); }

  private draw(): void {
    this.form.hidden = true;
    this.list.hidden = false;
    const before = (document.activeElement as HTMLElement | null)?.dataset.choice;
    const options = this.board?.options.filter(o => o.group === this.groups.value) ?? [];
    this.list.replaceChildren(...options.map(o => {
      const li = document.createElement('li'), button = document.createElement('button');
      button.type = 'button'; button.textContent = o.label; button.disabled = !!o.why;
      button.dataset.choice = JSON.stringify(o.action);
      button.onclick = () => o.needs ? this.edit(o) : this.choose(o.action);
      li.append(button);
      if (o.why) { const reason = document.createElement('small'); reason.textContent = o.why; li.append(reason); }
      return li;
    }));
    if (!options.length) { const empty = document.createElement('li'); empty.textContent = 'Nothing available nearby.'; this.list.append(empty); }
    if (before) ([...this.list.querySelectorAll('button')].find(b => b.dataset.choice === before && !b.disabled) ?? this.groups).focus();
  }

  private choose(action: Action): void { this.send(action); this.close(); }

  private edit(o: Option): void {
    const a = structuredClone(o.action), data = this.board!;
    this.list.hidden = true; this.form.hidden = false; this.form.replaceChildren();
    const title = document.createElement('p'); title.textContent = o.label; this.form.append(title);
    const field = <T extends HTMLElement>(label: string, input: T): T => {
      const row = document.createElement('label'); row.append(label, input); this.form.append(row); return input;
    };
    const number = (label: string, value: number, min = 1) => {
      const input = document.createElement('input');
      input.type = 'number'; input.min = String(min); input.max = '1000000'; input.required = true; input.value = String(value);
      return field(label, input);
    };
    const bundle = (label: string, items: string[]) => {
      const select = document.createElement('select');
      for (const i of ['', ...items]) select.add(new Option(i || 'No item', i));
      field(label + ' item', select);
      const qty = number(label + ' quantity', 1), coins = number(label + ' coins', 0, 0);
      function sync() { qty.disabled = !select.value; }
      select.onchange = sync; sync();
      return (): Bundle => ({ item: select.value || null, qty: select.value ? qty.valueAsNumber : 0, coins: coins.valueAsNumber });
    };
    let values = () => true;
    if (a.type === 'talk' || a.type === 'petition') {
      const text = field('Message', document.createElement('textarea'));
      text.maxLength = 200; text.required = true;
      text.oninput = () => text.setCustomValidity('');
      values = () => {
        a.text = text.value.trim();
        if (a.text) return true;
        text.setCustomValidity('Write a message first.');
        text.reportValidity();
        return false;
      };
    } else if ('qty' in a) {
      const qty = number('Quantity', a.qty);
      const price = a.type === 'post_offer' ? number('Coins per item', a.unitPrice) : null;
      const lots = o.lots; if (lots) { qty.min = String(lots[0]); qty.max = String(lots.at(-1)); qty.oninput = () => qty.setCustomValidity(''); }
      values = () => { if (lots && !lots.includes(qty.valueAsNumber)) { qty.setCustomValidity(`You can take ${numbers(lots)}.`); qty.reportValidity(); return false; } a.qty = qty.valueAsNumber; if (price && a.type === 'post_offer') a.unitPrice = price.valueAsNumber; return true; };
    } else if (a.type === 'trade' && 'give' in a) {
      const give = bundle('Give', Object.keys(data.bag)), want = bundle('Receive', data.items);
      values = () => { a.give = give(); a.want = want(); return true; };
    } else if (a.type === 'work_for') {
      const wage = number('Wage in coins', a.wage);
      values = () => { a.wage = wage.valueAsNumber; return true; };
    } else if (a.type === 'build' && 'at' in a) {
      const x = number('Tile X', a.at.x, 0), y = number('Tile Y', a.at.y, 0);
      values = () => { a.at = { x: x.valueAsNumber, y: y.valueAsNumber }; return true; };
    }
    const confirm = document.createElement('button'), back = document.createElement('button');
    confirm.textContent = 'Do it'; confirm.type = 'submit';
    back.type = 'button'; back.textContent = 'Back'; back.onclick = () => { this.draw(); this.groups.focus(); };
    this.form.append(back, confirm);
    this.form.onsubmit = e => { e.preventDefault(); if (values()) this.choose(a); };
    this.form.querySelector<HTMLElement>('input, textarea, select')?.focus();
  }
}
