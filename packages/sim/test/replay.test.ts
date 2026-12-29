import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, test } from 'vitest';
import { applyTick, bringUpToDate, deserialize, hashState, serialize } from '../src/index';

test('a save from a rainy day, made before people came in from the rain, is replayed as it was, and lives on by the customs of now', () => {
  // Seed 20 at tick 258000, and what it had become by 260995 when it was made.
  const s = deserialize(gunzipSync(readFileSync(new URL('./fixtures/rain-258000.json.gz', import.meta.url))).toString()); expect(s.dryWait).toBe(true); expect(s.dryHomes).toBeUndefined();
  while (s.tick < 260995) applyTick(s, []); expect(hashState(s)).toBe('1a19181fcf2de5');
  bringUpToDate(s); expect(s.dryHomes).toBe(true); const again = deserialize(serialize(s)); bringUpToDate(again); expect(hashState(again)).toBe(hashState(s)); for (let i = 0; i < 300; i++) { applyTick(s, []); applyTick(again, []); } expect(hashState(again)).toBe(hashState(s));
});
