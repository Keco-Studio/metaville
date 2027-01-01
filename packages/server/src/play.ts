import { join } from 'node:path';
import { startServer } from './main';

// An independent entry point. It never calls settings(), reads key files,
// accepts sign-ups, supplies an AI provider or uses a hosted town's saves.
const land =
  process.argv.includes('--wild') || (!process.argv.includes('--riverside') && process.env.METAVILLE_LAND === 'wild')
    ? 'wild'
    : 'settled';
const dir = process.env.METAVILLE_THREE_SAVES || join('data', 'three');
const willow = land === 'settled' && !process.argv.includes('--riverside');
const dbPath = join(dir, willow ? 'willowbrook' : land, 'world.db');
const port = Number(process.env.METAVILLE_PORT || 8810);
const seed = Number(process.env.METAVILLE_SEED || 1);
if (!Number.isInteger(port) || port < 0 || port > 65535 || !Number.isSafeInteger(seed)) {
  throw new Error('Please use a valid local port and an integer seed.');
}
const game = await startServer({
  port,
  dbPath,
  land,
  seed,
  residents: 11,
  solo: true,
  ...(willow ? { willow: true } : {}),
  host: '127.0.0.1',
  say: console.log,
  onFail: (e) => console.error('The game has stopped.', e),
});
console.log('Open http://127.0.0.1:' + game.port + '/');
if (willow) console.log('Choose a portrait to play. The crest opens the road between Willowbrook and Riverside.');
console.log(
  'Single player. Villagers follow their routines offline. Saved in ' + dbPath + '. Press Ctrl+C to save and stop.'
);
let done = false;
async function finish() {
  if (done) return;
  done = true;
  await game.close();
  console.log('Saved.');
}
process.on('SIGINT', finish);
process.on('SIGTERM', finish);
