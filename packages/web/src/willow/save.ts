import { MAX_FRAMES, MAX_INPUTS, type WillowBatch, type WillowView } from '../../../shared/src/willow/orders';
import type { Hud } from './hud';
import type { Village } from '../../../shared/src/willow/village';

const endpoint = '/api/willow';
type Receipt = { revision: number; frames: number; visitor: number | null };
type Opening = WillowView & { visitor: number | null; run: string };
type Pending = { run: string; writer: string; batches: WillowBatch[] };
const key = 'metaville.willow.pending';

async function read(): Promise<Opening> {
  const response = await fetch(endpoint, { cache: 'no-store' });
  if (!response.ok) throw new Error('Could not load this village.');
  return await response.json();
}

class Conflict extends Error {}
async function send(url: string, body: object, writer?: string): Promise<Receipt> {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(writer ? { 'X-Willow-Writer': writer } : {}) },
    body: JSON.stringify(body),
    keepalive: true,
  });
  if (r.status === 409) throw new Conflict((await r.json()).error);
  if (!r.ok) throw new Error((await r.json()).error ?? 'The game could not be saved.');
  return await r.json();
}

function keep(log?: Pending) {
  try {
    if (log?.batches.length) sessionStorage.setItem(key, JSON.stringify(log));
    else sessionStorage.removeItem(key);
  } catch {
    /* Normal keepalive saves also work with browser storage disabled. */
  }
}

export async function openSquare() {
  const start = await read();
  let log: Pending | null;
  try {
    log = JSON.parse(sessionStorage.getItem(key) ?? 'null');
  } catch {
    return start;
  }
  if (!log || log.run !== start.run || start.visitor !== null || !Array.isArray(log.batches)) {
    keep();
    return start;
  }
  // A keepalive POST might already be on disk. An exact retry returns
  // the original receipt. A different tab's changes always take priority.
  try {
    while (log.batches.length) {
      await send(endpoint, log.batches[0], log.writer);
      log.batches.shift();
      keep(log);
    }
  } catch (e) {
    if (!(e instanceof Conflict)) throw e;
    keep();
  }
  return read();
}

/** Predict locally at the original 30 Hz. Record the controls at the
 * exact frames they affected. Only the local server can record a payment.
 * A stale tab stops rather than writing over the game in another window. */
export class SaveQueue {
  private pending: WillowBatch['actions'] = [];
  private readonly writer = crypto.randomUUID();
  private readonly run: string;
  private current?: WillowBatch;
  private saved: number;
  private busy?: Promise<void>;
  private pause: boolean;
  private speed: number;
  private revision: number;
  private halted = false;
  private travelling = false;
  constructor(
    private sim: Village,
    private hud: Hud,
    start: Opening
  ) {
    this.run = start.run;
    this.saved = sim.frames;
    this.revision = start.revision;
    this.speed = start.speed;
    this.pause = start.paused;
    sim.onInput = (input) => {
      if (!this.halted) this.pending.push({ at: sim.frames, input });
    };
    // Also save clicks while the game is paused.
    const after = () => queueMicrotask(() => this.update(true));
    document.addEventListener('click', after);
    document.addEventListener('keydown', after);
    document.addEventListener('visibilitychange', after);
    window.addEventListener('pagehide', () => this.leaving());
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) location.reload();
    });
    this.acknowledged();
  }
  get stopped() {
    return this.halted || this.travelling || this.sim.frames - this.saved >= MAX_FRAMES * 3;
  }
  private changed() {
    return this.pending.length > 0 || this.pause !== this.hud.paused || this.speed !== this.hud.speed;
  }
  private acknowledged() {
    const body = document.body.dataset;
    body.saved = String(this.saved);
    body.revision = String(this.revision);
  }
  private error(e: unknown) {
    this.halted = true;
    this.hud.paused = true;
    const dialog = document.createElement('dialog');
    dialog.className = 'paper';
    const heading = document.createElement('h2');
    heading.textContent = 'Village paused';
    const note = document.createElement('p');
    note.textContent =
      (e instanceof Error ? e.message : 'Lost contact with the game.') + ' Reopen the last saved moment to continue.';
    const b = document.createElement('button');
    b.className = 'primary';
    b.textContent = 'Reopen village';
    b.onclick = () => location.replace('/');
    dialog.append(heading, note, b);
    dialog.addEventListener('cancel', (e) => e.preventDefault());
    document.body.append(dialog);
    dialog.showModal();
  }
  update(force = false) {
    if (this.halted || this.busy || this.travelling) return;
    if (!this.changed() && this.sim.frames - this.saved < (force ? 1 : 6)) return;
    this.busy = this.save()
      .catch((e) => this.error(e))
      .finally(() => {
        this.busy = undefined;
        this.update();
      });
  }
  private packet(start: number, offset: number, revision: number): WillowBatch {
    const actions: WillowBatch['actions'] = [];
    let end = Math.min(this.sim.frames, start + MAX_FRAMES);
    let skipped = false;
    for (const entry of this.pending.slice(offset)) {
      if (entry.at > end) break;
      if (actions.length === MAX_INPUTS || (skipped && entry.input.op === 'skip')) {
        end = entry.at;
        break;
      }
      if (entry.input.op === 'skip') skipped = true;
      actions.push({ input: entry.input, at: entry.at - start });
    }
    return {
      revision,
      frames: end - start,
      actions,
      speed: this.hud.speed,
      paused: this.hud.paused,
    };
  }
  private leaving() {
    if (this.halted || this.travelling) return;
    this.update(true);
    if (!this.current) return;
    // Only the first request survives navigation. Store the inputs behind
    // it in this tab so a quick reload during a slow save can finish them.
    this.halted = true;
    let batch = this.current,
      end = this.saved,
      offset = 0;
    const batches: WillowBatch[] = [];
    for (;;) {
      batches.push(batch);
      end += batch.frames;
      offset += batch.actions.length;
      if (
        offset === this.pending.length &&
        end === this.sim.frames &&
        batch.paused === this.hud.paused &&
        batch.speed === this.hud.speed
      )
        break;
      batch = this.packet(end, offset, batch.revision + 1);
    }
    keep({ run: this.run, writer: this.writer, batches });
  }
  private async save() {
    const batch = (this.current = this.packet(this.saved, 0, this.revision));
    const end = this.saved + batch.frames;
    const result = await send(endpoint, batch, this.writer);
    if (result.frames !== end || result.revision !== this.revision + 1 || result.visitor !== null)
      throw new Error('The village has changed.');
    this.saved = end;
    this.current = undefined;
    this.pending.splice(0, batch.actions.length);
    this.pause = batch.paused;
    this.speed = batch.speed;
    this.revision = result.revision;
    this.acknowledged();
  }
  async travel(person: number) {
    if (this.halted || this.travelling) return;
    this.travelling = true;
    try {
      await this.busy;
      if (this.halted) return;
      while (this.changed() || this.saved !== this.sim.frames) await this.save();
      const receipt = await send(endpoint + '/road', { person, revision: this.revision });
      if (receipt.visitor !== person) throw new Error('The road is closed.');
      location.replace('/?play=1');
    } catch (e) {
      this.error(e);
    }
  }
}
