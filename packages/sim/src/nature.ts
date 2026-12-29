import { frost } from './flowers';
import { thaw } from './snowman';
import { type Action, TICKS_PER_DAY, TICKS_PER_HOUR, type Disaster, type Input, type Season, type Weather, type WorldEvent, type WorldState } from '@metaville/shared';
import { leaveBare } from './bare';
import { clampNeed } from './effects';
import { newId } from './inventory';
import { distance, footprint } from './path';
import { openRegion, place } from './regions';
import { int } from './rng';

const REGROWTH: Record<Weather['kind'], number> = { clear: 1, rain: 1.5, storm: 1, drought: 0.25, snow: 0.5 };
const WALKING: Record<Weather['kind'], number> = { clear: 1, rain: 1.25, storm: 1.5, drought: 1, snow: 1.5 };
const SEASONS: Record<Season, number> = { spring: 1.25, summer: 1, autumn: 1, winter: 0.5 };
export const growthFactor = (s: WorldState): number => REGROWTH[s.weather.kind] * SEASONS[s.season];
export const walkFactor = (s: WorldState): number => WALKING[s.weather.kind];

/** One clear hour in so many turns to a shower, which lasts a few hours. */
const SHOWER = 50;
const SHOWER_HOURS = [2, 5] as const;
const WARNING = TICKS_PER_DAY;
const DISASTER_GAP = 6 * TICKS_PER_DAY;
const FLOOD_REACH = 6;

export type NatureInput = Extract<Input, { kind: 'set_weather' | 'set_season' | 'warn_disaster' | 'open_region' | 'place' }>;

/** What the new season has put an end to they put down at once, and whatever they had planned of it. */
function putDown(s: WorldState): void {
  if (!s.fullCost) return; const over = (a: Action | undefined): boolean => a?.type === 'build' && (s.season === 'winter' ? 'flowersId' in a || 'gardenId' in a : 'snowmanId' in a);
  for (const c of Object.values(s.characters)) { const now = over(c.current?.action); if (!now && !c.plan.some(over)) continue; if (now) c.current = null; c.plan = c.driver === 'routine' ? [] : c.plan.filter(a => !over(a)); }
}
export function applyNature(s: WorldState, events: WorldEvent[], input: NatureInput): void {
  const tell = (type: string, data: WorldEvent['data']): void => { events.push({ tick: s.tick, type, data }); };
  const refuse = (reason: string): void => tell('nature_refused', { what: input.kind, reason });
  switch (input.kind) {
    case 'set_weather':
      s.weather = { kind: input.weather, untilTick: s.tick + input.hours * TICKS_PER_HOUR };
      return tell('weather_changed', { weather: input.weather, hours: input.hours });
    case 'set_season':
      s.season = input.season; if (s.season === 'winter') frost(s); else thaw(s); putDown(s);
      return tell('season_changed', { season: input.season });
    case 'warn_disaster': {
      if (Object.keys(s.disasters).length > 0) return refuse('a disaster is already on its way');
      if (s.lastDisaster !== null && s.tick - s.lastDisaster < DISASTER_GAP) return refuse('the last disaster was less than six days ago');
      const id = newId(s, 'd');
      s.disasters[id] = { id, kind: input.disaster, strikesTick: s.tick + WARNING };
      return tell('disaster_warned', { disaster: input.disaster, reason: input.reason });
    }
    case 'open_region': {
      const no = openRegion(s, input.side, input.region);
      return no ? refuse(no) : tell('region_opened', { side: input.side, region: input.region });
    }
    case 'place': {
      const got = place(s, input.what, input.count);
      return typeof got === 'string' ? refuse(got) : tell('placed', { what: 'node' in input.what ? input.what.node : input.what.species, count: got });
    }
  }
}

/** Weather that has passed, and disasters whose time has come. */
export function runNature(s: WorldState, events: WorldEvent[]): void {
  if (s.weather.kind !== 'clear' && s.tick >= s.weather.untilTick) {
    s.weather = { kind: 'clear', untilTick: 0 };
    events.push({ tick: s.tick, type: 'weather_changed', data: { weather: 'clear', hours: 0 } });
  } else if (s.weather.kind === 'clear' && s.tick % TICKS_PER_HOUR === 0 && s.tick >= s.weather.untilTick && int(s.rng, 1, SHOWER) === 1) {
    // Skies that were promised clear stay clear until then.
    const weather = s.season === 'winter' ? 'snow' : 'rain', hours = int(s.rng, ...SHOWER_HOURS);
    s.weather = { kind: weather, untilTick: s.tick + hours * TICKS_PER_HOUR };
    events.push({ tick: s.tick, type: 'weather_changed', data: { weather, hours } });
  }
  for (const d of Object.values(s.disasters)) if (s.tick >= d.strikesTick) {
    delete s.disasters[d.id];
    s.lastDisaster = s.tick;
    strike(s, d.kind);
    events.push({ tick: s.tick, type: 'disaster_struck', data: { disaster: d.kind } });
  }
}

function strike(s: WorldState, kind: Disaster['kind']): void {
  const wear = (by: number, hit: (b: WorldState['buildings'][string]) => boolean): void => {
    for (const b of Object.values(s.buildings)) if (hit(b)) b.condition = clampNeed(b.condition - by);
  };
  switch (kind) {
    case 'blight': for (const n of Object.values(s.nodes)) if (n.kind === 'field') { n.amount = Math.floor(n.amount / 2); leaveBare(s, n); } return;
    case 'quake': return wear(25, () => true);
    case 'flood': return wear(40, b => {
      const r = footprint(s.rules, b);
      for (let y = Math.max(0, r.y - FLOOD_REACH); y < Math.min(s.height, r.y + r.h + FLOOD_REACH); y++)
        for (let x = Math.max(0, r.x - FLOOD_REACH); x < Math.min(s.width, r.x + r.w + FLOOD_REACH); x++)
          if (s.terrain[y * s.width + x] === 'water' && distance({ x, y }, r) <= FLOOD_REACH) return true;
      return false;
    });
    case 'wildfire': {
      const trees = Object.values(s.nodes).filter(n => n.kind === 'tree');
      for (let left = Math.floor(trees.length / 3); left > 0; left--) { const n = trees.splice(int(s.rng, 0, trees.length - 1), 1)[0]!; n.amount = 0; leaveBare(s, n); }
    }
  }
}
