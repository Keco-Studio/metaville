import { applyTick, bringUpToDate, createItem, createWorld } from '@metaville/sim';
import { expect, test } from 'vitest';
import { characterView, placesOf } from '../src/view';

test('the fire at home is seen to burn while somebody bakes over it, and only then', () => {
  const s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0]!; for (const o of Object.values(s.characters)) { o.driver = 'human'; o.plan = []; o.current = null; } s.creatures = {}; createItem(s, { kind: 'character', id: c.id }, 'grain', 4); createItem(s, { kind: 'character', id: c.id }, 'wood', 2);
  const lit = () => placesOf(s).filter(b => b.fire !== undefined).map(b => b.id); const seen: string[][] = []; expect(lit()).toEqual([]);
  applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [{ type: 'craft', recipe: 'bread_by_hand', targetId: null }] }]); let done = false;
  for (let t = 0; t < 3000 && !done; t++) { done = applyTick(s, []).some(e => e.type === 'item_crafted'); if (c.current?.phase === 'doing') { seen.push(lit()); expect(characterView(s, c).doing).toBe('baking bread over a fire of twigs at home'); } }
  expect(done).toBe(true); expect(seen.length).toBeGreaterThan(100); for (const x of seen) expect(x).toEqual([c.homeId]); expect(lit()).toEqual([]); expect(s.buildings[c.homeId!]!.fire).toBeUndefined();
  applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [{ type: 'craft', recipe: 'plank_by_hand', targetId: null }] }]); for (let t = 0; t < 50; t++) applyTick(s, []); expect(c.current?.phase).toBe('doing'); expect(lit()).toEqual([]);
});
test('in a house they bake indoors, at a hut before it', () => {
  for (const kind of ['house', 'hut']) {
    const s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0]!, home = s.buildings[c.homeId!]!; for (const o of Object.values(s.characters)) { o.driver = 'human'; o.plan = []; o.current = null; } s.creatures = {}; home.kind = kind; createItem(s, { kind: 'character', id: c.id }, 'grain', 4);
    applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [{ type: 'craft', recipe: 'bread_by_hand', targetId: null }] }]); for (let t = 0; t < 1000 && c.current?.phase !== 'doing'; t++) applyTick(s, []);
    expect(c.current?.phase).toBe('doing'); expect(characterView(s, c).indoors).toBe(kind === 'house' ? home.id : undefined); expect(characterView(s, c).making).toMatchObject({ item: 'bread' });
  }
});
test('a log that burns already is named as such, and no home far away is lit for a loaf begun elsewhere before', () => {
  const s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0]!; for (const o of Object.values(s.characters)) { o.driver = 'human'; o.plan = []; o.current = null; } s.creatures = {}; createItem(s, { kind: 'character', id: c.id }, 'grain', 4);
  delete s.homeFires; applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [{ type: 'move', to: { x: 48, y: 44 } }, { type: 'craft', recipe: 'bread_by_hand', targetId: null }] }]); for (let t = 0; t < 4000 && c.current?.action.type !== 'craft'; t++) applyTick(s, []); for (let t = 0; t < 50; t++) applyTick(s, []);
  for (const now of [false, true]) { if (now) bringUpToDate(s); expect(c.current?.phase).toBe('doing'); expect(characterView(s, c).doing).toBe('making bread'); expect(placesOf(s).filter(b => b.fire !== undefined)).toEqual([]); }
  c.current = null; applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [{ type: 'craft', recipe: 'bread_by_hand', targetId: null }] }]); s.buildings[c.homeId!]!.fire = s.tick + 90_000; expect(characterView(s, c).doing).toContain('home');
  for (let t = 0; t < 4000 && !characterView(s, c).making; t++) applyTick(s, []); expect(characterView(s, c).doing).toBe('baking bread over the fire at home');
});
