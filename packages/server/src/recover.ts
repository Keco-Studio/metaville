import { settings } from './settings';
import { Store, lockWorld } from './store';

// npm run recover: for a world that a law has broken so badly it cannot be restarted.
const path = settings(process.env, process.cwd(), () => {}).METAVILLE_DB ?? 'data/world.db', backup = `${path}.${Date.now()}.backup`;
const lock = lockWorld(path), store = new Store(path), tick = store.recover(backup);
console.log(tick === null
  ? 'The rules have not changed in the saved history, so there is nothing to go back to.'
  : `The world is back at tick ${tick}, just before the last rule change. The world as it was is kept in ${backup}`);
store.close(); lock.release();
