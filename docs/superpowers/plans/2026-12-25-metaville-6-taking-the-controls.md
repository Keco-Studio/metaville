# Metaville Part 6: Taking the Controls Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner of a character takes over at any moment, walks and acts by hand under exactly the rules the AI plays by, and hands back without losing an item, an action or a memory.

**Architecture:** A person's key presses become the same `plan` inputs the AI sends, so the world cannot tell the difference. The server holds the one session in control and decides when it ends. The menu of possible actions is worked out by `sim` with the real checks.

**Tech Stack:** As before. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-25-metaville-design.md` ("Joining: taking the controls", "Actions and drivers")

**Needs:** Part 5 finished. Written before it was built: before Task 1, compare every "Consumes" line with the code and correct the plan where they differ.

## Global Constraints

- Everything in the Global Constraints of parts 1 to 5 still holds.
- Speed, costs and reach are the same as for the AI. No action exists for people that the AI lacks.
- Control returns to the AI when released, after 5 minutes without input, or when the connection drops. A dropped connection has 15 seconds to come back first, so a tunnel or a page reload does not end it.
- One authenticated session and one live socket at a time control a character. Revocation ends control immediately, without a reconnect grace period.
- No AI call is made for a character while a person drives it, including its evening summary.
- Works with a keyboard, with a mouse, and with touch at 390 x 844.

**How it is today:** on a new plan, a walk, a wait or sleep is dropped at once, and anything already being done runs to its end first. `set_driver` clears the plan and lets the current step finish. Default walking takes 2 ticks a tile, which is 0.4 seconds. Part 3 weather and rules can change it.

## Review Focus

1. Taking over in the middle of a trade or a job: that step finishes and pays exactly once. (Task 1)
2. The server restarts while a person is driving: the character does not stand still forever; the AI has it back. (Task 1)
3. Holding a key on a slow connection: the character stops within 3 tiles of letting go, and never runs on by itself. (Task 2)
4. An action in the menu stops being possible before it is chosen, for example because someone else bought the last bread: the person is told why in plain words. (Task 3)
5. The person made promises to others while driving: the AI knows of them after the handover. (Task 4)

## File Structure

```
packages/sim/src/options.ts        everything a character could do here and now
packages/server/src/controls.ts    who is driving, and until when
packages/web/src/drive.ts          keys, touch pad, tap to walk
packages/web/src/menu.ts           the action menu
packages/web/src/hud.ts            needs, coins, belongings, time left
```

---

### Task 1: Handing over and back

**Files:**
- Create: `packages/server/src/controls.ts`
- Modify: `packages/shared/src/protocol.ts`, `packages/server/src/{sockets,main,loop,store,accounts/sessions,accounts/players,moderation}.ts`, `packages/minds/src/minds.ts`
- Test: `packages/server/test/controls.test.ts`

**Interfaces:**
- Consumes: `Sessions.sessionFor`, `Sessions.activeAccount`, `Sessions.onRevoked`, `Players.forAccount`, part 2 generation checks and part 5 admission bindings, `set_driver` and `plan` inputs, `clean`.
- Produces:

```ts
// ClientMessageSchema gains
{ t: 'take' } | { t: 'release' } | { t: 'walk'; dir: 'up' | 'down' | 'left' | 'right' | null } | { t: 'act'; action: Action }
// ServerMessage gains
{ t: 'control'; state: 'yours' | 'free' | 'elsewhere' | 'ended'; reason?: 'released' | 'idle' | 'lost' | 'suspended' | 'revoked' | 'unavailable'; idleAt?: number }
export class Controls {
  take(connectionId: string): 'yours' | 'elsewhere' | 'refused';
  act(connectionId: string, action: Action): void; walk(connectionId: string, dir: Dir | null): void;
  release(connectionId: string, reason: Reason): void; dropped(connectionId: string): void;
  onTick(s: WorldState, events: WorldEvent[]): void;
}
```

**Control lifecycle**
- Check the socket's Origin against the configured site and resolve its cookie to a live server-side session. Bind a unique connection ID to that session. Resolve the character only through the current admission binding. The server derives the acting character and driver. Target IDs in actions never confer authority. Check session validity, expiry, suspension, binding, current socket and eligibility on take, on every command and just before logging queued input. Limit input to 20 messages a second without dropping stop or release.
- On take, immediately claim the connection and advance the part 2 generation before sending acknowledgement. Block dispatch, retries, private selection and summaries while held. Drop stale batches and settle outstanding charges. Apply the logged driver switch before that owner's actions. Let work already being performed finish once. On return invalidate the generation again, discard pending manual commands, stop held motion, write the handover memory then allow a fresh thought. AI → human → AI in a single tick still invalidates the first AI's work.
- Use an injected real-time clock for expiry, idle and disconnect deadlines, including while paused. A disconnect immediately clears motion and queued commands. Only the same valid session may reclaim the dropped connection's lease within 15 seconds. A second live window cannot inherit it. Ignore delayed close events from a replaced socket.
- Logout, expiry, suspension, account deletion, character departure, collapse, pause by the character owner, lodging or a changed binding revokes the lease and reconnect rights immediately. Subscribe to part 5 revocations. Clear pending commands and invalidate the generation before acknowledging revocation. Rewind and restart drop all leases. Reconcile any saved human drivers with logged driver changes before new plans. Never dispatch while paused or for an unbound, deleted or suspended account.

- [ ] **Step 1: Write the failing tests**

```ts
test('taking over in the middle of a trade completes it once', …);
test('taking over in the middle of a job finishes the job and its pay', …);
test('an AI answer that arrives after taking over is thrown away', …);
test("nobody can drive a resident or someone else's character", …);
test('a socket opened from another website has no account', …);
test('take then release discards a delayed AI reply, a queued batch and its retry but settles the charge', …);
test.each(['logout', 'expiry', 'suspension', 'deletion', 'leave', 'rewind'])('revoke during %s', …);
  // Check active and disconnected sockets, an action already queued and a paused world.
  // A revoked connection cannot resume or command the next holder.
test('a delayed close on the old connection leaves the replacement in control', …);
test('a second window is told it is being driven elsewhere', …);
test('five minutes without input gives it back, and one key press starts the five minutes again', …);
test('a page reload within 15 seconds keeps control, a longer absence does not', …);
test('after a server restart nobody is left driven by a person', …);
test('a collapsed or lodged character says why it cannot be driven yet', …);
test('100 handovers at random moments lose nothing', …);   // audit clean, one driver at every tick
```

- [ ] **Step 2: Run them and see them fail.** Run: `npx vitest run packages/server/test/controls.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Handing back an eligible character sets the driver to `ai` if it has a working mind, otherwise `routine`. An ineligible character stays under the applicable lodging or departure policy.
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: owners can take over and hand back`

---

### Task 2: Walking

**Files:**
- Create: `packages/web/src/drive.ts`
- Modify: `packages/sim/src/{actions,step,path,snapshot}.ts`, `packages/server/src/controls.ts`, `packages/web/src/{TownScene,index}.ts`, `packages/web/index.html`
- Test: `packages/sim/test/actions.test.ts`, `packages/server/test/controls.test.ts`, `packages/web/test/drive.test.ts`, `packages/web/e2e/drive.spec.ts`

**Interfaces:**
- Produces: `class Drive { constructor(send: (m: ClientMessage) => void); key(code: string, down: boolean): void; pad(dir: Dir | null): void; tap(tile: Pos): void }`.

**Movement**
- Part 3 Task 2 already charges every entered tile the same for every driver. Holding a direction must keep to that.
- A held direction requests a straight walk at most three free tiles ahead. Extend only at a tile boundary without resetting elapsed travel time or adding a tick between tiles. In `advance`, a straight continuation preserves the current step countdown and extends the remaining path. Never replace a walk with a fresh interrupt on each tick. Use logged ordinary move plans and the same simulation timing for AI, manual and routine travel. No server-side position edits. Release or timeout cancels the remaining path. The page refreshes held directions every second. The server expires them after two seconds. Arrow keys and WASD work. Taps use ordinary pathfinding. Walking into a wall faces it without repeated errors.

- [ ] **Step 1: Write the failing tests:** holding right moves at exactly the AI's pace; letting go stops within 3 tiles; a lost connection while holding stops within 2 seconds plus 3 tiles; two keys held means the last one pressed; keys typed in a text box do not walk; leaving the window lets go; walking into a wall reports no failure; the character is drawn moving smoothly with 150 ms of delay added.
  - With `move.coins = 5`, compare four tiles via one plan, renewed three-tile destinations, one-tile steps and approach paths under each driver. Expect 20 coins transferred, four movement effects and a clean audit every time. In a second run, start with 15 coins and stop before the fourth tile. Include stops, turns, blocked tiles, handovers, mid-walk rule changes, weather, save and replay.
- [ ] **Step 2: Run them and see them fail.** Run: `npx vitest run packages/sim/test/actions.test.ts packages/web/test/drive.test.ts packages/server/test/controls.test.ts` and `npm run e2e -- drive`. Expected: FAIL.
- [ ] **Step 3: Implement.** The camera is fixed on the driven character, and the director is off for this viewer.
- [ ] **Step 4: Run** the same commands. Walk around the whole town by hand on both sizes. Expected: PASS.
- [ ] **Step 5: Commit** `feat: walk with keys, touch or a tap`

---

### Task 3: Doing things

**Files:**
- Create: `packages/sim/src/options.ts`, `packages/web/src/{menu,hud}.ts`
- Modify: `packages/sim/src/{actions,index}.ts`, `packages/minds/src/observe.ts` (uses the same options), `packages/shared/src/protocol.ts`, `packages/server/src/controls.ts`, `packages/web/index.html`
- Test: `packages/sim/test/options.test.ts`, `packages/web/e2e/menu.spec.ts`

**Interfaces:**
- Consumes: the internal `refusal` check in `actions.ts`. Expose a pure wrapper accepting state, character and action for `optionsFor` and export it via the simulation package.
- Produces:

```ts
export type Option = { group: 'here' | 'people' | 'market' | 'bag' | 'town'; label: string; action: Action | null; needs?: 'text' | 'qty' | 'price' | 'trade'; why?: string };
/** Things within 6 tiles, plus the market when beside it. `why` is set when it cannot be done now. */
export function optionsFor(s: WorldState, id: Id): Option[];
export function explain(s: WorldState, e: ActionError, a: Action): string;
// ServerMessage gains { t: 'options'; options: Option[] }, sent to the driver when it changes, at most once a second
```

The menu opens with Space, Enter or a large button, lists what is close first, and works with arrows, touch and a screen reader. Trades have a small form: what I give, what I want. Talk is a text box of 200 letters that passes the same filter as everything else. The bar above the picture shows needs, coins, belongings, the step under way with its progress, and the time until control goes back once under a minute.

- [ ] **Step 1: Write the failing tests**

```ts
test('every option offered passes the real check', …);              // 200 moments of a running town
test('every action an AI can take is somewhere in the menu', …);    // all of ACTION_NAMES that are enabled
test('a law that forbids something shows it with the reason, not hidden', …);
test('something new invented by the world mind appears by itself', …);
test('every failure has a sentence', …);                            // all of ActionError
test('someone who buys the last bread first leaves a plain explanation', …);
// e2e: eat, gather, sell, buy, talk and accept a trade on a phone, by touch alone; and the same by keyboard alone
```

- [ ] **Step 2: Run them and see them fail.** Run: `npx vitest run packages/sim/test/options.test.ts` and `npm run e2e -- menu`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run e2e`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: everything a character can do, by hand`

---

### Task 4: Remembering what you did

**Files:**
- Modify: `packages/minds/src/{memory,minds,prompt}.ts`, `packages/server/src/{controls,mindStore}.ts`
- Test: `packages/minds/test/memory.test.ts`, `packages/server/test/controls.test.ts`

**Interfaces:**
- Consumes: `retell`, `plainSummary`, `MindStore.remember`, `eventsAbout`.
- Produces: `Memory.kind` gains `'own'`. `export function actedMyself(s: WorldState, id: Id, from: number, to: number, events: WorldEvent[]): string;`, at most 600 characters and made without an AI.

**Rules:** persist the starting tick and event cursor of each accepted interval alongside the driver switch. Close and summarize it idempotently on release, revocation or restart. Trim discarded intervals on rewind and never recreate deleted account data. When control returns, one memory is stored: "This afternoon you decided for yourself: ...", with promises, deals, gifts and things said first, and repeated work counted together. The next thought is told that this has just happened, and that they may remark on it. Private instructions remain confined to part 5 selection. Never include them in the handover memory. An evening passed under a person's control is remembered with `plainSummary`.

- [ ] **Step 1: Write the failing tests**

```ts
test('what the person said and promised is in the next prompt', …);
test('an hour of gathering is one line, and a gift is not lost among it', …);
test('no AI call is made for them while a person drives, even at 22:00', …);
test('it reads as their own acts and never mentions a player, an owner or an AI', …);
test('taking over for a moment and doing nothing leaves no memory', …);
test('a restart closes a persisted control interval and writes the memory exactly once', …);
```

- [ ] **Step 2: Run them and see them fail.** Run: `npx vitest run packages/minds/test/memory.test.ts packages/server/test/controls.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: characters remember what you did as them`

---

### Task 5: What everyone sees, and the final check

**Files:**
- Modify: `packages/web/src/{TownScene,panel}.ts`, `packages/web/src/art/people.ts`, `packages/web/{me.html,src/me.ts,index.html}`, `README.md`
- Test: `packages/web/e2e/control.spec.ts`

- [ ] **Step 1: Write the failing tests**, in a browser with two windows: the owner presses "Take control" on their page or on the town; the watching window shows a small marker over the character and "played by a person" on its card; on release the marker goes; what was carried before is still carried after.
- [ ] **Step 2: Run them and see them fail.** Run: `npm run e2e -- control`. Expected: FAIL.
- [ ] **Step 3: Implement.** The marker is a small painted feather above the head, in the town's own palette.
- [ ] **Step 4: Run every test, on both sizes.** Expected: PASS.
- [ ] **Step 5: Play for real. Needs the owner.** Send in a character, let the AI make a trade, take over, sell something, promise someone something, hand back, and see whether the AI keeps the promise or at least remembers it.
- [ ] **Step 6: Update the README and commit** `feat: people and AIs share one body`

## Part 6 is finished when

- Control passes both ways without losing items, actions or memory. That also finishes **stage 3** of the spec, and with it the whole design.
- Replaying the same legal actions from the same seed under AI and manual control gives identical positions, timing, costs, effects and earnings. Compare an hour of real play as a separate balance observation.
