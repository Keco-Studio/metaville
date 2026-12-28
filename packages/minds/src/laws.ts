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
  out.push(v['property.enforced'] ? 'If a field or building belongs to someone, only its owner may use it.' : 'Anyone may use anything, whoever owns it.');
  out.push(spoil > 0 ? `Food spoils after ${spoil} days.` : 'Food does not spoil.');
  out.push('A change of food feeds a quarter more.');
  out.push(r.triggers.some(t => t.id === 'sale_tax') ? `The town takes ${v['tax.sale_percent']}% of every sale.` : 'Sales are not taxed.');
  out.push(`A day costs you about ${v['needs.fed_per_day']} food and ${v['needs.energy_per_day']} energy, out of 100. Starving costs health, and at 0 you collapse and drop all you carry.`);
  if (Number(v['health.cold_percent']) > 0) out.push('Sleeping away from home or wet weather can give you a cold. It lasts two days, costs health and slows work by half; medicine cures it at once.');
  const beasts = Object.entries(r.species).filter(([, k]) => k.fierce);
  if (beasts.length > 0) out.push(`Beasts wound whoever lingers beside them: ${beasts.map(([k, b]) => `${k} (${b.habitat.replace('_', ' ')})`).join(', ')}. A wound lasts two days and slows work by half; medicine heals it at once. Hunting one gives 3 ${[...new Set(beasts.map(([, b]) => b.drops))].join(' or ')}.`);
  if (r.items[HANDY]) out.push(`A tool makes all gathering faster${r.items[HANDY]!.wearLimit ? `, and wears out after ${r.items[HANDY]!.wearLimit} uses` : ''}.`);
  out.push(`Offers stay on the market for ${v['offer.days']} day(s). The town pays ${Math.floor(Number(v['work.public_wage']))} coins for repair work while it has money.`);
  if (Number(v['town.spend_percent']) > 0) out.push(`At nine each morning the town spends ${v['town.spend_percent']}% of its spare coins on fair offers at the market, poorest sellers first: food for the poor, planks and stone for repairs. But first, medicine for the sick who cannot pay.`);
  for (const [name, a] of Object.entries(r.actions)) if (a.enabled && a.coins !== 0) out.push(`"${name}" costs ${amount(a.coins)}.`);
  for (const [k, x] of Object.entries(v)) if (!TOLD.has(k)) out.push(`${k} is ${x}.`);
  for (const t of r.triggers) if (t.id !== 'sale_tax') out.push(`Law "${t.id}": when ${t.on}, ${JSON.stringify(t.effects).slice(0, 200)}`);

  for (const o of Object.values(r.offices ?? {})) out.push(`${quoted(o.name, 40)}: ${o.seats === 1 ? 'one person' : `${o.seats} people`}, chosen by ${o.chosenBy} for ${o.days} days, may ${o.powers.map(p => (p === 'build' ? 'have things built that belong to everyone' : 'set ground aside for one use')).join(' and ')}.`);

  const does = (of: 'feeds' | 'heals'): string => Object.entries(r.items).filter(([, i]) => i[of] > 0).map(([k, i]) => `${k} ${i[of]}`).join(', ');
  const from = (tool: string | null): string => Object.entries(r.nodes).filter(([, n]) => n.tool === tool).map(([k, n]) => `${k} (${n.item})`).join(', ');
  const nodes = [...new Set(Object.values(r.nodes).map(n => n.tool))].map(t => (t ? `with a ${t}: ${from(t)}` : from(null)));
  const recipes = Object.entries(r.recipes).map(([k, x]) => `${k}: ${list(x.in)} = ${x.qty} ${x.out}${x.building ? ` (${kindName(x.building)})` : ''}`);
  const builds = Object.entries(r.buildings).map(([k, b]) => `${k} (${b.w}x${b.h}): ${list(b.cost)}`);
  const pets = Object.entries(r.species).filter(([, k]) => !k.fierce).map(([k, s]) => `${k} likes ${s.eats}, helps with ${s.helps}`);
  const about = [r.items, r.nodes, r.buildings, r.species].flatMap(t => Object.entries(t).flatMap(([k, x]) => (x.about ? [`- ${k}: "${quoted(x.about, 160)}"`] : [])));
  return [
    ...out.map(x => `- ${x}`), `- Food and what it feeds: ${does('feeds')}. Remedies and what they heal: ${does('heals')}.`, `- To gather: ${nodes.join('; ')}.`,
    `- To craft: ${recipes.join('; ')}.`, `- To build: ${builds.join('; ')}.`, `- Creatures: ${pets.join('; ')}.`, ...about,
  ].join('\n');
}
