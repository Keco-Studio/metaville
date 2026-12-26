import { TICKS_PER_SECOND, type Dashboard } from '@metaville/shared';

export function showHud(board: Dashboard, root: HTMLElement): void {
  const body = root.querySelector('p')!, work = root.querySelector('small')!;
  const needs = board.needs;
  body.textContent = 'Food ' + Math.round(needs.fed) + ' · Energy ' + Math.round(needs.energy) + ' · Health ' + Math.round(needs.health) + ' · ' + board.coins + ' coins';
  const bag = Object.entries(board.bag).map(([name, qty]) => qty + ' ' + name).join(', ');
  work.textContent = board.doing + (board.remaining ? ' · ' + Math.ceil(board.remaining / TICKS_PER_SECOND) + ' s for this step' : '') + ' · Bag: ' + (bag || 'empty');
}
