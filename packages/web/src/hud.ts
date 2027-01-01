import { TICKS_PER_SECOND, type Dashboard } from '@metaville/shared';

export function showHud(board: Dashboard, root: HTMLElement): void {
  const { needs, coins, bag, doing, remaining } = board;
  for (const key of ['fed', 'energy', 'health', 'coins'] as const) {
    const stat = root.querySelector<HTMLElement>('[data-stat="' + key + '"]')!;
    const value = key === 'coins' ? coins : Math.round(needs[key]);
    const number = stat.querySelector('em')!;
    if (number.textContent === String(value)) continue;
    number.textContent = String(value);
    stat.title = stat.textContent!;
    if (key !== 'coins') {
      stat.style.setProperty('--value', Math.max(0, Math.min(100, value)) + '%');
      stat.classList.toggle('low', value < 25);
    }
  }
  const work = root.querySelector('#activity')!,
    items = root.querySelector('#inventory')!;
  const task = doing + (remaining ? ' · ' + Math.ceil(remaining / TICKS_PER_SECOND) + ' s' : '');
  if (work.textContent !== task) work.textContent = task;
  const carried =
    Object.entries(bag)
      .map(([name, qty]) => qty + ' ' + name)
      .join(', ') || 'empty';
  if (items.textContent !== carried) items.textContent = carried;
}
