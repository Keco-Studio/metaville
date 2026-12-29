import type { ResourceNode, WorldState } from '@metaville/shared';

/** When the last of something is taken, whoever else was still at it is done there: in the next moment they find it empty, and go to another close by or think again. Whom a person plays, that person tells. */
export function leaveBare(s: WorldState, n: ResourceNode): void {
  if (!s.leaveBare || n.amount >= 1 || n.tilled) return;
  for (const id in s.characters) {
    const c = s.characters[id]!, cur = c.current;
    if (c.driver !== 'human' && cur?.phase === 'doing' && cur.action.type === 'gather' && cur.action.targetId === n.id) { cur.ticksLeft = Math.min(cur.ticksLeft, 1); cur.bare = true; }
  }
}
