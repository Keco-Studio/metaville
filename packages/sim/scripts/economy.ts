// A day-by-day report on the economy: npx tsx packages/sim/scripts/economy.ts --seed 1 --days 6 --residents 10
import { parseArgs } from 'node:util';
import { TICKS_PER_DAY, dayOf } from '@metaville/shared';
import { applyTick, audit, createWorld, recentPrice } from '../src/index';

const { values } = parseArgs({ options: { seed: { type: 'string', default: '1' }, days: { type: 'string', default: '6' }, residents: { type: 'string', default: '10' } } });
const s = createWorld(Number(values.seed), Number(values.residents) === 25 ? 25 : 10);
const count = (m: Map<string, number>, k: string, n = 1): void => { m.set(k, (m.get(k) ?? 0) + n); };
const show = (m: Map<string, number>): string => [...m].sort().map(([k, v]) => `${k} ${v}`).join(', ') || 'none';

for (let d = 0; d < Number(values.days); d++) {
  const sold = new Map<string, number>(), other = new Map<string, number>(), errors = new Map<string, number>();
  for (let i = 0; i < TICKS_PER_DAY; i++) for (const e of applyTick(s, [])) {
    if (e.type === 'item_sold') count(sold, String(e.data.item), Number(e.data.qty));
    else if (e.type === 'action_failed') count(errors, String(e.data.error));
    else if (!['hour_start', 'character_day', 'day_start'].includes(e.type)) count(other, e.type);
  }
  const people = Object.values(s.characters).sort((a, b) => b.coins - a.coins);
  console.log(`\nDay ${dayOf(s.tick)}`);
  console.log('  sold    ', show(sold));
  console.log('  prices  ', Object.keys(s.rules.items).flatMap(i => { const p = recentPrice(s, i); return p === null ? [] : [`${i} ${p.toFixed(1)}`]; }).join(', '));
  console.log('  stocks  ', show(new Map(Object.entries(s.ledger.items))));
  console.log('  events  ', show(other));
  console.log('  failures', show(errors));
  console.log('  coins   ', people.map(p => `${p.job} ${p.coins}`).join(', '), `| treasury ${s.treasury}`);
  console.log('  fed     ', people.map(p => `${p.job} ${Math.round(p.needs.fed)}`).join(', '));
}
console.log('\naudit:', audit(s).join('; ') || 'ok');
