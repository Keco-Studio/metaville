import { parentPort, workerData } from 'node:worker_threads';
import type { RuleChange, WorldState } from '@metaville/shared';
import { probe, tryLaw } from '@metaville/sim';

const { state, changes, days, place, probe: silly } = workerData as { state: WorldState; changes: RuleChange[]; days: number; place?: { count: number }; probe?: true };
parentPort!.postMessage(silly ? probe(state) : tryLaw(state, changes, days, undefined, place));
