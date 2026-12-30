import { AREA_NAMES, asTold, type AreaUse, TICKS_PER_HOUR, TICKS_PER_SECOND, dayOf, hourOf, isNight, own, type Character, type Id, type Law, type Scene, type WorldEvent, type WorldState } from '@metaville/shared';
import { distance, footprint, tile } from '@metaville/sim';
import { atEase } from './pastime';
import { doing, seen } from './view';

const seconds = (n: number): number => n * TICKS_PER_SECOND;
const STAY = seconds(20), CUT_IN = seconds(5), LONG = seconds(90), HALF_LIFE = seconds(30), RECENT = seconds(180), FRESH = seconds(30);
const CLEARLY = 1.3, WEAK = 25, HUNGRY = 25, TIRED = 15, COMPANY = 5, DAWN = 5, LONGEST = 90;

/** Decides whom everyone watches, and says in one line why. The same for all viewers, so it costs the same for one or two hundred. */
export class Director {
  private readonly points = new Map<Id, { n: number; at: number }>();
  /** When each was last on screen. */
  private readonly shown = new Map<Id, number>();
  private readonly weak = new Set<Id>();
  private readonly collapsed = new Map<Id, number>();
  /** The last thing worth telling about each person. */
  private readonly news = new Map<Id, { tick: number; law: boolean; text(): string }>();
  private scene: Scene | null = null;
  private since = 0;

  /** The scene, when it changes. */
  onTick(s: WorldState, events: WorldEvent[]): Scene | null {
    for (const e of events) this.take(s, e);
    if (this.scene && s.tick % TICKS_PER_SECOND !== 0) return null;
    const people = Object.values(s.characters);
    for (const m of [this.points, this.shown, this.news, this.collapsed]) for (const id of m.keys()) if (!own(s.characters, id)) m.delete(id);
    for (const c of people) {
      if (c.needs.health >= WEAK) this.weak.delete(c.id);
      else if (!this.weak.has(c.id)) { this.weak.add(c.id); this.add(s, c.id, 50); }
    }
    const next = this.choose(s, people);
    if (!next) return null;
    if (next.id !== this.scene?.id) this.since = s.tick;
    this.shown.set(next.id, s.tick);
    const caption = this.caption(s, next);
    if (this.scene?.id === next.id && this.scene.caption === caption) return null;
    return this.scene = { id: next.id, caption };
  }
  /** What is on now, for someone who has just arrived. */
  get current(): Scene | null { return this.scene; }

  private choose(s: WorldState, people: Character[]): Character | undefined {
    const present = own(s.characters, this.scene?.id), stay = s.tick - this.since;
    // Sleepers are all alike, so the camera rests too.
    if (present && people.every(c => c.status === 'asleep')) return present;
    if (present && stay >= CUT_IN && !this.collapsed.has(present.id)) {
      const fallen = people.find(c => c.status === 'collapsed' && s.tick - (this.collapsed.get(c.id) ?? -FRESH) < FRESH);
      if (fallen) return fallen;
    }
    if (present && stay < STAY) return present;
    let best: Character | undefined, most = -Infinity;
    // Don't cut to someone already on their way out of the valley.
    for (const c of people) if (c !== present && (!c.visit || c.visit.until - s.tick >= STAY)) { const n = this.score(s, c, people); if (n > most) { most = n; best = c; } }
    if (!present || !best) return best ?? present ?? people[0];
    const mine = this.score(s, present, people);
    return most > (stay >= LONG ? mine : Math.max(mine, mine * CLEARLY)) ? best : present;
  }

  private score(s: WorldState, c: Character, people: Character[]): number {
    const p = this.points.get(c.id), last = this.shown.get(c.id), ago = last === undefined ? Infinity : s.tick - last;
    const n = p ? p.n * 0.5 ** ((s.tick - p.at) / HALF_LIFE) : 0, idle = c.status === 'asleep' || (c.status === 'awake' && !c.current && c.plan.length === 0);
    // Less than a point: between equals, those not seen for long, and those in company.
    const near = people.some(o => o !== c && o.status === 'awake' && Math.hypot(o.pos.x - c.pos.x, o.pos.y - c.pos.y) <= COMPANY);
    return (ago < RECENT && c.id !== this.scene?.id ? n / 2 : n) - (idle ? 40 : 0) + 0.6 * Math.min(1, ago / (4 * RECENT)) + (near ? 0.2 : 0);
  }
  private add(s: WorldState, id: Id | undefined, n: number, text?: () => string, law = false): void {
    if (!id || !own(s.characters, id)) return;
    const p = this.points.get(id);
    this.points.set(id, { n: n + (p ? p.n * 0.5 ** ((s.tick - p.at) / HALF_LIFE) : 0), at: s.tick });
    if (text) this.news.set(id, { tick: s.tick, law, text });
  }

  private take(s: WorldState, e: WorldEvent): void {
    const d = e.data, a = e.actorId, b = e.targetId, name = (id: Id | undefined): string => own(s.characters, id)?.name ?? 'someone', both = (n: number, text: string): void => { this.add(s, a, n, () => text); this.add(s, b, n, () => text); };
    const thing = (kind: 'items' | 'buildings' | 'species', id: unknown): string => (own<{ name: string }>(s.rules[kind], String(id))?.name ?? 'something').toLowerCase();
    switch (e.type) {
      case 'character_collapsed': if (a) this.collapsed.set(a, s.tick); return this.add(s, a, 50);
      case 'arrived': return this.add(s, a, 40, () => `${name(a)} has just come to town`);
      case 'recovered': if (a) this.collapsed.delete(a); return this.add(s, a, 15, () => `${name(a)} is back on their feet`);
      case 'petitioned': return this.add(s, a, 40, () => (d.office ? `${name(a)} wants ${d.title}` : `${name(a)} speaks ${d.stance} "${d.title}"`), true);
      case 'area_marked': return this.add(s, a, 40, () => `${name(a)} set ground aside for ${AREA_NAMES[d.use as AreaUse]}: ${d.why}`);
      case 'road_begun': return this.add(s, a, 40, () => `${name(a)} is having ${d.to === 'market' ? 'the ground round the market paved' : 'a road laid'}: ${d.why}`);
      case 'road_finished': return this.add(s, a, 30, () => `${name(a)} laid the last stone ${d.to === 'market' ? 'round the market' : 'of a road'}`);
      case 'elected': return this.add(s, a, 45, () => `${name(a)} is now the ${d.office}`);
      case 'law_announced': {
        const l = own(s.laws, String(d.law));
        if (l) for (const c of touchedBy(s, l)) this.add(s, c.id, 40, () => (own(s.laws, l.id) ? `${c.name} is ${seen(s, c)}. Coming ${inTime(l.effectTick - s.tick)}: "${l.title}"` : ''), true);
        return;
      }
      case 'talked': {
        // Only for as long as it is so: a word said half a minute ago, to somebody who is across the field by now, is no talk.
        const until = s.tick + A_WORD, still = (x: Id | undefined, y: Id | undefined) => (): string => (s.tick < until && together(s, x, y) ? `${name(x)} is talking to ${name(y)}` : '');
        this.add(s, a, 30, still(a, b)); return this.add(s, b, 30, still(b, a));
      }
      case 'hired': return both(25, `${name(a)} hired ${name(b)} for ${coins(d.wage)}`);
      case 'item_sold': {
        // One of them left it at the market, or an order for it, and need not be there.
        const n = 15 + Math.min(20, Math.floor(Number(d.total) / 5)), keeper = own(s.characters, String(d.keeper ?? '')), what = `${d.qty} ${thing('items', d.item)}`, paid = `at the market for ${coins(d.total)}`, there = [a, b].map(id => atMarket(s, id));
        // In a shop: from whoever stood behind the counter.
        if (d.at !== undefined) {
          const said = `${name(b)} bought ${what} ${keeper ? `from ${keeper.name}, who sells for ${name(a)}` : `from ${name(a)}`}, at the ${thing('buildings', d.at)} for ${coins(d.total)}`; this.add(s, keeper?.id ?? a, n, () => said); return this.add(s, b, n, () => said);
        }
        this.add(s, a, n, () => (there[0] ? `${name(a)} sold ${what} ${paid}` : `${name(b)} bought ${what} of ${name(a)}'s ${paid}`));
        return this.add(s, b, n, () => (there[1] ? `${name(b)} bought ${what} of ${name(a)}'s ${paid}` : `${name(a)} brought ${what} to the market that ${name(b)} had ordered`));
      }
      case 'traded': return both(15, d.got === 'nothing' ? `${name(a)} gave ${name(b)} ${d.gave}` : `${name(a)} and ${name(b)} made a swap`);
      case 'gave': return both(15, `${name(a)} gave ${name(b)} ${d.qty} ${thing('items', d.item)}`);
      case 'site_marked': return this.add(s, a, 25, () => `${name(a)} is starting a ${thing('buildings', d.kind)}${d.why ? `: ${d.why}` : ''}`);
      case 'learned_trade': return this.add(s, a, 25, () => `${name(a)} has learned ${String(e.data.skill)} by watching ${name(b)}`);
      case 'new_trade': return this.add(s, a, 25, () => `${name(a)} was a ${d.from} and is a ${d.to} from today`);
      case 'place_sold': return both(30, `${name(a)} sold ${name(b)} the ${thing('buildings', d.kind)} for ${coins(d.coins)}`);
      case 'learned_building': return this.add(s, a, 25, () => `${name(a)} has learned how to build from ${name(b)}`);
      case 'building_built': return this.add(s, a, 15, () => `${name(a)} has built a ${thing('buildings', d.kind)}`);
      case 'furniture_broke': return this.add(s, a, 12, () => `${d.thing} in ${name(a)}'s home has fallen to pieces`);
      case 'built_on': return d.done ? this.add(s, a, 40, () => `${name(a)} has finished ${d.stage}`) : this.add(s, a, 10, () => `${name(a)} is building ${d.stage}`);
      case 'furnished': return this.add(s, a, 15, () => `${name(a)} has put ${d.thing} in their home`);
      case 'flute': return d.what === 'carved' ? this.add(s, a, 15, () => `${name(a)} has carved a flute`) : undefined;
      case 'skittles': return this.add(s, a, 12, d.what === 'carved' ? () => `${name(a)} has carved a set of skittles` : undefined);
      case 'garden_worked': return d.step === 1 ? this.add(s, a, 15, () => `${name(a)} has dug a garden beside their house`) : undefined;
      case 'repaired': return this.add(s, a, 15, () => `${name(a)} has repaired a ${thing('buildings', d.kind)}`);
      case 'wounded': return this.add(s, a, 45, () => `${name(a)} was wounded by a ${thing('species', d.by)}`);
      case 'hunted': return this.add(s, a, 30, () => `${name(a)} hunted down a ${thing('species', d.species)}`);
      case 'befriended': return this.add(s, a, 15, () => `${name(a)} made friends with a ${thing('species', d.species)}`);
    }
  }

  /** The first that says something and fits. */
  private caption(s: WorldState, c: Character): string {
    const n = this.news.get(c.id), fresh = n && s.tick - n.tick < FRESH ? n.text() : '', aim = c.goals[0]?.trim() ?? '', goal = aim && `wants to ${asTold(aim.replace(/[.!]+$/, ''))}`, now = seen(s, c);
    const lines = [
      isNight(s.tick) && Object.values(s.characters).every(x => x.status === 'asleep') ? asleep(s.tick) : '',
      c.status === 'collapsed' ? `${c.name} has collapsed` : '',
      n?.law ? fresh : '',
      c.visit && c.visit.until <= s.tick ? `${c.name} is heading back to the pass` : '',
      c.needs.health < WEAK ? `${c.name} is very weak` : '',
      c.needs.fed < HUNGRY ? `${c.name} is hungry and has ${coins(c.coins)}` : '',
      fresh,
      c.needs.energy < TIRED && c.status === 'awake' ? `${c.name} is worn out` : '',
      goal && c.status === 'awake' ? `${c.name} is ${now} and ${goal}` : '',
      // In fewer words, if that leaves no room for both.
      goal && c.status === 'awake' ? `${c.name} is ${atEase(c) ? 'resting' : doing(s, c)} and ${goal}` : '',
      goal && c.status === 'awake' ? `${c.name} ${goal}` : '',
      `${c.name} is ${now}`,
    ];
    return lines.find(l => l && l.length <= LONGEST) ?? 'Life goes on in town.';
  }
}

/** How long after a word it is still a talk, and how near each other they are for it. */
const A_WORD = seconds(8), BESIDE = 3;
function together(s: WorldState, a: Id | undefined, b: Id | undefined): boolean {
  const x = own(s.characters, a), y = own(s.characters, b); return !!x && !!y && x.status === 'awake' && y.status === 'awake' && distance(x.pos, tile(y.pos)) <= BESIDE;
}
function atMarket(s: WorldState, id: Id | undefined): boolean { const c = own(s.characters, id); return !!c && Object.values(s.buildings).some(b => b.kind === 'market' && distance(c.pos, footprint(s.rules, b)) <= 2); }
const coins = (n: unknown): string => `${Math.round(Number(n))} ${Math.round(Number(n)) === 1 ? 'coin' : 'coins'}`;
const count = (n: number, what: string): string => `${n} ${what}${n === 1 ? '' : 's'}`;
function asleep(tick: number): string {
  const h = hourOf(tick);
  return `The town is asleep. Day ${dayOf(tick) + (h >= DAWN ? 1 : 0)} begins in ${count(((DAWN - h + 24) % 24) || 24, 'hour')}.`;
}
function inTime(ticks: number): string {
  const hours = Math.round(ticks / TICKS_PER_HOUR);
  return hours >= 24 ? `in ${count(Math.round(hours / 24), 'day')}` : hours >= 1 ? `in ${count(hours, 'hour')}` : 'within the hour';
}

/** Those who grow, sell, own or carry what a law is about. Growers and sellers alone, if there are any. */
export function touchedBy(s: WorldState, l: Law): Character[] {
  const words = new Set(l.changes.flatMap(c => [c.key, ...JSON.stringify(c.to).split(/[^a-z0-9_]+/i)])), nodes = Object.values(s.nodes), all = Object.values(s.characters);
  const kinds = (id: Id, xs: { kind: string; ownerId: Id | null }[]): boolean => xs.some(x => x.ownerId === id && words.has(x.kind));
  const makes = all.filter(c => Object.keys(c.asking).some(i => words.has(i)) || nodes.some(n => n.ownerId === c.id && (words.has(n.kind) || words.has(own(s.rules.nodes, n.kind)?.item ?? ''))));
  if (makes.length > 0) return makes;
  return all.filter(c => c.items.some(i => words.has(i.item)) || kinds(c.id, Object.values(s.buildings)) || Object.values(s.creatures).some(x => x.ownerId === c.id && words.has(x.species)));
}
