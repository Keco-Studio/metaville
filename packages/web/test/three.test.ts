import { afterEach, describe, expect, test, vi } from 'vitest';
import { Group, Vector3 } from 'three';
import type { CharacterView, Place } from '@metaville/shared';
import { Lens } from '../src/three/lens';
import { Plan, UP, STEP_COUNT, hasUpstairs } from '../src/three/plan';
import { insidePath, Streets } from '../src/three/paths';
import { at, dist, tile, within, xyz, type Lot, type Point, type Position, type World } from '../src/three/space';
import { Travel } from '../src/three/travel';
import type { Stage } from '../src/three/stage';
import { House, Places } from '../src/three/places';
import { workAreas, fieldTask, implement, type Task } from '../src/three/tasks';

function site(kind: string, w: number, h: number, grade?: Place['grade']): Place {
  return {
    id: 'b',
    kind,
    pos: { x: 7, y: 7 },
    ownerId: null,
    condition: 100,
    comfort: 5,
    size: { w, h },
    grade,
  };
}
function building(kind: string, w: number, h: number, grade?: Place['grade']) {
  return new Plan({ [kind]: { name: kind, w: 8, h: 6 } }, site(kind, w, h, grade));
}
function town() {
  const w = { width: 30, height: 30, terrain: Array(900).fill('grass') } as World;
  return { w, streets: new Streets(w) };
}
function checkWalk(start: Point, steps: Point[], ok: (p: Point) => boolean) {
  let from = start;
  for (const to of steps) {
    const n = Math.ceil(dist(from, to) / 0.05);
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      if (!ok(at(from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t)))
        throw Error('blocked between ' + JSON.stringify([from, to]));
    }
    from = to;
  }
}

describe('a 3D room comes from the actual saved footprint', () => {
  test('older homes keep their seeded or trade floors and a renovation overrides them', () => {
    const lots = Array.from({ length: 18 }, (_, i) => i);
    expect(lots.filter((i) => hasUpstairs('house', i))).toEqual([13, 14, 15, 16]);
    expect(hasUpstairs('house', 13, 'farmer')).toBe(false);
    expect(hasUpstairs('house', 0, 'cook')).toBe(true);
    expect(hasUpstairs('house', 0, 'cook', false, 1)).toBe(false);
    expect(hasUpstairs('house', 0, 'farmer', true, 2)).toBe(true);
    expect(hasUpstairs('inn', 0, undefined, true, 1)).toBe(true);
    expect(hasUpstairs('mill', 0, 'miller')).toBe(false);
  });
  test('an inn site keeps its footprint and door without arranging bedrolls on each delivery', () => {
    const inn = site('inn', 5, 5);
    const sizes = { inn: { name: 'Inn', w: 7, h: 5 } };
    const finished = new Plan(sizes, inn);
    expect(finished.beds.length).toBeGreaterThan(0);
    expect(finished.rolls.length).toBeGreaterThan(0);
    const unfinished: Partial<Place>[] = [
      { site: { step: 0, has: {} } },
      { site: { step: 1, has: { plank: 3 } } },
      { condition: 0 },
    ];
    for (const partial of unfinished) {
      const plan = new Plan(sizes, { ...inn, ...partial });
      expect(plan.shell).toEqual(finished.shell);
      expect(plan.door).toEqual(finished.door);
      expect(plan.rolls).toHaveLength(0);
    }
  });
  test('the rooms and their furniture work in old, new and custom sizes', () => {
    for (const kind of ['house', 'hut', 'inn', 'workshop', 'mill', 'bakery', 'healer']) {
      for (const [w, h] of [
        [1, 1],
        [4, 3],
        [5, 3],
        [5, 4],
        [7, 5],
        [8, 6],
        [2, 6],
        [7, 2],
      ])
        for (const grade of kind === 'house' ? ([0, 1] as const) : [undefined]) {
          const p = building(kind, w, h, grade);
          expect(p.lot.w).toBe(w * 1.8);
          expect(p.lot.d).toBe(h * 1.8);
          const goals = [...p.seats, ...p.beds, ...p.rolls, p.work, p.oven];
          for (const stop of goals) {
            if (!stop) continue;
            const path = insidePath(p, stop);
            expect(path?.at(-1), [kind, w, h, stop.pose].join(' ')).toEqual(p.toWorld(stop));
            for (const f of p.fittings) {
              if (
                f.y > 0 ||
                stop.pose === 'bed' ||
                (stop.pose === 'chair' && f.kind === 'chair' && dist(f, stop) < 0.1)
              )
                continue;
              expect(within(stop, f, 0.235), [kind, w, h, stop.pose, f.kind].join(' ')).toBe(false);
            }
          }
        }
    }
  });
  test('the patient is on the couch and extra guests lie on non-overlapping bedrolls', () => {
    const h = building('healer', 4, 3);
    expect(h.beds[0]).toMatchObject({ x: h.fittings.find((f) => f.kind === 'couch')!.x, pose: 'bed' });
    for (const [w, d] of [
      [5, 3],
      [7, 5],
    ]) {
      const p = building('inn', w, d);
      expect(p.beds.length + p.rolls.length).toBeGreaterThanOrEqual(4);
      const occupied: Lot[] = p.fittings.filter((f) => !f.y);
      for (const { mat: m } of p.rolls) {
        expect(m).toBeDefined();
        expect(within(p.work!, m!, 0.39)).toBe(false);
        expect(within(p.threshold, m!, 0.38)).toBe(false);
        expect(
          occupied.some((f) => Math.abs(m!.x - f.x) < (f.w + m!.w) / 2 && Math.abs(m!.z - f.z) < (f.d + m!.d) / 2)
        ).toBe(false);
        occupied.push(m!);
      }
    }
  });
  test('a full inn leaves paths from the door to every bed, seat, mat and the cook', () => {
    for (const [w, h] of [
      [5, 3],
      [5, 4],
      [7, 5],
      [1, 5],
      [7, 1],
      [3, 2],
    ]) {
      const p = building('inn', w, h);
      const mats = p.rolls.map((s) => s.mat!);
      expect(p.beds.length + mats.length).toBeGreaterThanOrEqual(4);
      const standing = p.visitors.filter((s) => mats.every((m) => !within(s, m, 0.392)));
      expect(standing.length).toBeGreaterThan(0);
      for (const stop of [...p.beds, ...p.seats, ...p.rolls, standing[0], standing.at(-1)!, p.work!]) {
        const route = insidePath(p, stop, mats);
        expect(route, [w, h, stop.pose].join(' ')).not.toBeNull();
        expect(dist(route!.at(-1)!, p.toWorld(stop))).toBeLessThan(1e-6);
        // The same path is used backwards on leaving. If the inn fills up
        // during the visit, a route taken earlier must still clear the mats.
        const walk = insidePath(p, stop)!
          .map((q) => p.interior(q))
          .filter((q) => q.y < 0.2);
        const clear = (q: Point) => mats.every((m) => m === stop.mat || !within(q, m, 0.105));
        checkWalk(walk[0], walk.slice(1), clear);
      }
    }
  });
  test('the climb uses every step, stays off the nearest bed and works in reverse', () => {
    for (const p of [building('house', 4, 3, 1), building('inn', 5, 3), building('inn', 7, 5)]) {
      const goal = p.beds[0],
        path = insidePath(p, goal)!.map((q) => p.interior(q));
      const steps = path.filter((q) => q.y > 0.001 && q.y < UP - 0.001);
      expect(steps).toHaveLength(STEP_COUNT - 1);
      steps.forEach((q, i) => {
        expect(q.x).toBeCloseTo(p.stairs!.x);
        expect(q.y).toBeCloseTo((UP * (i + 1)) / STEP_COUNT);
      });
      const landing = path.filter((q) => Math.abs(q.y - UP) < 0.001);
      const aisle = (v: Point) => !p.fittings.some((f) => f.y === UP && within(v, f, 0.325));
      checkWalk(landing[0], landing.slice(1), aisle);
      checkWalk(landing.at(-1)!, landing.slice(0, -1).reverse(), aisle);
    }
  });
});

test('a long walk at four times speed never skips a stretch of street to catch up', () => {
  const streets = new Streets({ width: 90, height: 10, terrain: Array(900).fill('grass') } as World);
  const walk = (x: number) => ({ task: { spot: xyz(tile({ x, y: 4 })), yaw: 0, scale: 1 } });
  const t = new Travel(walk(1).task.spot);
  t.send(walk(1), streets, 0, false);
  // One tile every two ticks, twenty ticks and thirty draws per second.
  for (let frame = 0; frame < 280; frame++) {
    const last = { ...t.pos };
    if (frame % 3 === 0 && frame < 240) t.send(walk(2 + frame / 3), streets, (1000 * frame) / 30, false);
    t.step(1 / 30, false);
    expect(dist(t.pos, last)).toBeLessThan(0.8);
  }
  expect(t.pos).toEqual(walk(81).task.spot);
});

test('a small house changes a visitor’s scale at the door and leaves street walks full size', () => {
  const p = building('house', 2, 2, 1);
  const { streets } = town();
  streets.update([p]);
  const home = { plan: p, mats: [] } as unknown as House;
  const goal = p.beds[0];
  const outside = { task: { spot: xyz(at(p.door.x, p.door.z + 4)), yaw: 0, scale: 1 } };
  const inside = { task: { spot: p.toWorld(goal), yaw: goal.face, scale: p.scale }, visit: { home, goal } };
  const visitor = new Travel(outside.task.spot);
  visitor.send(outside, streets, 0, false);
  expect(p.scale).toBeLessThan(1);
  for (const [i, dest] of [inside, outside].entries()) {
    visitor.send(dest, streets, 100 + i * 5000, false);
    let streetSteps = 0;
    for (let f = 0; f < 150 && !visitor.settled; f++) {
      visitor.step(1 / 30, false);
      if (visitor.pos.z > p.door.z + 0.3) {
        streetSteps++;
        expect(visitor.scale).toBe(1);
      }
    }
    expect(streetSteps).toBeGreaterThan(8);
    expect(visitor.pos).toEqual(dest.task.spot);
    expect(visitor.scale).toBe(dest.task.scale);
  }
});

test('the baker keeps walking out when the next street tile arrives before she reaches the door', () => {
  const p = building('bakery', 7, 5);
  const { streets } = town();
  streets.update([p]);
  const home = { plan: p, mats: [] } as unknown as House;
  const goal = p.oven!;
  const task = (spot: Position) => ({ spot, scale: 1, yaw: 0 });
  const t = new Travel(p.toWorld(goal));
  t.send({ task: task(p.toWorld(goal)), visit: { home, goal } }, streets, 0, false);
  // Elin leaves the oven to buy flour. Each fresh tile used to send her back to the oven.
  for (let i = 0; i < 12; i++) {
    const destination = tile({ x: 10 + i, y: 6 });
    t.send({ task: task(xyz(destination)) }, streets, 400 * i, false);
    for (let j = 0; j < 12; j++) {
      const from = { ...t.pos };
      t.step(1 / 30, false);
      if (t.visit) expect(dist(t.pos, p.door)).toBeLessThanOrEqual(dist(from, p.door) + 1e-6);
    }
  }
  expect(t.visit).toBeUndefined();
});

test('a change of mind halfway upstairs retraces the steps, reduced motion jumps directly to bed', () => {
  const p = building('house', 4, 3, 1),
    { streets } = town();
  streets.update([p]);
  const house = { plan: p, mats: [] } as unknown as House,
    goal = p.beds[0];
  const task = (spot: Position) => ({ spot, yaw: 0, scale: 1 });
  const outside = { task: task(xyz(at(p.door.x, p.door.z + 1.49))) };
  const inside = { task: task(p.toWorld(goal)), visit: { home: house, goal } };
  const tr = new Travel(outside.task.spot);
  tr.send(outside, streets, 0, false);
  tr.send(inside, streets, 10, false);
  for (let i = 0; i < 200 && p.interior(tr.pos).y < 1.225; i++) tr.step(0.016, false);
  const atTurn = p.interior(tr.pos);
  expect(atTurn.y).toBeGreaterThan(1.22);
  expect(atTurn.y).toBeLessThan(1.33);
  tr.send(outside, streets, 1250, false);
  for (let i = 0; i < 200 && !tr.settled; i++) {
    tr.step(0.016, false);
    const q = p.interior(tr.pos);
    expect(q.y).toBeLessThanOrEqual(atTurn.y);
    if (q.y > 0.001) expect(q.x).toBeCloseTo(p.stairs!.x);
  }
  expect(tr.pos).toEqual(outside.task.spot);
  tr.send(inside, streets, 3000, true);
  expect(tr.settled).toBe(true);
  expect(tr.pos).toEqual(inside.task.spot);
  tr.send(outside, streets, 3300, true);
  expect(tr.pos).toEqual(outside.task.spot);
});

test('an angled tap on a roof goes to a dry approach by the doorway', () => {
  const { w, streets } = town(),
    p = building('house', 4, 3, 1);
  streets.update([p]);
  const from = tile({ x: 8, y: 11 });
  const hit = streets.destination(at(0, 0), from, p);
  expect(hit).toEqual({ x: 8, y: 10 });
  w.terrain[10 * w.width + 8] = 'water';
  expect(streets.destination(at(0, 0), from, p)).toEqual({ x: 9, y: 10 });
  expect(streets.destination(tile({ x: 8, y: 10 }), from)).toBeNull();
});

test('a market keeper uses the aisle, and a blocked river requires a bridge', () => {
  const { w, streets } = town(),
    p = building('market', 4, 3);
  streets.update([p]);
  const start = at(p.door.x, p.door.z + 1.4),
    end = p.toWorld(xyz(at(0, p.counter!.z - 1.26)));
  const route = streets.path(start, end)!;
  expect(route.length).toBeGreaterThan(1);
  checkWalk(start, route, (q) => streets.open(q, 0.09));
  for (let i = 0; i < w.height; i++) w.terrain[i * w.width + 14] = 'water';
  const a = tile({ x: 13, y: 9 }),
    b = tile({ x: 15, y: 9 });
  expect(streets.path(a, b)).toBeNull();
  w.terrain[11 * w.width + 14] = 'path';
  checkWalk(a, streets.path(a, b)!, (q) => streets.open(q, 0.094));
});

test('the activity chooses its actual implement, including changes of stage', () => {
  const tool = (doing: string, extra: Partial<CharacterView> = {}) => implement({ doing, ...extra } as CharacterView);
  expect(tool('gathering wood')).toBe('axe');
  expect(tool('gathering stone')).toBe('pick');
  expect(tool('gathering fish')).toBe('rod');
  expect(tool('gathering wood', { bare: true })).toBe('hands');
  expect(tool('hunting cragcat')).toBe('bow');
  expect(tool('mending a hut')).toBe('hammer');
  for (const [item, part, expected] of [
    ['plank', 1, 'saw'],
    ['plank', 2, 'hands'],
    ['bread', 0, 'hands'],
    ['bread', 2, 'peel'],
    ['meal', 1, 'spoon'],
  ] as const)
    expect(tool('making ' + item, { making: { item, part }, indoors: 'b' })).toBe(expected);
});

describe('outdoor work has room to move', () => {
  const carpenter = (x: number, yaw: number) =>
    ({ spot: xyz(at(x, 9)), scale: 1, yaw, object: 'plank', tool: 'saw' }) as Task;
  test('two neighbouring workers keep their trestles separate even when they face one another', () => {
    const { streets } = town();
    const a = carpenter(10, Math.PI / 2),
      b = carpenter(11.8, -Math.PI / 2);
    const lots = (streets.workAreas = workAreas([a, b], streets));
    expect(lots).toHaveLength(2);
    const [one, two] = lots;
    expect(within(one, two, 0.86)).toBe(false);
    for (const task of [a, b]) {
      expect(lots.some((lot) => within(task.spot, lot, 0.36))).toBe(false);
      expect(dist(task.spot, task.aim!)).toBeCloseTo(1.048);
    }
    const from = at(one.x, one.z - 2.9),
      to = at(one.x, one.z + 2.9);
    checkWalk(from, streets.path(from, to)!, (q) => !within(q, one, 0.1));
  });
  test('a passer goes around the laid-out work without turning the sawyer', () => {
    const { streets } = town(),
      worker = carpenter(10, Math.PI / 2);
    const [before] = workAreas([worker], streets);
    const walking = { spot: xyz(before), yaw: 0, scale: 1 };
    const [after] = workAreas([worker, walking], streets);
    expect(after).toEqual(before);
    expect(within(walking.spot, after, 0.36)).toBe(false);
  });
  test('a visitor sits beside the worked patch and walkers skirt it through sowing and harvest', () => {
    // Seed 4, first morning. Calla stops for a chat and sits down right on the tile Tala is digging.
    const { streets } = town();
    const pos = { x: 10, y: 9 },
      works = { x: 10, y: 10 };
    const job = (doing: string, working: boolean) =>
      fieldTask(
        {
          status: 'awake',
          pos: working ? pos : works,
          doing,
          facing: 'up',
          works: working ? works : undefined,
        } as CharacterView,
        streets,
        { all: new Map() },
        { models: new Map() },
        0,
        0
      );
    for (const doing of ['digging over their plot', 'sowing grain', 'gathering grain']) {
      const worker = job(doing, true),
        visitor = job("resting beside Tala's field", false);
      const before = { ...worker.spot };
      streets.workAreas = workAreas([visitor, worker], streets);
      expect(worker.spot).toEqual(before);
      expect(dist(worker.aim!, tile(works))).toBeCloseTo(0);
      expect(dist(visitor.spot, worker.aim!)).toBeGreaterThan(1.17);
      expect(dist(visitor.spot, worker.spot)).toBeGreaterThan(1.17);
      expect(Math.abs(visitor.spot.x - worker.aim!.x)).toBeGreaterThan(1);
      const { x, z } = worker.aim!;
      const path = streets.path(at(x - 2, z), at(x + 2, z))!;
      checkWalk(at(x - 2, z), path, (p) => dist(p, worker.aim!) > 0.54);
    }
    streets.workAreas = workAreas([], streets);
    expect(streets.path(at(17, 18.9), at(21, 18.9))).toHaveLength(1);
  });
  test('a second onlooker stays clear and the riverbank takes precedence over the preferred side', () => {
    const { w, streets } = town();
    const aim = xyz(tile({ x: 10, y: 10 }), 0.093);
    const worker: Task = { spot: xyz(at(aim.x, aim.z - 1.105)), yaw: 0, scale: 1, plot: true, tool: 'spade', aim };
    const watch = (offset: number): Task => ({ spot: xyz(at(aim.x + offset, aim.z)), scale: 1, yaw: Math.PI });
    w.terrain[10 * w.width + 11] = 'water';
    const a = watch(0.4),
      b = watch(-0.4);
    workAreas([a, worker, b], streets);
    expect(a.spot.x).toBeLessThan(aim.x);
    expect(dist(a.spot, b.spot)).toBeGreaterThan(0.88);
    for (const t of [a, b]) {
      expect(streets.open(t.spot, 0.39)).toBe(true);
      expect(dist(t.spot, aim)).toBeGreaterThan(1.17);
    }
  });
  test('the far end of a log cannot overhang the river', () => {
    const { w, streets } = town(),
      worker = carpenter(9.87, Math.PI / 2);
    worker.spot.z = 10.45;
    w.terrain[6 * w.width + 6] = 'water';
    const [bench] = workAreas([worker], streets);
    expect(bench.x).toBeLessThan(worker.spot.x);
    expect(streets.open(bench, 0.44)).toBe(true);
  });
});

describe('the camera and pointer agree', () => {
  afterEach(() => vi.unstubAllGlobals());
  test('the tile at a screen position survives turns, tilt, zoom and an offset viewport', () => {
    vi.stubGlobal('devicePixelRatio', 2);
    vi.stubGlobal('document', { body: { toggleAttribute: () => {}, dataset: {} } });
    const box = { left: 67, top: 23, width: 792, height: 711 };
    const lens = new Lens({ getBoundingClientRect: () => box } as HTMLCanvasElement, () => {});
    lens.reset(92, 90);
    lens.fit(box.width, box.height);
    lens.visit(at(17, 22), 2, 2);
    const mark = at(20, 23);
    for (const angle of [0, 1.18, -3.1, 4.41]) {
      lens.rotate(angle, 0.13);
      lens.update(0.1, true);
      const pt = lens.screen(mark, 0);
      const projected = new Vector3(mark.x, 0, mark.z).project(lens.camera);
      expect(pt.x).toBeCloseTo(((1 + projected.x) * box.width) / 2);
      expect(pt.y).toBeCloseTo(((1 - projected.y) * box.height) / 2);
      const press = { x: pt.x + box.left, y: pt.y + box.top };
      expect(dist(lens.ground(press.x, press.y), mark)).toBeLessThan(0.001);
      lens.step(lens.zoom <= 2, press);
      lens.update(0.1, true);
      expect(dist(lens.ground(press.x, press.y), mark)).toBeLessThan(0.001);
    }
  });
});

test('departing guests and returning diners walk around the cook and people waiting in the inn', () => {
  for (const [w, h] of [
    [3, 2],
    [5, 2],
    [4, 3],
    [5, 3],
    [7, 5],
    [8, 6],
  ]) {
    const { w: world, streets } = town();
    world.sizes = { inn: { name: 'Inn', w, h } };
    const guests = new Places({ scene: new Group() } as unknown as Stage, world);
    const home = new House(guests.root, world, site('inn', w, h), 'inn');
    const plan = home.plan;
    guests.all.set('b', home);
    const views = new Map<string, CharacterView>();
    const visit = (id: string, status = 'awake') =>
      views.set(id, {
        id,
        status,
        indoors: 'b',
        making: id === 'cook' ? { item: 'meal', part: 1 } : undefined,
      } as CharacterView);
    visit('cook');
    plan.seats.forEach((_, i) => visit('seat' + i));
    for (let i = 0; i < 3; i++) visit('standing' + i);
    for (let i = 0; i < Math.max(4, plan.beds.length + 1); i++) visit('sleeper' + i, 'asleep');
    streets.update([plan]);
    guests.assign(views, streets);
    const stop = (id: string) => guests.stop(home, views.get(id)!);
    const waiting = ['cook', 'standing0', 'standing1', 'standing2'].map(stop);
    const task = (spot: Position) => ({ spot, yaw: 0, scale: plan.scale });
    const out = { task: task(xyz(at(plan.door.x, plan.door.z + 1))) };
    for (const id of views.keys()) {
      const goal = stop(id);
      const inside = { task: task(plan.toWorld(goal)), visit: { home, goal } };
      const walk = new Travel(inside.task.spot);
      walk.send(inside, streets, 0, true);
      for (const target of [out, inside]) {
        walk.send(target, streets, 100, false);
        expect(walk.settled).toBe(false);
        let nearest = Infinity;
        for (let f = 0; f < 600 && !walk.settled; f++) {
          walk.step(1 / 60, false);
          const p = plan.interior(walk.pos);
          if (p.y >= 1.5) continue;
          for (const other of waiting) if (other !== goal) nearest = Math.min(nearest, dist(p, other));
        }
        expect(walk.settled).toBe(true);
        expect(nearest, [w, h, id, target === out ? 'leaving' : 'returning'].join(' ')).toBeGreaterThan(0.42);
      }
    }
    guests.dispose();
  }
});

test('the cook, diners and standing guests all have their own places when the small inn fills up', () => {
  const { w: world, streets } = town();
  world.sizes = { inn: { name: 'Inn', w: 5, h: 3 } };
  const guests = new Places({ scene: new Group() } as unknown as Stage, world);
  const home = new House(guests.root, world, site('inn', 5, 3), 'inn');
  const p = home.plan;
  guests.all.set('b', home);
  const views = new Map<string, CharacterView>();
  const visit = (id: string, status: 'asleep' | 'awake') => {
    views.set(id, {
      id,
      status,
      indoors: 'b',
      making: id === 'cook' ? { item: 'meal', part: 1 } : undefined,
    } as CharacterView);
  };
  visit('cook', 'awake');
  for (let i = 0; i < 7; i++) visit('guest' + i, 'awake');
  streets.update([p]);
  guests.assign(views, streets);
  const stop = (id: string) => guests.stop(home, views.get(id)!);
  const waiting = ['guest4', 'guest5', 'guest6'];
  const before = waiting.map(stop);
  expect(stop('cook')).toBe(p.work);
  for (let n = 0; n < 4; n++) {
    visit('sleep' + n, 'asleep');
    guests.assign(views, streets);
    const standing = waiting.map(stop);
    const others = [...p.seats, p.work!];
    for (const s of standing) {
      expect(s.pose).toBe('stand');
      expect(insidePath(p, s, home.mats)).not.toBeNull();
      expect(home.mats.some((m) => within(s, m, 0.27))).toBe(false);
      expect(others.every((o) => dist(o, s) > 0.55)).toBe(true);
      others.push(s);
    }
    expect(standing).toEqual(before);
  }
  expect(home.mats).toHaveLength(2);
  // Keep places even when the guest who took the first one goes home.
  views.delete('guest4');
  guests.assign(views, streets);
  expect(stop('guest5')).toBe(before[1]);
  expect(stop('guest6')).toBe(before[2]);
  visit('newcomer', 'awake');
  guests.assign(views, streets);
  expect(stop('newcomer')).toBe(before[0]);
  guests.dispose();
});
