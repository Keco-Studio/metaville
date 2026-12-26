import { parentPort, workerData } from 'node:worker_threads';
import type { RuleChange, WorldState } from '@metaville/shared';
import { tryLaw } from '@metaville/sim';

const { state, changes, days, place } = workerData as { state: WorldState; changes: RuleChange[]; days: number; place?: { count: number } };
parentPort!.postMessage(tryLaw(state, changes, days, undefined, place));
