# Metaville: design

Status: waiting for approval. Items marked **[call]** were decided by the
designer, not the owner, and are open to correction.

## Intent

Metaville is a persistent 2D world, in the style of classic handheld
creature-collecting RPGs, where AI characters live, use finite resources and
trade. A separate AI, the world mind, watches and changes the world, including
its rules. People first come to watch. Later they join and take part in the
same economy.

It has to be worth watching first, then worth joining.

## Decisions made by the owner

| Topic | Decision |
|---|---|
| Models | Characters and the world mind both use DeepSeek API keys |
| Joining | People send in an AI agent and can also take its controls at any time |
| World mind's power | Nature, new content, and the rules themselves |
| Big changes | Announced ahead; people and characters can respond; belongings can still be lost |
| Size | 25 resident characters, starting with 10 while tuning |
| Opening view | Close-up handheld view that follows one story |
| Scope | All three stages are built |

## Goals

- One shared world that keeps running with nobody watching.
- A newcomer to the site sees something understandable happening in the first
  30 seconds, without an account. **[call]**
- Scarcity, prices and wealth come out of actual behaviour, not a script.
- The world is visibly different after a week, and the site can explain why.
- Joining needs only an account, a character and a DeepSeek key.

## Non-goals

- Real money, crypto, or cashing out.
- Creature battles, native mobile apps, several worlds, or voice. **[call]**
- Letting AI write or run server code.
- Nintendo names, sprites, creatures, music or fonts.

## Anti-goals

It has failed, even if it works technically, if:

- characters mostly chat and nothing is at stake;
- the world settles into a loop where each day looks the same;
- people cannot tell why something happened;
- owner or player AI spending can run away;
- joined people have powers or shortcuts that residents lack.

## Constraints

- AI calls are slow, can fail and cost money. The world never waits for one.
- AI cost, measured on 2026-12-26: 10 residents cost $0.055 in one real hour of
  the town's day, at the lower price, for 292 thoughts with 62% of the input
  cached. For 25 residents that makes at most $3.30 a day at the lower price and
  $4.30 on weekdays, when seven hours cost double: about $120 a month. The nights
  they sleep through make it less. The world mind's hourly review is not
  measured yet. At about 20,000 tokens in and 3,000 out it adds about $18.
- Hosting, a domain and an email provider need accounts the owner supplies.
  The build must run fully on one local machine without them.

## Approaches

1. **One TypeScript codebase (chosen).** Node server, Phaser browser client,
   shared definitions. We write the simulation, but rules, actions and items
   are described once for both sides.
2. **Python server with a Phaser client.** Convenient for AI experiments, but
   every rule and action must be described in two languages.
3. **Extend AI Town.** Fastest to something moving, but it is built around
   conversation. The economy, changeable rules, trials and rollback would be
   added to someone else's design.

The owner answered "build all" when shown these with 1 recommended. That was
read as approach 1 and all three stages.

## System shape

```
 browser (Phaser) <--WebSocket--> server process
                                    |- world loop (only writer of world state)
                                    |- character minds --> DeepSeek flash
                                    |- world mind -------> DeepSeek pro
                                    |- rule trials (worker thread)
                                    |- accounts, keys, admin
                                    '- SQLite
```

One process and SQLite are enough at this size. **[call]** Packages:

- `shared`: types, action and rule schemas, message formats.
- `sim`: the world as a deterministic function of state, inputs and a random
  seed. No network, clock or database access.
- `minds`: prompts, DeepSeek client, validation, budgets, memory.
- `server`: loop, storage, WebSocket, accounts, admin.
- `web`: Phaser scenes plus ordinary HTML panels.

AI results enter `sim` as queued inputs. Each is checked again when applied,
because the world may have moved on since the AI was asked.

## The world

**Time.** One in-game day is 4 real hours. **[call]** The loop runs 5 ticks a
second. The world mind reviews once per real hour, so four times a day.

**Map.** 96 x 96 tiles at the start: a town, farms, forest, hills with a mine,
lake and tall grass. The world mind can open regions at the edges, up to
192 x 192. Open passages through the former boundary wall while preserving
all other existing terrain and positions. **[call]** Winding roads lead from a
green in the middle, a stream runs through the village, and people live near
their work: farmers by the fields, fishers by the lake, woodcutters by the
forest, miners below the hills.

**Characters.** Each has a position, hunger, energy, health, inventory, coins,
skills, home, job, relationships, personality, goals and memory. Skills improve
with use.

**No permanent death. [call]** At zero health a character collapses, drops what
they carry, and wakes at the healer the next morning. Losses are real, but
someone's character is never deleted by the game.

**Starting economy. [call]**

- Raw: grain, berries, fish, wood, stone, ore, herbs.
- Made: flour, bread, meals, planks, tools, medicine.
- Raw resources are finite and regrow at rates set by the rules.
- Food feeds, tools wear out, and buildings need upkeep, so goods leave the
  economy as well as entering it.
- A fixed supply of coins exists at the start. Taxes go to a town treasury,
  which pays for public work. Only an explicit rule can create or destroy coins,
  and the news reports it.

**Trade.** Characters trade face to face or post buy and sell offers on the
market board. Offered goods are set aside until the offer ends. The displayed
price is that of recent completed trades; nothing sets it centrally.

**Creatures. [call]** Original species live in the wild areas, eat resources
and drop materials. Characters can befriend one, and it helps with a kind of
work.

**Beasts and hunters. [owner]** Some creatures are fierce. They keep to the woods
and hills, never come near houses, and wound whoever lingers beside them. A wound
slows work for two days and is healed at once by medicine; a beast alone never lays
anyone low. Hunters go after them with a tool, for meat, and risk being wounded.
Those hunted come back one a day. This is why people buy medicine: the town pays for
it only for the ill and wounded who cannot.

## Actions and drivers

Every character has one body and one current driver: `ai`, `human` or
`routine`. All three submit the same actions:

`move, gather, craft, build, eat, sleep, give, trade, post_offer, take_offer,
talk, work_for, befriend, hunt, petition, wait`

The simulation does not know who submitted an action and applies the same
checks, durations and costs. `routine` is simple code that eats, sleeps and
does the character's job. It covers failed calls and exhausted budgets.

Each entered tile carries the same movement cost and effects for every driver,
including walking to an action. Changing destination preserves charges for tiles
already entered. **[call]** A hired worker earns the agreed wage only after
completing the full job at the workplace under that funded agreement.

## Character minds

Each selected plan contains 1 to 5 actions and a one-line public thought
as JSON. Speech uses the `talk` action. Game code carries out the plan, including
pathfinding.

- **When it thinks:** when a plan ends or fails, or something important
  happens nearby. Average spacing is 2 minutes, with a floor of 20 seconds.
- **What it sees:** a fixed section (world basics, action format, personality)
  placed first so it is cached, then current laws, memories, needs, nearby
  people and things, offers and options that are valid now.
- **Memory:** recent events verbatim, a summary written at the end of each
  day, and a short note per known character.
- **Bad output:** one retry with the error, then `routine` until the next
  thinking moment.

Residents have written personalities with goals that conflict, so there are
stories from day one.

## World mind

At each review it receives a digest: population needs, stocks, prices, wealth
spread, notable events, petitions, current rules, its past changes and their
measured effects, and how long ago it last changed something. It aims for
about one change per in-game day. It may do nothing, or propose one of:

1. **Nature:** weather, season, growth, migration, disaster.
2. **Content:** a creature, item, recipe, crop, building or region, from
   templates with numeric limits.
3. **Law:** a change to the rules.

It gives its reason in plain words, and the reason is published.

### Rules are data

Actions, needs, crafting, ownership, taxes, trade, growth and movement are
defined as a versioned JSON rule set:

- **values**, such as `food.spoil_days`;
- **action definitions**: requirements, duration, costs and effects;
- **triggers**: when an event or time occurs, if a condition holds, do effects.

Conditions and effects use a fixed list of safe building blocks (for example
transfer item, change need, change owner, set terrain, start tax). There are no
loops and each trigger has a work limit.

**The honest limit:** the world mind can recombine these blocks freely,
including abolishing property, but it cannot invent a new kind of block. When it
asks for something the blocks cannot express, the request is logged for the
owner as an idea for a future block.

### From proposal to law

1. Check format and limits.
2. **Trial:** copy the world and run 6 in-game days at full speed, with and
   without the change, using `routine` drivers so it costs no AI calls.
3. Reject errors, broken bookkeeping or timeout. Measure collapses throughout
   each day, including before dawn recovery. Reject a peak over half the
   population that exceeds the baseline peak. At an equal majority peak,
   reject increased time collapsed or repeated collapses. Also reject a day on
   which people have empty stomachs for more than half of the time, if that is
   worse than the baseline. **[call]** Return
   the evidence to the world mind for up to two revisions. Trials measure
   routine behaviour and cannot predict every AI response.
4. **Announce.** Small changes: 1 in-game day (4 real hours). Major changes: 6
   in-game days (24 real hours), so owners in every time zone get a chance.
   **[call]** A change is major if it touches ownership, coins, tax, trade or
   what actions are allowed. Code decides this, not the world mind.
5. **Respond.** Anyone can prepare or `petition` for or against with a reason.
6. **Decide.** Shortly before it takes effect the world mind reads the
   petitions and proceeds, softens or withdraws. A softened version must stay
   within what was announced. If no answer arrives, use the announced version
   for the final trial. If the rules change after that trial, run it again.
   If the exact final version lacks a current passing trial at the deadline,
   wait one minute, once, then withdraw.
7. Apply the law before ordinary actions on its effective tick. Commit the
   law, its history and the tick together. Recover an interrupted attempt
   from the preceding snapshot with a logged withdrawal. Compare results
   with the prediction after one and three in-game days.

At most one major change is pending at a time. Weather can be immediate;
disasters get at least 1 in-game day of warning signs.

### Out of its reach

Accounts, API keys, spending limits, moderation, the pause and undo controls,
the notice periods, its own checks, and deleting characters.

### Undo

- **Repeal:** restore the earlier rules from now on. Past effects remain.
- **Rewind:** restore a saved world from a chosen time. Later world events
  are lost for everyone, so it requires confirmation and a backup. Preserve
  spending, grant records, permanent character IDs, account changes and
  revocations. Clear queued work and controllers, reconcile ownership before
  resuming, and keep the restored world paused for inspection.

Snapshots are taken every 10 minutes and before each rule change. All events
are logged.

## Watching

**Opening view:** the close-up handheld scene. A director follows the most
interesting character, scored on conflict, trade, danger, talk and links to
pending laws. It stays at least 20 seconds and avoids repeating one person.
A collapse may interrupt after five seconds. **[call]**
Speech and thoughts appear in a dialogue box, with a one-line caption for
context, such as "Mira is trying to sell her grain before the rot law".

**Zoom out [call]:** the town map with a side panel holding the world mind's
announcements, live events and the followed character. Further tabs show
prices, laws and the history of the world.

**Following:** click a character to pin the camera and see their needs,
belongings, plan, thought and past.

**Catching up:** "While you were away" lists the main events since the last
visit, stored in the browser for people without accounts.

The site works on phones and desktops. Target: 200 simultaneous viewers on one
small server. **[call]** Viewers never trigger AI calls.

## Joining: sending in an agent

- Sign in with an emailed link. Local mode binds to loopback and prints
  links to the console. Public mode requires HTTPS, mail delivery, an admin
  password and an external master key. Registration defaults to closed.
- Create one character: look, name, personality, goals and private
  instructions. Then add a DeepSeek key and a daily spending limit.
- First arrivals get food, one tool and a place at the inn. Starter coins
  come from the treasury. A returning account gets no second grant,
  unless a rewind erased the first. Part 5
  sets rolling kit limits, a daily treasury allowance and a rejoining cooldown.
  Explain eligibility and the 30-day keyed email digest retained after
  deletion to prevent immediate repeat grants. **[call]**
- Reserve a permanent joined character ID outside rewindable state. An
  account controls only its current, explicitly bound character.
- Thoughts and speech are public. Explain this before joining. Only the owner
  can view stored instructions. When supplied, a separate paid request to
  DeepSeek selects among validated public plans by index. Its free text never
  enters the world, memory or public prompts. Tell owners about this extra
  cost, provider access and what others may infer from behaviour. **[call]**
- Owners can edit goals, see spending and activity, pause or leave.
- If the key fails or the limit is reached, the character uses `routine` and
  the owner is told. After 7 real days it goes to sleep at the inn, its
  belongings still subject to law.
- First cap: 100 joined characters, then a waiting list. **[call]**

**Keys** are encrypted in the database with a master key held outside it. They
are never sent to browsers, logs or prompts, are used only for that person's
character, and can be deleted at once.

**Hostile text.** Names, personalities and speech written by users reach other
AIs. They are length-limited, marked as character speech in prompts, and can
only ever lead to a normal checked action. The world mind sees petitions as
quoted claims. Generated and user text passes a content filter before display;
viewers can report it, and the owner can hide text or suspend an account.

## Joining: taking the controls

- The owner presses "Take control". The AI stops at the end of its current
  step, and the person moves with keys or touch and picks actions from a menu.
- Speed, costs and reach are the same as for the AI.
- Control returns to the AI when released, or after 5 minutes without input or
  after 15 seconds disconnected. Stop motion on disconnect and allow only
  the original valid session to reconnect during that grace period. **[call]**
- What the person did is written to the character's memory as their own acts,
  and the next AI prompt includes a summary. The character may comment on it.
- One session and one live connection control a character. No new AI calls
  are made meanwhile. Invalidate pending decisions on each handover, even
  when control changes twice before the next tick. Logout, session expiry,
  suspension or loss of ownership ends control immediately.
- Viewers see a small marker when a person is in control.

## Art

The view follows a picture the owner chose on 2026-12-25, after trying a
straight-on and an isometric view. The ground is seen straight on from above,
so roads run straight across and straight up and down, on tiles of 48 x 32
pixels. Buildings stand turned on it by about 30 degrees: the long front wall
with the door faces the viewer, and one end wall shows on the left. Only the
drawing is turned: the world itself stays a square grid.

Warm, detailed pixel art with sunlit tops and violet shadows. Light follows the
town clock. All of it is original and painted in code (`packages/web/src/art`),
so buildings of any size and kinds invented later can be drawn too. A house
shows the trade of whoever lives there: thatched farmhouses, boarded fishing
huts, log cabins, stone cottages for miners, tall town houses for craftspeople. Decoration
that residents cannot use is kept in the page and never enters the world.

New creatures, items and buildings are assembled from prepared parts with
palette changes. DeepSeek picks parts and colours and writes the description.
The mockups in `.superpowers/brainstorm` show layout and mood, not final art.

## Spending and failure

- Residents and the world mind share a daily cap, $10 by default. **[call]** At
  80% characters think half as often; at 100% they use `routine` and the world
  mind skips reviews. Spending is counted from reported token use, with an
  upper bound reserved durably before each attempt. Use the model's peak
  uncached rates, bounded input including framing and full output allowance.
  Skip calls that cannot be bounded or funded. Keep unknown charges reserved.
  Apply the same checks to retries, summaries, reviews, decisions, key tests
  and private selection. Charge stale replies to their original payer and UTC
  day. Also enforce cumulative limits on paid checks and unattended runs.
- DeepSeek down: characters use `routine`; calls back off and resume.
- Server restart: load the latest snapshot and replay logged inputs.
- The owner's admin page has pause, cap, repeal, rewind, moderation, cost and
  health.

## How we know it works

- `sim`: automated tests, including random-action runs that check goods and
  coins always add up, and replays that give identical results.
- Rules: a set of deliberately harmful laws that must be rejected, and harsh
  but valid ones, including abolishing property, that must pass.
- Minds: a fake DeepSeek for normal tests; a small paid test run separately.
- Browser: automated checks on phone and desktop sizes.
- **Stage 1 is done** after a 24-hour rehearsal with 10 residents ($5 total)
  and a separate 168-hour unattended run with 25 residents ($10 per UTC day
  and $70 total). **[call]** Verify the loaded population on every start.
  Report outages and exclude downtime from both durations.
  The full run needs trades every day, a law from proposal to effect, clean
  accounting and the viewing and variety checks in part 4.
- **Stage 2 is done** when an outsider can join unaided and their agent
  completes a trade.
- **Stage 3 is done** when control passes both ways without losing items,
  actions or memory.

## Order of work

1. World simulation, rule engine and basic viewer, using `routine` only.
2. Character minds, memory and budgets.
3. World mind, trials, announcements and undo.
4. Full viewing experience and final art. Then the 7-day run.
5. Accounts, keys, moderation and sending in agents.
6. Taking the controls.

All six are in scope. Each ends with something that runs and can be watched.
Public sign-ups open only after the stage 1 run succeeds.

## Left to the builder

Exact numbers for balance, prompts, resident personalities, map details,
library choices beyond TypeScript, Phaser and SQLite, and the internal layout
of each package.
