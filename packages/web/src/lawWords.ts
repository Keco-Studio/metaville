export type Changed = { in: string; key: string; to: unknown; was: unknown };
type Entry = Record<string, unknown>;

const VALUES: Record<string, string> = {
  'property.enforced': 'Property is protected', 'property.min_condition': 'The condition below which a building is no use',
  'food.spoil_days': 'Days until food spoils (0: never)', 'tax.sale_percent': "The town's share of each sale, in percent",
  'needs.fed_per_day': 'Food people use up in a day', 'needs.energy_per_day': 'Energy people use up in a day', 'needs.starve_per_day': 'Health lost in a day without food',
  'health.cold_percent': 'Chance of a cold, in percent', 'move.ticks_per_tile': 'Time for each step', 'nature.growth': 'How fast things grow (1: as usual)',
  'offer.days': 'Days an offer stays at the market', 'work.public_wage': 'Wage for work for the town', 'town.spend_percent': 'Share of its money the town may spend, in percent',
};
const KINDS: Record<string, string> = { items: 'item', nodes: 'thing to gather from', recipes: 'recipe', buildings: 'building', species: 'creature', offices: 'office' };
const EVENTS: Record<string, string> = {
  day_start: 'every morning', hour_start: 'every hour', character_day: 'every person, once a day', item_gathered: 'everything gathered', item_crafted: 'everything made', item_eaten: 'everything eaten',
  item_sold: 'every item sold', talked: 'every talk', building_built: 'every new building', character_collapsed: 'everyone who collapses',
};
const plain = (key: string): string => key.replace(/_/g, ' ');
const field = (key: string): string => key.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ').toLowerCase();
const entry = (x: unknown): Entry | null => (x !== null && typeof x === 'object' && !Array.isArray(x) ? x as Entry : null);
/** Null when it takes more than a few words. */
function show(x: unknown): string | null {
  if (typeof x === 'boolean') return x ? 'yes' : 'no';
  if (x === null || x === undefined) return 'none';
  if (typeof x === 'number' || typeof x === 'string') return String(x);
  if (Array.isArray(x)) return x.every(i => typeof i === 'string') ? x.join(', ') || 'none' : null;
  const all = Object.entries(x); return all.length > 0 && all.every(([, n]) => typeof n === 'number') ? all.map(([i, n]) => `${String(n)} ${plain(i)}`).join(' and ') : null;
}
function differences(was: Entry, to: Entry, but: string[] = []): string {
  return [...new Set([...Object.keys(was), ...Object.keys(to)])].filter(k => !but.includes(k) && JSON.stringify(was[k]) !== JSON.stringify(to[k]))
    .map(k => { const a = show(was[k]), b = show(to[k]); return a === null || b === null ? `${field(k)} changed` : `${field(k)} ${a} → ${b}`; }).join(', ');
}

/** What a change to the rules does, for the owner. `was` is the entry as it is today. */
export function lawWords({ in: section, key, to, was }: Changed): string {
  if (section === 'values') {
    const what = Object.hasOwn(VALUES, key) ? VALUES[key]! : null, value = show(to) ?? JSON.stringify(to);
    if (to === null) return `Removes the value ${what ?? key}`;
    return was === null || was === undefined ? `New value, ${what ?? key}: ${value}` : `${what ?? key}: ${show(was) ?? JSON.stringify(was)} → ${value}`;
  }
  const now = entry(was), next = entry(to);
  if (section === 'triggers') {
    if (!next) return `Removes the rule "${plain(key)}"`;
    if (now) return `Rule "${plain(key)}": ${differences(now, next) || 'stays as it is'}`;
    const on = String(next.on); return `New rule "${plain(key)}", for ${Object.hasOwn(EVENTS, on) ? EVENTS[on]! : plain(on)}`;
  }
  if (section === 'actions') {
    if (!next) return `Removes the action ${plain(key)}`;
    const rest = differences(now ?? {}, next, ['enabled']);
    if (!now || now.enabled === next.enabled) return `To ${plain(key)}: ${rest || 'stays as it is'}`;
    return `${next.enabled ? `People may ${plain(key)}` : `Nobody may ${plain(key)} any more`}${rest && `; ${rest}`}`;
  }
  const kind = Object.hasOwn(KINDS, section) ? KINDS[section]! : plain(section), called = (e: Entry | null): string => (typeof e?.name === 'string' ? e.name : plain(key));
  if (!next) return `Removes the ${kind} ${called(now)}`;
  if (!now) return `New ${kind}, ${called(next)}${typeof next.about === 'string' ? `: ${next.about}` : ''}`;
  return `${section === 'recipes' ? `Recipe for ${plain(key)}` : called(now)}: ${differences(now, next) || 'stays as it is'}`;
}
