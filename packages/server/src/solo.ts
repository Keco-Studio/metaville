import type { IncomingMessage, ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import {
  JobSchema,
  LookSchema,
  NameSchema,
  TICKS_PER_HOUR,
  willowId,
  WillowBatchSchema,
  WillowTripSchema,
  type WorldState,
} from '@metaville/shared';
import { applyTick } from '@metaville/sim';
import { answer, fromHere, fromOurPage, readJson, Refusal } from './http';
import { checkName } from './moderation';
import type { Admissions } from './accounts/admissions';
import type { WorldLoop } from './loop';

const PLAYER = 'solo-player';

/** Let the villagers put their own goods on sale before play starts.
 * The starting snapshot contains all of their actual work and trades. */
export function openMarket(s: WorldState, hour = 9.5) {
  while (s.tick < Math.round(hour * TICKS_PER_HOUR)) applyTick(s, []);
}

/** One player in a separate, loopback-only world. Admission, the starter
 * kit, character ownership, leases and actions use the normal game rules.
 * No sign-in, mail, private prompts or model credentials are involved. */
export class Solo {
  readonly session = randomUUID();
  // Local reloads can resume a pending request. A fresh server has a new
  // run id so a browser can never carry commands into another save.
  private readonly run = randomUUID();
  private receipt?: { writer: string; body: string };
  constructor(
    private door: Admissions,
    private loop: WorldLoop
  ) {}

  character() {
    const w = this.loop.state.willow;
    if (w) return w.visitor === null ? null : willowId(w.visitor);
    return this.door.characterOf(PLAYER);
  }

  handle(req: IncomingMessage, res: ServerResponse): boolean {
    const path = req.url?.split('?')[0];
    const area = this.loop.state.willow;
    const village = area && (path === '/api/willow' || path === '/api/willow/road');
    if (!village && path !== '/api/joining' && path !== '/api/solo/enter' && path !== '/api/solo/time') return false;
    if (!fromHere(req)) {
      answer(res, 403, { error: 'Open this town on the computer running it.' });
    } else if (area && path === '/api/willow' && req.method === 'GET') {
      const { revision, paused, speed, village, visitor } = area;
      answer(res, 200, { revision, paused, speed, village, visitor, run: this.run });
    } else if (path === '/api/joining' && req.method === 'GET') {
      answer(res, 200, this.status());
    } else if (req.method === 'POST' && fromOurPage(req)) {
      void this.change(path, req).then(
        (result) => answer(res, 200, result),
        (e) => {
          if (e instanceof Refusal) answer(res, e.status, { error: e.message });
          else answer(res, 500, { error: 'The town could not make that change.' });
        }
      );
    } else answer(res, 403, { error: 'Please use the local game page.' });
    return true;
  }
  private status() {
    const admission = this.door.status(PLAYER);
    return {
      solo: true,
      open: false,
      signedIn: false,
      paused: this.loop.paused,
      speed: this.loop.speed,
      characterId: this.character(),
      ...(this.loop.state.willow
        ? { square: this.loop.state.willow.revision, returning: this.loop.waitingForTraveller }
        : {}),
      waiting: admission.state === 'waiting' ? admission.reason : null,
    };
  }
  private async change(path: string, req: IncomingMessage) {
    const data = await readJson(req);
    const w = this.loop.state.willow;
    if (w) {
      if (path === '/api/willow' || path === '/api/willow/road') {
        const parsed = path === '/api/willow' ? WillowBatchSchema.safeParse(data) : WillowTripSchema.safeParse(data);
        if (!parsed.success) throw new Refusal(400, 'Unknown village action.');
        const command = parsed.data;
        const result = () => ({ revision: w.revision, frames: w.village.frames, visitor: w.visitor });
        const writer = req.headers['x-willow-writer'];
        const ticket =
          typeof writer === 'string' && writer.length > 0 && writer.length <= 64 && 'frames' in command
            ? { writer, body: JSON.stringify(command) }
            : undefined;
        if (command.revision !== w.revision) {
          // Only the same page retrying the identical last batch can
          // recover its receipt. Never settle its sales a second time.
          if (
            ticket &&
            command.revision + 1 === w.revision &&
            this.receipt?.writer === ticket.writer &&
            this.receipt.body === ticket.body
          )
            return result();
          throw new Refusal(409, 'The village changed in another window.');
        }
        const revision = w.revision;
        if ('person' in command) {
          if ((w.visitor === null) === (command.person === null))
            throw new Refusal(409, 'You have already made this trip.');
          if (this.loop.paused) this.loop.resume();
          this.loop.submit({ kind: 'journey', trip: command });
          this.loop.speed = 1;
        } else {
          if (w.visitor !== null) throw new Refusal(409, 'You are in Riverside.');
          if (this.loop.paused) throw new Refusal(423, 'The owner has paused the world.');
          this.loop.submit({ kind: 'willow', batch: command });
        }
        this.loop.step();
        if (w.revision !== revision + 1) throw new Refusal(409, 'The town could not record that action.');
        this.loop.catchUpSquare();
        this.receipt = ticket;
        return result();
      }
      if (path !== '/api/solo/time' || w.visitor === null)
        throw new Refusal(409, 'Choose one of the five neighbours in Willowbrook.');
    }
    if (path === '/api/solo/time') {
      if (typeof data.speed === 'number' && [1, 3, 10].includes(data.speed)) this.loop.speed = data.speed;
      else if (typeof data.paused === 'boolean') {
        if (data.paused) this.loop.pause();
        else this.loop.resume();
      } else throw new Refusal(400, 'Choose pause, play or a listed speed.');
    } else if (path === '/api/solo/enter') {
      const name = NameSchema.safeParse(data.name),
        job = JobSchema.safeParse(data.job),
        look = LookSchema.safeParse(data.look);
      if (!name.success) throw new Refusal(400, 'Choose a name with 2 to 20 letters.');
      if (!job.success || !look.success) throw new Refusal(400, 'Please choose a trade and colours.');
      const known = Object.values(this.loop.state.characters).map((c) => c.name);
      if (!checkName(name.data, known).ok) throw new Refusal(409, 'Choose a different name for your villager.');
      this.door.ask({
        account: PLAYER,
        email: 'player@localhost.invalid',
        from: '127.0.0.1',
        request: randomUUID(),
        form: {
          name: name.data,
          job: job.data,
          look: look.data,
          personality: 'Curious about the town and its people.',
          goals: ['Make a home in town'],
        },
      });
      if (this.loop.paused) this.loop.resume();
    } else throw new Refusal(405, 'Unknown local action.');
    return this.status();
  }
}
