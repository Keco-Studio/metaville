import { settings } from './settings';
import { Store, lockWorld } from './store';

// npm run recover: for a world that a law has broken so badly it cannot be restarted, or that has gone wrong by itself.
const path = settings(process.env, process.cwd(), () => {}).METAVILLE_DB ?? 'data/world.db', backup = `${path}.${Date.now()}.backup`;
const lock = lockWorld(path), store = new Store(path), tick = store.recover(backup);
console.log(tick === null
  ? 'Nothing to go back to: the rules have not changed in the saved history, and the world can go on as it is, or no saved moment is sound.'
  : `The world is back at tick ${tick}, before the last rule change or, if there was none, before it went wrong. The world as it was is kept in ${backup}`);
store.close(); lock.release();
