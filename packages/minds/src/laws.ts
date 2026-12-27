import type { Expr, RuleSet } from '@metaville/shared';
import { HANDY } from '@metaville/sim';
import { kindName, quoted } from './observe';

const list = (r: Record<string, number>): string => Object.entries(r).map(([k, n]) => `${n} ${k}`).join(' + ');
const amount = (e: Expr): string => (typeof e === 'number' ? `${e} coins` : 'coins that depend on the case');
/** Values explained in words below. Any other is one a law has added. */
const TOLD = new Set(['property.enforced', 'property.min_condition', 'food.spoil_days', 'tax.sale_percent', 'needs.fed_per_day', 'needs.energy_per_day',
  'needs.starve_per_day', 'health.cold_percent', 'move.ticks_per_tile', 'nature.growth', 'offer.days', 'work.public_wage', 'town.spend_percent']);

/** The rules as they stand, in words. It says the same for everyone, so DeepSeek can reuse it. */
export function lawsText(r: RuleSet): string {
  const v = r.values, spoil = Number(v['food.spoil_days']), out: string[] = [];
  out.push(v['property.enforced'] ? 'Things have owners: a field or building that belongs to someone can be used only by them, and only its owner may use it. Things without an owner are for everyone.' : 'Anyone may use anything, whoever owns it.');
  out.push(spoil > 0 ? `Food spoils after ${spoil} days.` : 'Food does not spoil.');
  out.push(r.triggers.some(t => t.id === 'sale_tax') ? `The town takes ${v['tax.sale_percent']}% of every sale.` : 'Sales are not taxed.');
  out.push(`Each day costs you about ${v['needs.fed_per_day']} food and ${v['needs.energy_per_day']} energy, out of 100. Starving costs health, and at 0 you collapse and drop all you carry.`);
  if (Number(v['health.cold_percent']) > 0) out.push('Sleeping away from home, and wet weather, can give you a cold. It lasts two days, costs health and makes work half as slow again. Medicine cures it at once.');
  if (r.items[HANDY]) out.push(`A tool makes all gathering faster${r.items[HANDY]!.wearLimit ? `, and wears out after ${r.items[HANDY]!.wearLimit} uses` : ''}.`);
  out.push(`Offers stay on the market for ${v['offer.days']} day(s). The town pays ${v['work.public_wage']} coins for repair work while it has money.`);
  if (Number(v['town.spend_percent']) > 0) out.push(`At nine each morning the town spends ${v['town.spend_percent']}% of what it can spare at the market, from the poorest sellers first: medicine for the ill, bread or meals for the poor, planks for repairs. It buys only what is on offer at a fair price.`);
  for (const [name, a] of Object.entries(r.actions)) if (a.enabled && a.coins !== 0) out.push(`"${name}" costs ${amount(a.coins)}.`);
  for (const [k, x] of Object.entries(v)) if (!TOLD.has(k)) out.push(`${k} is ${x}.`);
  for (const t of r.triggers) if (t.id !== 'sale_tax') out.push(`Law "${t.id}": when ${t.on}, ${JSON.stringify(t.effects).slice(0, 200)}`);

  const good = Object.entries(r.items).filter(([, i]) => i.feeds > 0 || i.heals > 0)
    .map(([k, i]) => `${k} (${[i.feeds > 0 && `feeds ${i.feeds}`, i.heals > 0 && `heals ${i.heals}`].filter(Boolean).join(', ')})`);
  const nodes = Object.entries(r.nodes).map(([k, n]) => `${k} gives ${n.item}${n.tool ? ` and needs a ${n.tool}` : ''}`);
  const recipes = Object.entries(r.recipes).map(([k, x]) => `${k}: ${list(x.in)} makes ${x.qty} ${x.out}${x.building ? ` at ${/^[aeiou]/.test(kindName(x.building)) ? 'an' : 'a'} ${kindName(x.building)}` : ''}`);
  const builds = Object.entries(r.buildings).map(([k, b]) => `${k} (${b.w} by ${b.h}): ${list(b.cost)}`);
  const pets = Object.entries(r.species).map(([k, s]) => `${k} likes ${s.eats} and helps with ${s.helps}`);
  const about = [r.items, r.nodes, r.buildings, r.species].flatMap(t => Object.entries(t).flatMap(([k, x]) => (x.about ? [`- ${k}: "${quoted(x.about, 160)}"`] : [])));
  return [
    ...out.map(x => `- ${x}`), `- Can be eaten: ${good.join(', ')}.`, `- To gather: ${nodes.join('; ')}.`,
    `- To craft: ${recipes.join('; ')}.`, `- To build: ${builds.join('; ')}.`, `- Creatures: ${pets.join('; ')}.`, ...about,
  ].join('\n');
}
