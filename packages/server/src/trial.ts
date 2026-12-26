import { Worker } from 'node:worker_threads';
import type { RuleChange, WorldState } from '@metaville/shared';
import type { TrialResult } from '@metaville/sim';

const TIMEOUT_MS = 60_000, DAYS = 6;
const no = (reason: string): TrialResult => ({ ok: false, reason, without: [], with: [] });

let last: Promise<unknown> = Promise.resolve();
let stopNow: (() => void) | null = null;
/** Goes up when all trials are stopped, so those still waiting know not to begin. */
let round = 0;

/** Lives through some days on a copy, in a thread of its own, with and without the changes. One at a time; later calls wait. Never rejects. */
export function runTrial(s: WorldState, changes: RuleChange[], { timeoutMs = TIMEOUT_MS, days = DAYS, place }: { timeoutMs?: number; days?: number; place?: { count: number } } = {}): Promise<TrialResult> {
  // Copied now, because the world will have moved on by the time its turn comes.
  const mine = round, state = structuredClone(s), result = last.then(() => (mine === round ? work({ state, changes, days, place }, timeoutMs) : no('the trial was stopped')));
  last = result;
  return result;
}
/** Ends the trial under way and those waiting. */
export function stopTrials(): void { round++; stopNow?.(); }

function work(workerData: object, timeoutMs: number): Promise<TrialResult> {
  return new Promise(ok => {
    let timer: NodeJS.Timeout | undefined;
    let over = false;
    // The thread says goodbye later, when another trial may already be running.
    const end = (r: TrialResult): void => { if (over) return; over = true; clearTimeout(timer); stopNow = null; ok(r); void worker.terminate(); };
    const worker = new Worker(new URL('./trialBoot.mjs', import.meta.url), { workerData });
    timer = setTimeout(() => end(no('the trial took too long')), timeoutMs);
    stopNow = () => end(no('the trial was stopped'));
    worker.once('message', end);
    worker.once('error', e => end(no(`the trial broke down: ${e instanceof Error ? e.message : String(e)}`)));
    worker.once('exit', () => end(no('the trial broke down')));
  });
}
