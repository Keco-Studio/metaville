import {
  TICKS_PER_HOUR,
  willowId,
  type WillowBatch,
  type WillowTrip,
  type WorldState,
  type WorldEvent,
  FRAME,
} from '@metaville/shared';
import { Village, goods, price, type Outcome } from '../../shared/src/willow/village';
import { meadow } from '../../shared/src/willow/grounds';
import { arrive, lodge } from './newcomers';
import { millField } from './riverside';
import { closeOffer, closeProposal } from './market';
import { countItem, createItem, destroyItem, mintCoins, moveCoins, moveItem } from './inventory';

const counter = { kind: 'counter', id: 'willowbrook' } as const;
const person = (n: number) => ({ kind: 'character', id: willowId(n) }) as const;
const jobs = ['farmer', 'miller', 'baker', 'forager', 'fisher'] as const;
const perMinute = TICKS_PER_HOUR / 60;
let layout: ReturnType<typeof meadow>['paths'] | undefined;
const paths = () => (layout ??= meadow().paths);

/** A single local world. The five neighbours have permanent inventories
 * and stable ids, just like a player who has joined a hosted town. The
 * inn looks after them outside Riverside while they are in Willowbrook. */
export function foundWillowbrook(s: WorldState) {
  if (s.willow) return;
  const v = new Village(paths());
  s.willow = {
    village: v.save(),
    revision: 0,
    paused: false,
    speed: 1,
    visitor: null,
    counter: { id: counter.id, coins: 0, items: [] },
  };
  // The mill field and workbenches beside the bridge are common facilities
  // in this local world. People still own their houses, crops and goods.
  // Ownership of the workshops stays with the residents who sell there.
  s.rules.actions.craft.requires = true;
  const field = Object.values(s.nodes).find(
    (n) => n.kind === 'field' && n.pos.x === millField.x && n.pos.y === millField.y
  );
  if (field) field.ownerId = null;
  s.rules.items.apple = { ...s.rules.items.berries!, name: 'Apple', feeds: 14 };
  // The woodcutter and the miller have the same given name.
  const woodcutter = Object.values(s.characters).find((c) => c.name === 'Bram');
  if (woodcutter) {
    woodcutter.name = 'Bramble';
    for (const c of Object.values(s.characters))
      c.goals = c.goals.map((g) => g.replace(/\bBram\b/g, woodcutter.name));
  }
  for (const p of v.people) {
    const { look, id } = p,
      who = person(id);
    arrive(s, [], {
      kind: 'arrive',
      characterId: who.id,
      grant: { kit: false, coinLimit: 0 },
      name: look.name,
      look: { hair: look.hair, shirt: look.cloth },
      personality: 'From the village of Willowbrook.',
      goals: ['Trade at the market', 'Watch out for the neighbours'],
      job: jobs[id],
    });
    const c = s.characters[who.id];
    if (!c) throw new Error('Could not settle ' + look.name);
    lodge(s, [], c, true);
    c.needs.energy = p.energy;
    mintCoins(s, who, p.coins);
    for (const k of goods) if (p.bag[k]) createItem(s, who, k, p.bag[k]);
  }
  for (const k of goods) createItem(s, counter, k, v.stock[k]);
  mintCoins(s, counter, 500);
}

// Each transfer is checked against the physical stacks before the batch is
// acknowledged. The small bag on the HUD is a projection of these stacks.
function account(s: WorldState, events: WorldEvent[], event: Outcome) {
  const check = (ok: boolean) => {
    if (!ok) throw new Error('Could not settle Willowbrook ' + event.kind);
  };
  if (event.kind === 'cart') {
    check(destroyItem(s, counter, event.item, event.units));
    mintCoins(s, counter, price[event.item] * event.units);
    return;
  }
  const who = person(event.person);
  const c = s.characters[who.id]!;
  switch (event.kind) {
    case 'produce':
      if (event.spent) check(destroyItem(s, who, ...event.spent));
      createItem(s, who, event.item, event.units);
      break;
    case 'eat':
      check(destroyItem(s, who, event.item, 1));
      c.needs.fed = Math.min(100, c.needs.fed + (s.rules.items[event.item]?.feeds ?? 0));
      break;
    case 'trade': {
      const buying = event.units > 0,
        from = buying ? counter : who,
        to = buying ? who : counter;
      // The travelling trader settles the bill for surplus stock between
      // collections too. Credit comes from outside the village.
      if (!buying && s.willow!.counter.coins < -event.amount)
        mintCoins(s, counter, -event.amount - s.willow!.counter.coins);
      check(moveItem(s, from, to, event.item, Math.abs(event.units)));
      check(moveCoins(s, to, from, Math.abs(event.amount)));
      events.push({
        type: 'willow_trade',
        tick: s.tick,
        actorId: who.id,
        data: {
          item: event.item,
          qty: Math.abs(event.units),
          side: buying ? 'buy' : 'sell',
          coins: Math.abs(event.amount),
        },
      });
      break;
    }
  }
}

function square(s: WorldState, events: WorldEvent[]) {
  const area = s.willow!,
    v = new Village(paths(), area.village);
  v.visitor = area.visitor;
  v.onOutcome = (e) => account(s, events, e);
  return v;
}

function remember(s: WorldState, v: Village) {
  const area = s.willow!;
  area.village = v.save();
  for (const p of v.people)
    if (p.id !== area.visitor) {
      const c = s.characters[willowId(p.id)]!;
      c.needs.energy = p.energy;
    }
}

export function runSquare(s: WorldState, events: WorldEvent[], batch: WillowBatch) {
  const area = s.willow;
  if (!area || area.visitor !== null || batch.revision !== area.revision) return;
  const v = square(s, events);
  const start = v.frames;
  for (const a of batch.actions) {
    while (v.frames < start + a.at) v.tick(FRAME);
    v.input(a.input);
  }
  while (v.frames < start + batch.frames) v.tick(FRAME);
  area.revision++;
  area.speed = batch.speed;
  area.paused = batch.paused;
  remember(s, v);
}

export const squareTick = (s: WorldState) => Math.round(s.willow!.village.clock * perMinute);

/** When someone is across the river, everyone at home keeps working on
 * the same clock. A trip never creates a second copy of the traveller. */
export function atHome(s: WorldState, events: WorldEvent[]) {
  const area = s.willow!;
  if (area.visitor === null || squareTick(s) >= s.tick) return;
  const v = square(s, events);
  while (Math.round(v.clock * perMinute) < s.tick) v.tick(FRAME);
  remember(s, v);
}

export function travelBetween(s: WorldState, events: WorldEvent[], trip: WillowTrip) {
  const area = s.willow;
  if (!area || area.revision !== trip.revision || (area.visitor === null) === (trip.person === null)) return;
  const id = trip.person ?? area.visitor!;
  const who = person(id),
    c = s.characters[who.id]!;
  const v = square(s, events),
    p = v.people[id];
  if (trip.person !== null) {
    v.take(p);
    v.take(null);
    lodge(s, events, c, false);
    c.driver = 'human';
    // Square tasks have already settled. Skills, money and food come
    // along, without a second newcomer grant.
    c.needs.energy = Math.ceil(p.energy);
  } else {
    for (const o of Object.values(s.offers)) if (o.by === who.id && o.side !== 'kept') closeOffer(s, o);
    for (const o of Object.values(s.proposals)) if (o.to === who.id || o.from === who.id) closeProposal(s, o);
    lodge(s, events, c, true);
    c.driver = 'routine';
    v.take(p);
    p.energy = c.needs.energy;
    p.coins = c.coins;
    for (const k of goods) p.bag[k] = countItem(s, who, k);
    // A traveller may also have brought tools, raw materials or medicine.
    // Keep wear and age on their original stacks. The profile only needs
    // totals, including every batch of each item.
    const extra = new Set(c.items.map((stack) => stack.item));
    for (const k of goods) extra.delete(k);
    if (extra.size)
      p.carried = Array.from(extra, (item) => ({
        name: s.rules.items[item]?.name ?? item,
        qty: countItem(s, who, item),
      }));
    else delete p.carried;
  }
  area.visitor = trip.person;
  area.revision++;
  area.paused = false;
  remember(s, v);
}
