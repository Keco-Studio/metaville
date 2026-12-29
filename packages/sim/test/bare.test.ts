import type { Character, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, bringUpToDate, countItem, createWorld } from '../src/index';

/** Two people cut the same tree, which has one piece of wood left. The first is nearly done, the second has just begun. */
function last(): { s: WorldState; a: Character; b: Character; tree: string } {
  const s = createWorld(7, 11, 'wild'), [a, b] = Object.values(s.characters) as [Character, Character]; s.creatures = {}; s.tick = 72000 + 9 * 3000; for (const c of Object.values(s.characters)) { c.driver = 'human'; c.plan = []; c.current = null; c.needs = { fed: 100, energy: 100, health: 100 }; }
  const n = Object.values(s.nodes).find(x => x.kind === 'tree')!; n.amount = 1; a.pos = { x: n.pos.x, y: n.pos.y + 1 }; b.pos = { x: n.pos.x + 1, y: n.pos.y }; b.driver = 'routine';
  for (const [c, left] of [[a, 5], [b, 2000]] as const) c.current = { action: { type: 'gather', targetId: n.id }, path: [], phase: 'doing', ticksLeft: left, repaths: 0 };
  return { s, a, b, tree: n.id };
}
const run = (s: WorldState, n: number): void => { for (let i = 0; i < n; i++) applyTick(s, []); }, wood = (s: WorldState, c: Character): number => countItem(s, { kind: 'character', id: c.id }, 'wood');
const at = (c: Character): string | undefined => { const x = c.current?.action; return x?.type === 'gather' ? x.targetId : undefined; };

test('whoever is at a tree when its last wood is taken leaves it at once, and the wood changes hands once', () => {
  for (const driver of ['routine', 'ai'] as const) {
    const { s, a, b, tree } = last(); b.driver = driver; const had = [wood(s, a), wood(s, b)]; run(s, 8);
    expect([wood(s, a) - had[0]!, wood(s, b) - had[1]!, s.nodes[tree]!.amount]).toEqual([1, 0, 0]); expect(at(b), driver).not.toBe(tree);
  }
});
test('as long as there is some left they go on, and so do those a person plays, and people in towns of before', () => {
  const more = last(); more.s.nodes[more.tree]!.amount = 2; run(more.s, 8); expect(at(more.b)).toBe(more.tree); expect(more.b.current!.ticksLeft).toBeGreaterThan(1900);
  const mine = last(); mine.b.driver = 'human'; run(mine.s, 8); expect(at(mine.b)).toBe(mine.tree);
  const old = last(); delete old.s.leaveBare; run(old.s, 8); expect(at(old.b)).toBe(old.tree); bringUpToDate(old.s); expect(old.s.leaveBare).toBe(true);
});
test('what grows again at dawn is not given to whoever had only just begun', () => {
  for (const turned of [false, true]) for (const off of [-1, 0, 1]) {
    const { s, a, b, tree } = last(); s.tick = 87000 + off - 5; b.driver = 'ai'; if (turned) s.characters = Object.fromEntries(Object.entries(s.characters).reverse());
    const had = [wood(s, a), wood(s, b)]; run(s, 12); expect([wood(s, a) - had[0]!, wood(s, b) - had[1]!], `${turned} ${off}`).toEqual([1, 0]); expect(b.current?.ticksLeft ?? 0, `${turned} ${off}`).not.toBe(1);
  }
});
test('a rule that empties a tree is noticed too, and so is one that was empty when an older town is opened', () => {
  const old = last(); delete old.s.leaveBare; old.s.nodes[old.tree]!.amount = 0; old.a.current = null; bringUpToDate(old.s); run(old.s, 3); expect(at(old.b)).not.toBe(old.tree);
  // Opened again, it is as it was.
  const again = last(); bringUpToDate(again.s); expect(again.b.current!.ticksLeft).toBe(2000);
});
