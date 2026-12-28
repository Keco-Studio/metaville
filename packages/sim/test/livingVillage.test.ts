import { describe, expect, test } from 'vitest';
import type { WorldEvent } from '@metaville/shared';
import { applyTick, audit, createWorld, deserialize, flood, footprint, hashState, residentCount, serialize } from '../src/index';
import { RESIDENTS } from '../src/residents';

describe('village identity', () => {
  test('a reproducible fresh village has its own households, goals and streets', () => {
    const a = createWorld(27, 11, 'wild'), b = createWorld(33, 11, 'wild');
    expect(hashState(a)).toBe(hashState(createWorld(27, 11, 'wild')));
    expect(a.terrain).not.toEqual(b.terrain);
    expect(Object.values(a.buildings).map(h => h.pos)).not.toEqual(Object.values(b.buildings).map(h => h.pos));
    const people = Object.values(a.characters);
    expect(new Set(people.map(c => c.name)).size).toBe(11);
    expect(people.map(c => c.name)).not.toEqual(Object.values(b.characters).map(c => c.name));
    const goals = people.flatMap(c => c.goals).join(' ');
    for (const c of RESIDENTS) expect(goals).not.toMatch(new RegExp('\\b' + c.name + '\\b'));
  });

  test('homes and plots are dry and reachable, even beside a bend or a bluff', () => {
    for (const seed of [1, 4, 11, 19, 34, 132, 1024]) for (const size of [11, 25] as const) {
      const s = createWorld(seed, size, 'wild'), reaches = flood(s, Object.values(s.characters)[0]!.pos);
      const plots = Object.values(s.nodes).filter(n => n.kind === 'field').map(n => ({ x: n.pos.x - 2, y: n.pos.y, w: 5, h: 2 }));
      for (const r of [...plots, ...Object.values(s.buildings).map(b => footprint(s.rules, b))]) {
        for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
          if (['water', 'wall'].includes(s.terrain[y * s.width + x]!)) throw Error(`seed ${seed}, ${size} at ${x},${y}`);
        }
      }
      for (const c of Object.values(s.characters)) expect(reaches[c.pos.y * s.width + c.pos.x]).toBe(1);
      for (const p of plots) expect(reaches[p.y * s.width + p.x + 2]).toBe(1);
      expect(audit(s)).toEqual([]);
    }
  });
});

test('travellers walk in, meet locals and leave through a pass, including across a save', () => {
  const s = createWorld(57, 11, 'wild'), events: WorldEvent[] = [];
  const founders = Object.keys(s.characters);
  for (let i = 0; i < 250; i++) events.push(...applyTick(s, []));
  const guest = Object.values(s.characters).find(c => c.visit)!;
  expect(guest.pos).toEqual(guest.visit!.gate);
  expect(guest.joined).toBe(false);
  expect(guest.items).toEqual([]); expect(guest.coins).toBe(0);
  expect(residentCount(s)).toBe(11);
  const restored = deserialize(serialize(s));
  let moved = false, last = guest.pos;
  for (let i = 0; i < 11_000 && s.characters[guest.id]; i++) {
    last = guest.pos;
    if (last.x !== guest.visit!.gate.x || last.y !== guest.visit!.gate.y) moved = true;
    events.push(...applyTick(s, []));
    applyTick(restored, []);
  }
  expect(moved).toBe(true); expect(last).toEqual(guest.visit!.gate);
  expect(events.filter(e => e.actorId === guest.id).map(e => e.type)).toEqual(expect.arrayContaining(['arrived', 'talked', 'left']));
  expect(Object.keys(s.characters)).toEqual(founders);
  expect(Object.values(s.characters).every(c => !(guest.id in c.relationships))).toBe(true);
  expect(hashState(s)).toBe(hashState(restored)); expect(audit(s)).toEqual([]);
});

test('storms and closed passes do not spawn stranded travellers', () => {
  for (const storm of [true, false]) {
    const s = createWorld(4, 11, 'wild');
    if (storm) s.weather = { kind: 'storm', untilTick: s.tick + 3000 };
    else s.rules.actions.move.enabled = false;
    s.tick += 249;
    expect(applyTick(s, []).some(e => e.type === 'arrived')).toBe(false);
  }
});
