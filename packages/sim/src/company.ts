import { own, type Building, type Character, type Id, type Pos, type WorldState } from '@metaville/shared';
import { beastBy } from './beasts';
import { isPlanted } from './garden';
import { isTune } from './music';
import { isGame } from './skittles';
import { distance, footprint, isTucked, isWalkable, tile } from './path';
import { atInn } from './shelter';

/** Whether they like them. */
export const likes = (ch: Character, id: Id | null): boolean => id !== null && (own(ch.relationships, id) ?? 0) >= 8;
/** So close to somebody or to a house that they are there. How far anybody goes to find a friend. */
const NEAR = 2, FAR = 25;
/** Up, about, and not among those who only look on or play. */
const about = (o: Character): boolean => o.status === 'awake' && !o.lodged && !isTune(o.current?.action) && !isGame(o.current?.action);
/** What keeps somebody at the place where they are, out of doors, so that others can stand with them. */
export function outAtWork(s: WorldState, o: Character): 'work' | 'shop' | 'stall' | null {
  const a = o.status === 'awake' && !o.lodged && o.current?.phase === 'doing' ? o.current.action : undefined;
  if (a?.type === 'wait' && a.shopId) return own(s.buildings, a.shopId)?.kind === 'market' ? 'stall' : 'shop';
  return a?.type === 'gather' || a?.type === 'build' ? 'work' : null;
}
/** Somebody they like, at work beside them. */
export const workmate = (s: WorldState, c: Character): Character | undefined => (s.findFriends ? Object.values(s.characters).find(o => o.id !== c.id && likes(c, o.id) && distance(c.pos, tile(o.pos)) <= NEAR && outAtWork(s, o) !== null) : undefined);
/** Right before somebody at work, only one of the two can be seen. */
const hides = (s: WorldState, ch: Character, p: Pos): boolean => Object.values(s.characters).some(o => o.id !== ch.id && o.pos.x === p.x && p.y > o.pos.y && p.y - o.pos.y <= NEAR && outAtWork(s, o) !== null);
const free = (s: WorldState, ch: Character, all: Pos[]): Pos[] => all.filter(p => !hides(s, ch, p) && isWalkable(s, p) && !beastBy(s, p) && !isPlanted(s, p) && !atInn(s, p) && !isTucked(s, p) && !Object.values(s.characters).some(x => x.id !== ch.id && !x.lodged && x.pos.x === p.x && x.pos.y === p.y)).sort((p, q) => distance(ch.pos, tile(p)) - distance(ch.pos, tile(q)));
/** To the left or right of a place, so many steps off. */
const sides = ({ x, y }: Pos, off: number): Pos[] => [{ x: x - off, y }, { x: x + off, y }];
/** At one side of somebody, where there is room and no beast comes: a step further off from those who swing a tool. */
export const besideThem = (s: WorldState, ch: Character, o: Character): Pos | undefined => (about(o) && o.current?.phase !== 'walking' && distance(ch.pos, tile(o.pos)) <= FAR ? free(s, ch, sides(o.pos, outAtWork(s, o) === 'work' ? 2 : 1))[0] : undefined);
/** A step aside, for whoever stands before somebody at work. */
export const stepAside = (s: WorldState, ch: Character): Pos | null | undefined => (s.findFriends && hides(s, ch, ch.pos) ? free(s, ch, sides(ch.pos, 1))[0] ?? null : undefined);
const livesIn = (s: WorldState, b: Building): Character[] => Object.values(s.characters).filter(o => o.homeId === b.id);
const isIn = (s: WorldState, o: Character, b: Building): boolean => o.status === 'awake' && !o.lodged && o.current?.phase !== 'walking' && distance(o.pos, footprint(s.rules, b)) <= NEAR;
/** Where to find a friend who lives here: at the house, somewhere else, or not at all just now. */
export function findFriend(s: WorldState, ch: Character, b: Building): 'home' | Pos | null {
  const friends = livesIn(s, b).filter(o => likes(ch, o.id)); if (friends.some(o => isIn(s, o, b))) return 'home';
  for (const o of friends) { const p = besideThem(s, ch, o); if (p) return p; }
  return null;
}
/** Before the house of others with none of them there, and nobody else either. */
export function atEmptyDoor(s: WorldState, ch: Character): boolean {
  if (!s.findFriends || Object.values(s.characters).some(o => o.id !== ch.id && o.status === 'awake' && !o.lodged && distance(ch.pos, tile(o.pos)) <= NEAR)) return false;
  return Object.values(s.buildings).some(b => (b.kind === 'house' || b.kind === 'hut') && !b.site && b.id !== ch.homeId && distance(ch.pos, footprint(s.rules, b)) <= NEAR && !livesIn(s, b).some(o => isIn(s, o, b)));
}
