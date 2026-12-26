// Runs the world and the web page together. Ctrl+C stops both, and the world saves first.
import { spawn } from 'node:child_process';

const web = !process.argv.includes('--no-web');
// Links in mails lead to the page that is being worked on.
const env = { ...process.env, ...(web ? { METAVILLE_DEV_PAGE: 'http://127.0.0.1:5173' } : {}) };
const run = (args, cwd) => spawn(process.execPath, args, { stdio: 'inherit', cwd, env });
const children = [run(['--import', 'tsx', 'packages/server/src/run.ts'])];
if (web) children.push(run(['../../node_modules/vite/bin/vite.js'], 'packages/web'));

let stopping = false;
const stop = signal => {
  if (stopping) return;
  stopping = true;
  for (const c of children) c.kill(signal);
};
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => stop('SIGTERM'));
for (const c of children) c.on('exit', code => { stop('SIGTERM'); process.exitCode ||= code ?? 0; });
