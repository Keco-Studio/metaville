// Lets the worker read TypeScript. Passing `--import tsx` to a worker does not work.
import { register } from 'tsx/esm/api';
register();
await import('./trialWorker.ts');
