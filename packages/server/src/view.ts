import { own, type Action, type Character, type CharacterView, type WorldState } from '@metaville/shared';

export function characterView(s: WorldState, c: Character): CharacterView {
  return { id: c.id, name: c.name, look: c.look, pos: c.pos, facing: c.facing, status: c.status, driver: c.driver, job: c.job, thought: c.thought, doing: doing(s, c) };
}

/** Follows "is". */
export function doing(s: WorldState, c: Character): string {
  if (c.status === 'collapsed') return 'collapsed';
  if (c.status === 'asleep') return 'sleeping';
  if (!c.current) return 'thinking';
  const what = describe(s, c.current.action);
  return c.current.phase === 'walking' && c.current.action.type !== 'move' ? `on the way to ${what[0]}` : what[1];
}

/** The same action as an aim ("buy bread") and as something under way ("buying bread"). */
function describe(s: WorldState, a: Action): [aim: string, now: string] {
  const item = (id: string | undefined): string => (own(s.rules.items, id)?.name ?? 'something').toLowerCase();
  const who = (id: string): string => own(s.characters, id)?.name ?? 'someone';
  switch (a.type) {
    case 'move': return ['go somewhere', 'walking'];
    case 'gather': {
      const n = own(s.nodes, a.targetId), x = n ? item(own(s.rules.nodes, n.kind)?.item) : 'things left on the ground';
      return [`gather ${x}`, `gathering ${x}`];
    }
    case 'craft': { const x = item(own(s.rules.recipes, a.recipe)?.out); return [`make ${x}`, `making ${x}`]; }
    case 'build': return 'repairId' in a ? ['repair a building', 'repairing a building'] : ['build', 'building'];
    case 'eat': return [`eat ${item(a.item)}`, `eating ${item(a.item)}`];
    case 'sleep': return ['sleep', 'sleeping'];
    case 'give': return [`give ${who(a.targetId)} ${item(a.item)}`, `giving ${who(a.targetId)} ${item(a.item)}`];
    case 'trade': return ['trade', 'trading'];
    case 'post_offer': return a.side === 'sell' ? [`sell ${item(a.item)}`, `selling ${item(a.item)}`] : [`ask for ${item(a.item)}`, `asking for ${item(a.item)}`];
    case 'take_offer': {
      const o = own(s.offers, a.offerId), x = item(o?.item);
      return o?.side === 'buy' ? [`sell ${x}`, `selling ${x}`] : [`buy ${x}`, `buying ${x}`];
    }
    case 'talk': return [`talk to ${who(a.targetId)}`, `talking to ${who(a.targetId)}`];
    case 'work_for': return a.employerId === 'treasury' ? ['work for the town', 'working for the town'] : [`work for ${who(a.employerId)}`, `working for ${who(a.employerId)}`];
    case 'befriend': return ['befriend a creature', 'befriending a creature'];
    case 'petition': return ['petition', 'petitioning'];
    case 'wait': return ['rest', 'resting'];
  }
}
