import type { Terrain, WorldState } from '@metaville/shared';

type Plot = [x: number, y: number];
const lots: Record<string, Plot> = {
  inn: [46, 39],
  mill: [41, 41],
  bakery: [44, 48],
  well: [48, 45],
  market: [50, 43],
  miller: [52, 37],
  fisher: [58, 45],
};

/** The small green for a new local game. Lay out the land before the
 * regular doors, paths, wild plants, villagers and animals are placed.
 * Layout is data in the first snapshot, never a rule run on a saved town. */
export function riverside(s: WorldState) {
  for (const b of Object.values(s.buildings)) {
    const lot = lots[b.kind === 'house' && b.ownerId ? s.characters[b.ownerId]!.job : b.kind];
    if (lot) b.pos = { x: lot[0], y: lot[1] };
  }
  const band = (kind: Terrain, x: number, y: number, w = 1, h = 1) => {
    for (let i = 0; i < h; i++) s.terrain.fill(kind, (i + y) * s.width + x, (i + y) * s.width + x + w);
  };
  // The mill race branches off the stream in the north and ends in a
  // duck pond south of the green. Two dry tiles carry the east road.
  band('grass', 40, 36, 23, 16);
  band('grass', 43, 52, 11, 3);
  band('water', 57, 36, 5);
  band('water', 57, 37, 6);
  band('water', 56, 38, 3);
  band('water', 56, 39, 2, 3);
  band('water', 55, 41, 2, 6);
  band('water', 54, 47, 3);
  band('water', 53, 48, 3);
  band('water', 52, 49, 3);
  band('water', 51, 50, 3);
  band('water', 50, 51, 4, 2);
  band('water', 51, 53, 2);
  band('path', 46, 36, 2, 3);
  band('path', 45, 38, 1, 6);
  band('path', 40, 44, 7, 2);
  band('path', 45, 43, 7, 4);
  band('path', 47, 42, 4);
  band('path', 46, 47, 4);
  band('path', 50, 44, 4, 2);
  band('path', 53, 45, 9, 2);
  band('path', 61, 46, 2, 2);
  band('path', 48, 48, 2, 5);
  band('path', 49, 53, 2, 2);
  band('soil', 40, 38, 5, 2);
}

/** One of the farmer's existing strips is beside the mill. */
export const millField = { x: 42, y: 38 };
