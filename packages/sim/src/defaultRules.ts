import type { ActionName, Expr, RuleSet } from '@metaville/shared';

type ActionRule = RuleSet['actions'][ActionName];
const act = (ticks: Expr, more: Partial<ActionRule> = {}): ActionRule =>
  ({ enabled: true, ticks, requires: true, coins: 0, effects: [], ...more });
/** Gathering, crafting and building take their time from the node, recipe or building. */
const base: Expr = { arg: 'base_ticks' };
const owned = { requires: { may_use: 'target' as const } };

const raw = (name: string, more = {}) => ({ name, tags: [], feeds: 0, heals: 0, wearLimit: null, ...more });
const food = (name: string, feeds: number) => raw(name, { tags: ['food'], feeds });

/** The rules on day one. */
export function defaultRules(): RuleSet {
  return {
    values: {
      'property.enforced': true,
      'property.min_condition': 1,
      'food.spoil_days': 0,
      'tax.sale_percent': 5,
      'needs.fed_per_day': 90,
      'needs.energy_per_day': 80,
      'needs.starve_per_day': 100,
      'health.cold_percent': 20,
      'move.ticks_per_tile': 2,
      'nature.growth': 1,
      'offer.days': 1,
      'work.public_wage': 4,
      'town.spend_percent': 30,
    },
    items: {
      grain: raw('Grain'), berries: food('Berries', 8), fish: food('Fish', 12), wood: raw('Wood'),
      stone: raw('Stone'), ore: raw('Ore'), herbs: raw('Herbs', { heals: 5 }),
      flour: raw('Flour'), bread: food('Bread', 30), meal: food('Hot meal', 45), plank: raw('Plank'),
      tool: raw('Tool', { wearLimit: 40 }), medicine: raw('Medicine', { heals: 40 }), meat: food('Meat', 10),
    },
    nodes: {
      field: { item: 'grain', max: 12, regrowPerDay: 6, ticks: 150, skill: 'farming', tool: null },
      berry_bush: { item: 'berries', max: 12, regrowPerDay: 10, ticks: 100, skill: 'foraging', tool: null },
      fishing_spot: { item: 'fish', max: 10, regrowPerDay: 5, ticks: 200, skill: 'fishing', tool: null },
      tree: { item: 'wood', max: 8, regrowPerDay: 1, ticks: 200, skill: 'woodcutting', tool: 'tool' },
      rock: { item: 'stone', max: 20, regrowPerDay: 1, ticks: 250, skill: 'mining', tool: 'tool' },
      ore_vein: { item: 'ore', max: 20, regrowPerDay: 1, ticks: 300, skill: 'mining', tool: 'tool' },
      herb_patch: { item: 'herbs', max: 6, regrowPerDay: 3, ticks: 120, skill: 'foraging', tool: null },
    },
    recipes: {
      flour: { in: { grain: 2 }, out: 'flour', qty: 1, building: 'mill', ticks: 200, skill: 'milling' },
      bread: { in: { flour: 1 }, out: 'bread', qty: 2, building: 'bakery', ticks: 300, skill: 'baking' },
      meal: { in: { fish: 1, berries: 1 }, out: 'meal', qty: 1, building: 'inn', ticks: 300, skill: 'cooking' },
      stew: { in: { meat: 2, berries: 1 }, out: 'meal', qty: 2, building: 'inn', ticks: 400, skill: 'cooking' },
      plank: { in: { wood: 1 }, out: 'plank', qty: 2, building: 'workshop', ticks: 250, skill: 'carpentry' },
      tool: { in: { plank: 1, ore: 1 }, out: 'tool', qty: 1, building: 'workshop', ticks: 600, skill: 'carpentry' },
      medicine: { in: { herbs: 2 }, out: 'medicine', qty: 1, building: 'healer', ticks: 400, skill: 'healing' },
    },
    buildings: {
      house: { name: 'House', w: 4, h: 3, cost: { plank: 10, stone: 6 }, decayPerDay: 4 },
      mill: { name: 'Mill', w: 4, h: 3, cost: { plank: 12, stone: 10 }, decayPerDay: 5 },
      bakery: { name: 'Bakery', w: 4, h: 3, cost: { plank: 12, stone: 8 }, decayPerDay: 5 },
      workshop: { name: 'Workshop', w: 5, h: 3, cost: { plank: 14, stone: 8 }, decayPerDay: 5 },
      inn: { name: 'Inn', w: 5, h: 3, cost: { plank: 16, stone: 10 }, decayPerDay: 5 },
      healer: { name: 'Healer', w: 4, h: 3, cost: { plank: 12, stone: 8 }, decayPerDay: 4 },
      market: { name: 'Market', w: 4, h: 2, cost: { plank: 10, stone: 4 }, decayPerDay: 5 },
      well: { name: 'Well', w: 1, h: 1, cost: { stone: 8 }, decayPerDay: 2 },
    },
    species: {
      mossling: { name: 'Mossling', habitat: 'forest', eats: 'berries', drops: 'herbs', helps: 'woodcutting' },
      pebblit: { name: 'Pebblit', habitat: 'hill', eats: 'herbs', drops: 'stone', helps: 'mining' },
      reedfin: { name: 'Reedfin', habitat: 'tall_grass', eats: 'grain', drops: 'fish', helps: 'fishing' },
      tusker: { name: 'Tusker', habitat: 'forest', eats: 'berries', drops: 'meat', helps: 'hunting', fierce: 30 },
      cragcat: { name: 'Cragcat', habitat: 'hill', eats: 'herbs', drops: 'meat', helps: 'hunting', fierce: 40 },
    },
    actions: {
      move: act(1), gather: act(base, owned), craft: act(base, owned), build: act(base, owned),
      eat: act(50), sleep: act(400), give: act(5), trade: act(10), post_offer: act(10), take_offer: act(10),
      talk: act(10), work_for: act(base), befriend: act(50), hunt: act(400), petition: act(10), wait: act({ arg: 'ticks' }),
    },
    triggers: [{
      id: 'sale_tax', on: 'item_sold', when: true,
      effects: [{
        do: 'transfer_coins', from: 'actor', to: 'treasury',
        amount: { op: '/', a: { op: '*', a: { arg: 'total' }, b: { val: 'tax.sale_percent' } }, b: 100 },
      }],
    }],
  };
}
