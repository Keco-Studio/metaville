# Metaville Part 4: Watching Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Someone who has never heard of Metaville opens the page and within 30 seconds understands something that is happening; someone who comes back learns what they missed; and the town runs for 7 real days by itself.

**Architecture:** The server picks one scene for everybody, so directing costs the same for one viewer or two hundred. Speech and thoughts appear in a dialogue box. The slower facts (prices, laws, history) are fetched over HTTP when a tab is opened and shared between viewers from a short cache.

**Tech Stack:** As before. Charts are drawn with plain SVG. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-25-metaville-design.md` ("Watching", "Art", "How we know it works")

**Needs:** Parts 2 and 3 finished. Written before they were built: before Task 1, compare every "Consumes" line with the code and correct the plan where they differ. The town's main art is already done and approved, so only weather, seasons and speech are drawn here.

## Global Constraints

- Everything in the Global Constraints of parts 1 to 3 still holds.
- Viewers never trigger AI calls.
- 200 viewers at once on one small server.
- The director stays with someone at least 20 seconds except for a collapse after 5 seconds, and avoids repeating one person.
- Phones and desktops: everything works at 390 x 844 and 1280 x 800, with touch, with a keyboard, and with reduced motion.
- All text from the server is set as text, never as HTML.
- Characters are "they" in every sentence the code writes.

**Measured 2026-12-25 with 10 residents:** a viewer gets 102 KB on arrival, then about 2.4 KB and 5 messages a second. For 200 viewers that is about 0.5 MB a second.

## Review Focus

1. Nothing is happening because it is night and everyone is asleep: the page still says something true and interesting. (Task 1)
2. Three people talk at once near the followed character: each line can be read before the next replaces it. (Task 2)
3. The last visit was before a rewind, or in a world since started again: "While you were away" does not show nonsense. (Task 5)
4. A phone is locked for an hour and opened again: the page catches up without playing an hour of old speech. (Task 2)
5. The computer sleeps or restarts during the 7-day run: the town carries on where it was, and the report shows the gap. (Task 8)

## File Structure

```
packages/server/src/director.ts    who is worth watching now, and one line on why
packages/server/src/facts.ts       prices, laws, history, "since" over HTTP
packages/web/src/
  dialogue.ts   the box: queue, typing, names
  tabs.ts       World, Prices, Laws, History
  chart.ts      one small line chart
  away.ts       "While you were away"
  weather.ts    rain, snow, seasons
packages/server/scripts/viewers.ts, week.ts
```

---

### Task 1: The director

**Files:**
- Create: `packages/server/src/director.ts`
- Modify: `packages/shared/src/protocol.ts`, `packages/server/src/sockets.ts`, `packages/web/src/index.ts` (drops its own choice of whom to follow)
- Test: `packages/server/test/director.test.ts`

**Interfaces:**
- Consumes: `WorldState.laws`, `WorldEvent`, `Character.thought`.
- Produces:

```ts
export type Scene = { id: Id; caption: string };
export class Director { constructor(); onTick(s: WorldState, events: WorldEvent[]): Scene | null } // non-null when it changes
// ServerMessage gains { t: 'scene'; scene: Scene }, also sent on arrival
```

**Scoring.** Each event adds points to the people in it, and points halve every 30 seconds:

| Event | Points |
|---|---|
| collapsed, or health under 25 | 50 |
| a petition, or a law just announced touches what they own or make | 40 |
| spoke or was spoken to | 30 |
| a trade refused, or a hire | 25 |
| sale | 15, plus 1 for every 5 coins, at most 20 more |
| built, repaired, befriended | 15 |
| asleep, or nothing under way | minus 40 |

Someone shown in the last 3 minutes has their score halved. A switch needs 20 seconds with the present person and a score 1.3 times theirs, or 90 seconds and any better score. Someone who has collapsed may cut in after 5 seconds.

**Captions**, the first that fits: about a pending law ("Mira is selling grain before the rot law"), a pressing need ("Oren is hungry and has 2 coins"), a deal, a goal ("Isolde wants to own the workshop one day"), what they are doing. At night with everyone asleep: "The town is asleep. Day 5 begins in 2 hours." At most 90 characters.

- [ ] **Step 1: Write the failing tests**

```ts
test('stays at least 20 seconds, except for a collapse', …);
test('does not show the same person again within 3 minutes when others are nearly as interesting', …);
test('a conversation beats a walk, and a collapse beats a conversation', …);
test('a law about grain sends the camera to someone who grows it', …);
test('at night the caption says so', …);
test('every caption is short, has no gaps and no "undefined"', …);   // 2 in-game days of a routine town
test('in a normal hour at least 5 different people are shown', …);
```

- [ ] **Step 2: Run them and see them fail.** Run: `npx vitest run packages/server/test/director.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** The page follows the scene unless a person is pinned.
- [ ] **Step 4: Run** `npm test && npm run e2e`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: a director picks who to watch`

---

### Task 2: The dialogue box

**Files:**
- Create: `packages/web/src/dialogue.ts`
- Modify: `packages/web/{index.html,src/index.ts,src/panel.ts}` (replaces part 2's simple lines)
- Test: `packages/web/test/dialogue.test.ts`, `packages/web/e2e/dialogue.spec.ts`

**Interfaces:**
- Produces:

```ts
export type Line = { who: string; text: string; kind: 'speech' | 'thought'; tick: number };
/** Pure, with time passed in, so it can be tested without a page. */
export class Dialogue { say(l: Line): void; follow(id: Id): void; now(ms: number, tick: number): { line: Line; shown: number } | null }
```

Text types at 40 characters a second. A line stays 2 seconds plus 50 ms a character, at most 9 seconds. At most 3 lines wait; the oldest is dropped first. Lines older than 100 ticks are never shown. A tap or Space finishes the line, then moves on. Reduced motion shows whole lines at once. A screen reader hears each line once, whole.

- [ ] **Step 1: Write the failing tests** for each rule above, by name: typing speed, stay, queue of 3, stale lines dropped after an hour's sleep, `follow` clears lines of others, and in e2e: fits on the phone with 200 characters, does not cover the followed person, tap finishes the line, markup shows as text.
- [ ] **Step 2: Run them and see them fail.** Run: `npx vitest run packages/web/test/dialogue.test.ts` and `npm run e2e -- dialogue`. Expected: FAIL.
- [ ] **Step 3: Implement.** Style of the box as in the approved close-up mockup (`.superpowers/brainstorm`): name plate, frame in the page's own colours; thoughts in italics without quotation marks.
- [ ] **Step 4: Run** the same commands. Look at both sizes. Expected: PASS.
- [ ] **Step 5: Commit** `feat: speech and thoughts in a dialogue box`

---

### Task 3: Prices, laws and history

**Files:**
- Create: `packages/server/src/facts.ts`, `packages/web/src/{tabs,chart}.ts`
- Modify: `packages/server/src/{http,store}.ts`, `packages/web/{index.html,src/panel.ts,src/index.ts}`
- Test: `packages/server/test/facts.test.ts`, `packages/web/test/chart.test.ts`, `packages/web/e2e/tabs.spec.ts`

**Interfaces:**
- Consumes: `History.stats`, `History.laws`.
- Produces: `GET /api/prices?days=1|7|30` (at most 200 points per item), `GET /api/laws`, `GET /api/history?before=<event id>` (50 at a time). Each answer is cached for 10 seconds and compressed. `line(points: { x: number; y: number | null }[], o: { w: number; h: number; label: string }): SVGElement`.

- [ ] **Step 1: Write the failing tests**

```ts
test('200 requests at once read the database once', …);
test('bad and huge parameters get a plain 400', …);
test('prices with no sales leave a gap, not a zero', …);
test('a past law shows its reason, prediction and what really happened', …);
test('history leaves out the routine and keeps what matters', …);   // laws, collapses, buildings, first of a kind, disasters
// e2e: tabs work by touch and by arrow keys; each tab fits at 390 wide; an empty town shows a sentence, not a blank
```

- [ ] **Step 2: Run them and see them fail.** Run: `npx vitest run packages/server/test/facts.test.ts packages/web/test/chart.test.ts` and `npm run e2e -- tabs`. Expected: FAIL.
- [ ] **Step 3: Implement.** Label axes and units, show gaps explicitly, use the existing high-contrast palette and provide an accessible text equivalent.
- [ ] **Step 4: Run** the same commands. Expected: PASS.
- [ ] **Step 5: Commit** `feat: prices, laws and history to look through`

---

### Task 4: Following someone properly

**Files:**
- Modify: `packages/shared/src/protocol.ts`, `packages/server/src/{sockets,view}.ts`, `packages/web/src/panel.ts`
- Test: `packages/server/test/sockets.test.ts`, `packages/web/e2e/watch.spec.ts`

**Interfaces:**
- Produces: `{ t: 'detail'; character: PublicCharacter; plan: string[]; past: string[]; feelings: { name: string; how: string }[] }`. `PublicCharacter` picks its fields by name, so a field added to `Character` later is private until someone decides otherwise. `plan` is in words ("buy bread", "go home"). `past` is the last 3 day summaries and up to 10 events.

- [ ] **Step 1: Write the failing tests:** a new unknown field on `Character` does not reach the browser; the plan reads as words; the past is there after a restart; the card shows needs, belongings, plan, thought and past on a phone without hiding the picture; 200 followers of one person cost one build of the message a second.
- [ ] **Step 2: Run them and see them fail.** Run: `npx vitest run packages/server/test/sockets.test.ts` and `npm run e2e -- watch`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same commands. Expected: PASS.
- [ ] **Step 5: Commit** `feat: a person's plan, feelings and past`

---

### Task 5: While you were away

**Files:**
- Create: `packages/web/src/away.ts`
- Modify: `packages/server/src/facts.ts`, `packages/web/{index.html,src/index.ts}`
- Test: `packages/server/test/facts.test.ts`, `packages/web/e2e/away.spec.ts`

**Interfaces:**
- Produces: `GET /api/since?world=<id>&tick=<n>` gives `{ world, days, lines: string[] }`, at most 8 lines. The world's id is a random string in `meta`, renewed by a rewind. The browser keeps `{ world, tick }` and updates it every 30 seconds while the page is visible.

Ranking: laws enacted, disasters, collapses, new buildings and creatures, the biggest sale, the biggest rise and fall in price, who gained and lost most. Similar events are counted together ("4 people collapsed").

- [ ] **Step 1: Write the failing tests:** nothing for a first visit or one under 30 minutes ago; at most 8 lines, best first; another world or a future tick gives nothing; blocked browser storage does not break the page; the box can be closed with a tap or Escape and returns focus.
- [ ] **Step 2: Run them and see them fail.** Run: `npx vitest run packages/server/test/facts.test.ts` and `npm run e2e -- away`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same commands. Expected: PASS.
- [ ] **Step 5: Commit** `feat: catch up on what you missed`

---

### Task 6: Weather and seasons you can see

**Files:**
- Create: `packages/web/src/weather.ts`
- Modify: `packages/web/src/{TownScene,light,textures}.ts`, `packages/web/src/art/{ground,nature}.ts`
- Test: `packages/web/test/weather.test.ts`, `packages/web/e2e/watch.spec.ts`

- [ ] **Step 1: Write the failing tests:** each season paints different leaves and grass; winter whitens roofs and ground; a change of season repaints without stopping the picture for more than 100 ms at a time; reduced motion shows weather without falling drops; a struck disaster leaves something to see.
- [ ] **Step 2: Run them and see them fail.** Run: `npx vitest run packages/web/test/weather.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Keep the approved angle, light and palette. Repaint ground pieces a few per frame, the visible ones first.
- [ ] **Step 4: Measure:** at least 30 frames a second in heavy rain with no graphics card, as measured for part 1's art.
- [ ] **Step 5: Show the owner one picture of each season and weather, and wait for their view.**
- [ ] **Step 6: Commit** `feat: rain, snow and four seasons`

---

### Task 7: Two hundred viewers

**Files:**
- Create: `packages/server/scripts/viewers.ts`
- Modify: `packages/server/src/{sockets,http,main}.ts`
- Test: `packages/server/test/load.test.ts`

- [ ] **Step 1: Write the failing test:** 200 sockets connected for 20 seconds from 20 simulated addresses, a quarter of them following someone. The world keeps at least 4.9 ticks a second; 99 of 100 frames arrive within 250 ms of their tick; one that never reads is dropped and the others do not notice; the 201st to 300th still get in; separate boundary cases admit 20 from one address and refuse its 21st, and admit 1,000 across at least 50 addresses and refuse the 1,001st from a fresh address.
  - Inject an address resolver in the test server only. The local benchmark starts its own loopback-only instance on a disposable copy with this resolver, at least 20 distinct simulated clients and fake or disabled minds. Keep the normal limits enabled. No header, query parameter or environment switch may select a simulated address in the public server. Test the real resolver separately.
- [ ] **Step 2: Run it and see it fail.** Run: `npx vitest run packages/server/test/load.test.ts`. Expected: FAIL on the limits.
- [ ] **Step 3: Implement.** Build a shared compressed snapshot at most once a second. Retain ordered frame, event and removal messages since its tick and send them to new viewers before live updates. Discard both caches on reload or moderation changes. Test an arrival just after an entity moves then stands still. Files get cache headers and compression.
- [ ] **Step 4: Run** the test, then `npx tsx packages/server/scripts/viewers.ts --count 200` against that isolated instance, and note memory and processor use in the README.
- [ ] **Step 5: Commit** `feat: room for two hundred viewers`

---

### Task 8: Seven days alone

**Files:**
- Create: `packages/server/scripts/week.ts`
- Modify: `README.md`, root `package.json`, `packages/server/scripts/report.ts`, `packages/server/src/{main,run,mindStore}.ts`
- Test: `packages/server/test/week.test.ts`

**Interfaces:**
- Produces: `npm run week -- --phase rehearsal` and `npm run week -- --phase full` each start one phase. The supervisor restarts the town if it stops (waiting 1, 5, then 30 seconds; giving up after 5 stops in 10 minutes), and appends one line an hour to `data/week/<runId>/week.log`: tick, delay, memory, spending, trades, collapsed, laws, errors. `npm run week:report` turns that and the database into a page of plain text, including any gaps.

**Run isolation.** Each new phase creates a fresh run directory, SQLite world and manifest with run ID, seed, phase, expected population, UTC start, daily cap and cumulative limit. Never reuse the development database or the rehearsal for the full run. Restarts and explicit `--resume <runId>` use that manifest and database only. Before the first tick or paid request on every start, count the actual resident characters in loaded state and fail on a mismatch. The creation setting has no effect on a saved world. Verify matching run ID and phase in the database. Record population in every heartbeat and reject mixed reports.

Use part 2's persistent run limit in addition to the UTC daily limit. A 168-hour run can cross eight UTC dates. Share part 2’s billing database across phases on the same payer, including overlapping UTC dates. Reserve against both limits in that database in one transaction. Report only the selected run. Log and flag outages. Record actual active time using a heartbeat independent of the hourly report. Resume the same run after a restart, excluding downtime. Stop paid dispatch when the phase reaches 24 or 168 active hours or its cumulative cap. Never count missing time toward a pass. A cap can stop calls while the town completes the run on routine.

**How we tell that days differ:** for each day, the share of each kind of action, the prices, who earned most and who spoke with whom. The report shows how much each day differs from the one before, and warns when three in a row are nearly the same.

- [ ] **Step 1: Write the failing tests:** a killed town is started again; it gives up on one that cannot start, and says so; a gap in time is reported as a gap; three equal days give the warning. Refuse a 10-person save in full mode before any call. Cover a restart across midnight, eight UTC dates, shared daily limits, duplicate starts, missing hours and a mixed-run report.
- [ ] **Step 2: Run them and see them fail.** Run: `npx vitest run packages/server/test/week.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Commit** `feat: run for a week and report on it`
- [ ] **Step 5: Rehearsal. Needs the owner's go-ahead.** Use `--phase rehearsal` with 10 residents for 24 real hours, $5 daily and $5 total. Fix what it shows.
- [ ] **Step 6: The run. Needs the owner's go-ahead.** Use `--phase full` with 25 residents for 168 real hours, $10 daily and $70 total, about $55 expected. It needs a computer that stays on. Expected from the report:
  - 25 verified residents throughout, all 168 active hours accounted for and trades in each 24-hour window of active time;
  - at least one law from proposal to effect;
  - never over the cap;
  - goods and coins always adding up;
  - no action by the owner needed;
  - no warning about equal days;
  - talking is under 30% of actions.

## Part 4 is finished when

- Five people who have not seen it each say, after 30 seconds, what is going on.
- The seven-day run meets every line above. That also finishes **stage 1** of the spec.
