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
test.each([['music-276000', 276907, '9ff612699671c'], ['music-201000', 203995, 'b4fd09431492e']])('a save made when there was music, but nobody lingered yet, is replayed as it was: %s', (name, end, hash) => {
  const s = deserialize(gunzipSync(readFileSync(new URL(`./fixtures/${name}.json.gz`, import.meta.url))).toString()); expect(s.music).toBe(true); expect(s.lingers).toBeUndefined();
  while (s.tick < end) applyTick(s, []); expect(hashState(s)).toBe(hash); bringUpToDate(s); expect(s.lingers && s.dryHomes && s.bedsClear).toBe(true);
});
test.each([['beasts-18000', '31fb804db0c37'], ['selves-18000', 'ed87c2a5e0463']])('a save made while beasts already had a den, but not yet held quite still, is replayed as it was: %s', (name, hash) => {
  const s = deserialize(gunzipSync(readFileSync(new URL(`./fixtures/${name}.json.gz`, import.meta.url))).toString()); expect(s.wits).toBe(true); expect(s.sharper).toBeUndefined();
  while (s.tick < 42000) applyTick(s, []); expect(hashState(s)).toBe(hash); bringUpToDate(s); expect(s.sharper).toBe(true);
}, 30_000);
test('a save made before anybody asked whether they could begin on a trade is replayed as it was, with the change of trade in it', () => {
  const s = deserialize(gunzipSync(readFileSync(new URL('./fixtures/sharper-668900.json.gz', import.meta.url))).toString()); expect(s.sharper).toBe(true); expect(s.surer).toBeUndefined(); let turns = 0;
  while (s.tick < 680900) for (const e of applyTick(s, [])) if (e.type === 'new_trade') turns++; expect(turns).toBeGreaterThan(0); expect(hashState(s)).toBe('1e5021dbcd0da5'); bringUpToDate(s); expect(s.surer).toBe(true);
}, 30_000);
