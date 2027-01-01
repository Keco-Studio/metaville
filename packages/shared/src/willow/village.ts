import { at, dist, sites, keys, benches, local, type Place, type Point } from './landmarks';
import type { Trails } from './navigation';
import type { WillowIntent } from './orders';

export const goods = ['grain', 'flour', 'bread', 'apple', 'fish'] as const;
export type Good = (typeof goods)[number];
export const price: Record<Good, number> = { grain: 2, flour: 6, bread: 5, apple: 3, fish: 5 };
export const labels: Record<Good, string> = {
  grain: 'Grain',
  flour: 'Flour',
  bread: 'Bread',
  apple: 'Apple',
  fish: 'Trout',
};
export type Bag = Record<Good, number>;
export const bag = (extra: Partial<Bag> = {}): Bag => ({ grain: 0, flour: 0, bread: 0, apple: 0, fish: 0, ...extra });
export const cast = [
  {
    name: 'Robin',
    role: 'Farmer',
    job: 'field',
    skin: '#ffbe88',
    hair: '#913719',
    cloth: '#24877a',
    color: '#83be9a',
    accent: '#f5c853',
    start: at(-3.27, -1.72),
    items: bag({ grain: 2 }),
  },
  {
    name: 'Bram',
    role: 'Miller',
    job: 'mill',
    skin: '#cf824f',
    hair: '#482721',
    cloth: '#466ca2',
    color: '#8fb8d5',
    accent: '#d98238',
    start: at(-8.953, -2.13),
    items: bag({ grain: 2 }),
  },
  {
    name: 'Ada',
    role: 'Baker',
    job: 'bakery',
    skin: '#f1ab7a',
    hair: '#552b24',
    cloth: '#cc4231',
    color: '#f4a679',
    accent: '#fff0bf',
    start: at(-4.48, 4.63),
    items: bag({ bread: 2 }),
  },
  {
    name: 'Ivy',
    role: 'Orchard keeper',
    job: 'orchard',
    skin: '#98502e',
    hair: '#301f25',
    cloth: '#914f8b',
    color: '#d09ab4',
    accent: '#f49b46',
    start: at(10.62, -2.08),
    items: bag({ apple: 2 }),
  },
  {
    name: 'Finn',
    role: 'Angler',
    job: 'jetty',
    skin: '#ffc998',
    hair: '#ba4e28',
    cloth: '#39775a',
    color: '#a2c7c6',
    accent: '#ffaf31',
    start: at(5.241, 5.571),
    items: bag(),
  },
] as const;
export type Order =
  | { site: Exclude<Place, 'market'> | 'eat' }
  | { site: 'sleep' }
  | { site: 'market'; side: 'buy' | 'sell'; item: Good; qty: number }
  | { site: 'walk'; point: Point };
export type Action = Order['site'];
export type Resident = {
  id: number;
  look: (typeof cast)[number];
  at: Point;
  heading: number;
  stride: number;
  bag: Bag;
  /** Other goods in the same bag. Use them in Riverside. */
  carried?: { name: string; qty: number }[];
  coins: number;
  lastGood: Good | null;
  energy: number;
  walk: Point[];
  order: Order | null;
  left: number;
  rest: number;
  moving: boolean;
  asleep: boolean;
  cycles: number;
};
type Notice = { id: number; message: string; item?: Good };
const makes: Partial<Record<Action, Good>> = {
  mill: 'flour',
  bakery: 'bread',
  field: 'grain',
  orchard: 'apple',
  jetty: 'fish',
};
export const quantity = (k: Good, n: number) =>
  n + ' ' + labels[k].toLowerCase() + (n > 1 && k === 'apple' ? 's' : '');
const yields: Bag = { grain: 2, flour: 1, bread: 2, apple: 2, fish: 1 };
export const duration: Record<Action, number> = {
  field: 3.2,
  mill: 3.5,
  bakery: 4,
  orchard: 2.9,
  jetty: 5.4,
  well: 2.5,
  inn: 6,
  market: 1.5,
  walk: 0,
  eat: 1.8,
  sleep: 1,
};
const doing: Record<Action, string> = {
  field: 'Harvesting wheat',
  mill: 'Milling grain',
  bakery: 'Baking bread',
  orchard: 'Picking apples',
  jetty: 'Fishing',
  well: 'Drinking water',
  inn: 'Resting at the inn',
  market: 'Trading',
  walk: 'Walking',
  eat: 'Eating',
  sleep: 'Going to bed',
};
export const speed = 2.32;
export const trade = (side: 'buy' | 'sell', item: Good, qty = 1): Order => ({ site: 'market', side, item, qty });
export const work = (site: Exclude<Place, 'market'>): Order => ({ site });
export function activity(c: Resident) {
  if (c.asleep) return 'Sleeping at the inn';
  const q = c.order;
  if (c.moving || c.walk.length) {
    if (!q || q.site === 'walk' || q.site === 'eat') return 'Walking';
    if (q.site === 'sleep') return 'Going to bed';
    return 'Heading to ' + sites[q.site].name.toLowerCase();
  }
  if (q?.site === 'market') return (q.side === 'buy' ? 'Buying ' : 'Selling ') + labels[q.item].toLowerCase();
  return q ? doing[q.site] : 'Taking a breather';
}
export type VillageSave = {
  people: Resident[];
  stock: Bag;
  clock: number;
  seconds: number;
  seed: number;
  control: number | null;
  direction: Point;
  frames: number;
};

/** Outcomes are posted to the real store exactly when the work is done,
 * including the last price and availability check at the market. */
export type Outcome =
  | { kind: 'trade'; person: number; item: Good; units: number; amount: number }
  | { kind: 'produce'; person: number; item: Good; units: number; spent?: [Good, number] }
  | { kind: 'eat'; person: number; item: Good }
  | { kind: 'cart'; item: Good; units: number };

export class Village {
  people: Resident[] = cast.map((look, id) => ({
    id,
    look,
    lastGood: null,
    at: { ...look.start },
    bag: { ...look.items },
    heading: id === 3 ? -1.24 : id === 4 ? 1.49 : 0.36,
    stride: 0,
    coins: [16, 21, 14, 12, 18][id],
    energy: 86 - id * 3,
    walk: [],
    order: null,
    left: 0,
    rest: id * 0.667,
    moving: false,
    asleep: false,
    cycles: 0,
  }));
  stock: Bag = bag({ grain: 4, flour: 4, bread: 5, apple: 6, fish: 3 });
  clock = 9 * 60 + 10;
  seconds = 0;
  control: Resident | null = null;
  direction: Point = at(0, 0);
  notices: Notice[] = [];
  paths: Trails;
  private seed = 832;
  frames = 0;
  visitor: number | null = null;
  onInput?: (event: WillowIntent) => void;
  onOutcome?: (event: Outcome) => void;
  private lastDirection = at(0, 0);
  private random() {
    this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  // Snapshot data contains no DOM or meshes. The control pointer is
  // reconstructed by id and the pathfinder is shared across replays.
  save(): VillageSave {
    return {
      people: this.people,
      stock: this.stock,
      clock: this.clock,
      seconds: this.seconds,
      seed: this.seed,
      control: this.control?.id ?? null,
      direction: this.direction,
      frames: this.frames,
    };
  }
  constructor(paths: Trails, save?: VillageSave) {
    this.paths = paths;
    if (save) {
      this.people = save.people;
      this.stock = save.stock;
      this.clock = save.clock;
      this.seconds = save.seconds;
      this.seed = save.seed;
      this.frames = save.frames;
      this.control = save.control === null ? null : this.people[save.control];
      this.direction = this.lastDirection = save.direction;
      return;
    }
    for (const c of this.people) {
      if (!paths.clear(c.at.x, c.at.z)) c.at = { ...sites[c.look.job].goal };
    }
    this.assign(this.people[4], work('jetty'));
    this.assign(this.people[3], trade('sell', 'apple', 2));
    this.assign(this.people[2], trade('sell', 'bread', 2));
    this.assign(this.people[0], work('field'));
  }
  get day() {
    return Math.floor(this.clock / 1440) + 1;
  }
  get minute() {
    return this.clock % 1440;
  }
  get night() {
    return this.minute >= 20 * 60 || this.minute < 6 * 60;
  }
  input(event: WillowIntent) {
    switch (event.op) {
      case 'take':
        return this.take(event.person === null ? null : this.people[event.person]);
      case 'skip':
        return this.skip();
      case 'walk':
        this.direction = at(event.x, event.z);
        return;
      case 'order':
        if (this.control) return this.assign(this.control, event.order);
    }
  }
  skip() {
    this.onInput?.({ op: 'skip' });
    this.clock = 1440 * (this.day - 1) + (this.night ? (this.minute > 720 ? 1440 : 0) + 460 : 1250);
    this.wake();
  }
  private wake() {
    if (this.night) return;
    for (const c of this.people)
      if (c.asleep) {
        c.asleep = false;
        c.energy = 100;
        c.rest = 0.23 + c.id * 0.632;
      }
  }
  private cancel(c: Resident) {
    c.walk = [];
    c.order = null;
    c.left = 0;
    c.rest = 0;
    c.moving = false;
    c.asleep = false;
  }
  take(c: Resident | null) {
    if (this.control === c) return;
    this.onInput?.({ op: 'take', person: c?.id ?? null });
    this.lastDirection = at(0, 0);
    if (this.control) this.cancel(this.control);
    this.direction = at(0, 0);
    this.control = c;
    if (c) this.cancel(c);
  }
  request(c: Resident, q: Order): string | null {
    if (makes[q.site] && c.energy < 7) return 'Eat from your bag or rest at the inn first.';
    switch (q.site) {
      case 'mill':
        return c.bag.grain < 2 ? 'Harvest two grain at the wheat field first.' : null;
      case 'bakery':
        return !c.bag.flour ? 'Grind two grain at the mill for flour first.' : null;
      case 'eat':
        return !c.bag.bread && !c.bag.apple
          ? 'You need an apple or a loaf of bread.'
          : c.energy >= 99
            ? 'Already full of energy.'
            : null;
      case 'market':
        if (!(q.qty >= 1 && Number.isInteger(q.qty))) return 'Choose a whole number.';
        if (q.side === 'sell') return c.bag[q.item] < q.qty ? 'There isn’t enough in your bag.' : null;
        if (this.stock[q.item] < q.qty) return 'The stall has sold out.';
        return c.coins < price[q.item] * q.qty ? 'You need more coins.' : null;
      default:
        return null;
    }
  }
  destination(c: Resident, q: Order) {
    if (q.site === 'walk') return q.point;
    if (q.site === 'eat') return c.at;
    if (q.site === 'market') {
      const dx = [-0.866, -1.743, 0, 1.747, 0.873][c.id];
      return at(3.16 + dx, 1.914 + dx * 0.14);
    }
    if (q.site === 'inn' || q.site === 'sleep') return sites.inn.goal;
    const p = sites[q.site].goal;
    // Spread out around a busy workstation. A narrow pier has one safe line.
    const reserved = this.people
      .filter((o) => o !== c && o.id !== this.visitor && o.order?.site === q.site)
      .map((o) => o.walk.at(-1) ?? o.at);
    const second =
      q.site === 'mill'
        ? at(-8.99, -2.11)
        : q.site === 'bakery'
          ? local(-8.3, 3.64, 0.295, 1.14, 3.514)
          : q.site === 'orchard'
            ? at(16.12, -2.46)
            : null;
    if (
      second &&
      reserved.some((pos) => dist(p, pos) < 0.87) &&
      this.paths.clear(second.x, second.z) &&
      reserved.every((pos) => dist(second, pos) > 0.83)
    )
      return second;
    for (const [x, z] of [
      [0, 0],
      [-0.83, 0.27],
      [0.82, 0.22],
      [0, 0.96],
      [-1.6, 0.48],
    ]) {
      const target = at(p.x + x, p.z + z);
      if (this.paths.clear(target.x, target.z) && reserved.every((other) => dist(target, other) > 0.77))
        return target;
    }
    return p;
  }
  assign(c: Resident, q: Order): string | null {
    const error = this.request(c, q);
    if (error) return error;
    const dest = this.destination(c, q);
    // Leave a lane in front of the stall. Step back from the counter before turning.
    const counter = this.destination(c, trade('sell', 'grain'));
    const aisle = at(counter.x - 0.084, counter.z + 0.917);
    const arrive = q.site === 'market' && dist(c.at, dest) > 0.97;
    const depart = q.site !== 'market' && dist(c.at, counter) < 0.17 && dist(c.at, dest) > 1;
    const laneOK = this.paths.direct(counter, aisle);
    const route =
      laneOK && (arrive || depart)
        ? this.paths.path(depart ? aisle : c.at, arrive ? aisle : dest)
        : this.paths.path(c.at, dest);
    if (route && laneOK && arrive) route.push(dest);
    if (route && laneOK && depart) route.unshift(aisle);
    if (!route) return 'That spot is blocked. Try open ground.';
    this.cancel(c);
    if (this.onInput && c === this.control && q.site !== 'sleep') this.onInput({ op: 'order', order: q });
    c.order = q;
    c.walk = dist(c.at, dest) > 0.093 ? route : [];
    c.left = duration[q.site];
    return null;
  }
  private complete(c: Resident, q: Order) {
    const fail = this.request(c, q);
    this.cancel(c);
    c.rest = 0.56 + this.random() * 1.26;
    const say = (message: string, item?: Good) => this.notices.push({ id: c.id, message, item });
    if (fail) {
      if (c === this.control) say(fail);
      return;
    }
    if (q.site === 'walk') return;
    if (q.site === 'sleep') {
      c.asleep = this.night;
      return;
    }
    if (q.site === 'eat') {
      const food = c.bag.bread ? 'bread' : 'apple';
      c.bag[food]--;
      this.onOutcome?.({ kind: 'eat', person: c.id, item: food });
      c.energy = Math.min(100, c.energy + (food === 'bread' ? 56 : 35));
      say('Ate ' + (food === 'apple' ? 'an apple' : 'bread'));
      return;
    }
    if (q.site === 'inn' || q.site === 'well') {
      c.energy = q.site === 'inn' ? 100 : Math.min(100, c.energy + 18);
      say(q.site === 'inn' ? 'Rested' : 'Refreshed');
      return;
    }
    if (q.site === 'market') {
      const change = q.qty * (q.side === 'buy' ? 1 : -1),
        amount = price[q.item] * change;
      this.stock[q.item] -= change;
      c.bag[q.item] += change;
      c.coins -= amount;
      this.onOutcome?.({ kind: 'trade', person: c.id, item: q.item, units: change, amount });
      if (change > 0) c.lastGood = q.item;
      say(
        (change > 0 ? 'Bought ' : 'Sold ') +
          quantity(q.item, q.qty) +
          '  ·  ' +
          (amount < 0 ? '+' : '−') +
          Math.abs(amount) +
          ' coins',
        q.item
      );
      return;
    }
    if (q.site === 'mill') c.bag.grain -= 2;
    if (q.site === 'bakery') c.bag.flour--;
    const k = makes[q.site]!;
    c.lastGood = k;
    c.bag[k] += yields[k];
    this.onOutcome?.({
      kind: 'produce',
      person: c.id,
      item: k,
      units: yields[k],
      spent: q.site === 'mill' ? ['grain', 2] : q.site === 'bakery' ? ['flour', 1] : undefined,
    });
    c.cycles++;
    c.energy = Math.max(1, c.energy - 6);
    say('+' + quantity(k, yields[k]), k);
  }
  private choose(c: Resident): Order {
    if (this.night) return { site: 'sleep' };
    if (c.energy < 25) {
      if (c.bag.bread || c.bag.apple) return { site: 'eat' };
      if (this.stock.bread && c.coins >= price.bread) return trade('buy', 'bread');
      return work('inn');
    }
    const job = c.look.job,
      out = makes[job]!;
    if (c.bag[out]) return trade('sell', out, c.bag[out]);
    if (job === 'bakery') {
      if (c.bag.flour) return work('bakery');
      if (this.stock.flour && c.coins >= price.flour) return trade('buy', 'flour');
    }
    if (job === 'mill' || job === 'bakery') {
      if (c.bag.grain >= 2) return work('mill');
      if (this.stock.grain >= 2 && c.coins >= price.grain * 2) return trade('buy', 'grain', 2);
      return work('field');
    }
    return work(job);
  }
  private step(c: Resident, dt: number) {
    if (c.asleep) return;
    const { x, z } = this.direction;
    if (c === this.control && (x || z)) {
      this.cancel(c);
      const dx = x * dt * speed,
        dz = z * dt * speed;
      for (const [u, v] of [
        [dx, dz],
        [dx, 0],
        [0, dz],
      ]) {
        if ((u || v) && this.paths.clear(c.at.x + u, c.at.z + v)) {
          c.stride += Math.hypot(u, v);
          c.at.x += u;
          c.at.z += v;
          c.heading = Math.atan2(u, v);
          c.moving = true;
          break;
        }
      }
      return;
    }
    c.moving = false;
    if (!c.order) {
      if (c === this.control) return;
      c.rest -= dt;
      if (c.rest <= 0) {
        const error = this.assign(c, this.choose(c));
        if (error) c.rest = 0.62;
      }
      return;
    }
    const q = c.order;
    if (c.walk.length) {
      const goal = c.walk[0],
        d = dist(c.at, goal),
        step = Math.min(d, speed * dt * (c === this.control ? 1.24 : 0.83 + c.id * 0.023));
      if (d > 0) {
        const dx = (goal.x - c.at.x) / d,
          dz = (goal.z - c.at.z) / d;
        c.heading = Math.atan2(dx, dz);
        c.stride += step;
        c.moving = true;
        c.at.x += step * dx;
        c.at.z += step * dz;
        c.energy = Math.max(1, c.energy - step * 0.125);
      }
      if (step >= d) c.walk.shift();
      return;
    }
    if (q.site !== 'eat' && q.site !== 'walk') {
      const p =
        q.site === 'mill' || q.site === 'bakery' ? benches[q.site] : sites[q.site === 'sleep' ? 'inn' : q.site];
      c.heading =
        q.site === 'jetty' ? 1.476 : q.site === 'market' ? Math.PI - 0.137 : Math.atan2(p.x - c.at.x, p.z - c.at.z);
    }
    c.left -= dt;
    if (c.left <= 0) this.complete(c, q);
  }
  tick(dt: number) {
    if (this.onInput && (this.direction.x !== this.lastDirection.x || this.direction.z !== this.lastDirection.z)) {
      this.onInput({ op: 'walk', ...this.direction });
      this.lastDirection = this.direction;
    }
    this.frames++;
    this.seconds += dt;
    const hour = Math.floor(this.clock / 60);
    this.clock += dt * (this.night ? 6 : 2.35);
    if (Math.floor(this.clock / 60) !== hour) {
      // A cart takes surplus goods out of the valley each hour.
      for (const k of goods) {
        const units = Math.min(3, Math.max(0, this.stock[k] - 5));
        if (units) {
          this.stock[k] -= units;
          this.onOutcome?.({ kind: 'cart', item: k, units });
        }
      }
    }
    this.wake();
    for (const p of this.people) if (p.id !== this.visitor) this.step(p, dt);
  }
  nearest(c: Resident): Place {
    return keys.reduce((a, b) => (dist(c.at, sites[a].goal) <= dist(c.at, sites[b].goal) ? a : b));
  }
}
