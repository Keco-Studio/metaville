# Metaville Part 1: Living World Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A persistent town of 10 scripted characters who gather, make, trade, eat and sleep under rules stored as data, watchable live in a browser.

**Architecture:** `sim` is a deterministic state machine: `applyTick(state, inputs)` is the only thing that changes the world. `server` calls it 5 times a second, logs inputs, saves snapshots to SQLite and streams views over WebSocket. `web` draws those views with Phaser. No AI calls in this part; every character uses the `routine` driver.

**Tech Stack:** Node 22, TypeScript, npm workspaces, zod, Phaser, Vite, ws, better-sqlite3, vitest, fast-check, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-25-metaville-design.md`

## The six parts

Each part gets its own plan and ends with something that runs. Parts 2 to 6 are written when the part before them is finished, so they use interfaces that exist.

| Part | Delivers | Builds on |
|---|---|---|
| **1. Living world (this plan)** | Simulation, rule engine, storage, basic viewer | nothing |
| 2. Character minds | DeepSeek client, prompts, memory, resident personalities, budgets, spending cap | `Input`, `Action`, `WorldEvent` |
| 3. World mind | Digest, proposals, trials in a worker, announcements, petitions, new content, weather, new regions, repeal, rewind, admin page | `parseRules`, `checkRulesAgainstWorld`, `cloneState`, `audit` |
| 4. Watching | Director, dialogue boxes, zoom-out panels, catch-up, final art, phone layout, load test; then the 7-day run | `ServerMessage`, event log |
| 5. Sending in agents | Accounts, encrypted keys, character creation, moderation, waiting list | `set_driver` input, budgets |
| 6. Taking the controls | Manual movement, action menu, handover, memory of what the person did | `plan` and `set_driver` inputs |

## Global Constraints

- Node `>=22.12`. Exact versions: typescript 7.1.2, vitest 5.1.2, vite 8.4.6, phaser 4.3.0, ws 8.23.4, zod 4.6.7, better-sqlite3 13.2.0, tsx 4.23.16, fast-check 5.0.1, @playwright/test 1.66.1.
- 5 ticks a second. One in-game day is 4 real hours, so `TICKS_PER_DAY = 72000`. One in-game hour is 3000 ticks.
- `sim` imports nothing but `@metaville/shared`. No `Date`, `Math.random`, network, file or database access in it. All randomness comes from `state.rng`.
- Map starts at 96 x 96. Tiles are 16 x 16 pixels.
- Coins and item quantities are whole numbers, never negative.
- Only `mintCoins` and `burnCoins` change the total number of coins; only `createItem` and `destroyItem` change the total of an item.
- No permanent death. No creature battles.
- No Nintendo names, sprites, creatures, music or fonts.
- Everything runs on one local machine with no outside accounts.
- TypeScript `strict`. Packages export their `src/index.ts` directly; there is no build step for `shared`, `sim` or `server`.

## Review Focus

1. Two characters take the last of an offer on the same tick: one gets it, the other gets `bad_target`, nothing is duplicated. (Task 6)
2. A target is walled off: the action fails with `unreachable` and the character carries on, rather than freezing or stalling the server. (Task 4)
3. A rule change disables an action someone is halfway through: it is cancelled cleanly and anything set aside is returned. (Task 5)
4. The server is killed between snapshots: on restart the world resumes from the last logged second, not the last snapshot. (Task 10)
5. A viewer's connection drops or the server restarts: the page reconnects and redraws without a reload. (Task 11)

## File Structure

```
package.json, tsconfig.base.json, vitest.config.ts, .gitignore
packages/shared/src/
  time.ts        tick/day/hour constants and conversions
  world.ts       world state types
  actions.ts     Action schema, error codes
  rules.ts       rule schema, parseRules
  protocol.ts    messages between server and browser
packages/sim/src/
  rng.ts         seeded random numbers
  inventory.ts   the only code that moves, creates or destroys goods and coins
  audit.ts       checks that goods and coins add up
  worldgen.ts    starting map, people, buildings
  path.ts        pathfinding
  expr.ts        evaluates rule expressions and conditions
  effects.ts     runs rule effects and triggers
  defaultRules.ts  the starting rule set
  actions.ts     starts, advances and finishes actions
  market.ts      offers and proposals
  upkeep.ts      needs, spoiling, regrowth, wear, dawn events
  creatures.ts   wild creatures and helpers
  routine.ts     scripted behaviour
  step.ts        applyTick
  snapshot.ts    clone, serialize, hash
packages/server/src/
  store.ts, loop.ts, view.ts, sockets.ts, main.ts
packages/web/
  index.html, src/net.ts, src/textures.ts, src/TownScene.ts, src/panel.ts, src/main.ts
  e2e/watch.spec.ts
```

---

### Task 1: Workspace, world types and seeded randomness

**Files:**
- Create: root config files above; `package.json` and `src/index.ts` for each package
- Create: `packages/shared/src/time.ts`, `packages/shared/src/world.ts`, `packages/sim/src/rng.ts`
- Test: `packages/shared/test/time.test.ts`, `packages/sim/test/rng.test.ts`

**Interfaces:**
- Produces, in `time.ts`: `TICKS_PER_SECOND = 5`, `TICKS_PER_HOUR = 3000`, `TICKS_PER_DAY = 72000`, `dayOf(tick: number): number` (first day is 1), `hourOf(tick: number): number` (0 to 23), `isNight(tick: number): boolean` (hour >= 21 or < 5).
- Produces, in `rng.ts`: `next(rng: { s: number }): number` in [0, 1), `int(rng, min, max): number` inclusive, `pick<T>(rng, xs: T[]): T`.
- Produces, in `world.ts`:

```ts
export type Id = string; // always prefixed: c1, b1, n1, a1, o1, p1, g1
export type Pos = { x: number; y: number };
export type Driver = 'ai' | 'human' | 'routine';
export type Terrain = 'grass' | 'tall_grass' | 'path' | 'water' | 'forest' | 'hill' | 'soil' | 'wall';
export type Stack = { item: string; qty: number; bornDay: number; wear: number };
export type Needs = { fed: number; energy: number; health: number }; // 0 to 100, 100 is best
export type Character = {
  id: Id; name: string; look: { hair: string; shirt: string };
  personality: string; goals: string[]; job: string; homeId: Id | null;
  pos: Pos; facing: 'up' | 'down' | 'left' | 'right';
  needs: Needs; items: Stack[]; coins: number;
  skills: Record<string, number>; relationships: Record<Id, number>;
  status: 'awake' | 'asleep' | 'collapsed';
  driver: Driver; plan: Action[]; current: ActiveAction | null; lastError: ActionError | null;
};
export type ActiveAction = { action: Action; path: Pos[]; phase: 'walking' | 'doing'; ticksLeft: number };
export type Building = { id: Id; kind: string; pos: Pos; ownerId: Id | null; condition: number }; // ownerId null = public
export type ResourceNode = { id: Id; kind: string; pos: Pos; amount: number; ownerId: Id | null };
export type Creature = { id: Id; species: string; pos: Pos; ownerId: Id | null };
export type Pile = { id: Id; pos: Pos; items: Stack[] };
export type Offer = { id: Id; by: Id; side: 'sell' | 'buy'; item: string; qty: number; unitPrice: number; items: Stack[]; coins: number; expiresTick: number };
export type Bundle = { item: string | null; qty: number; coins: number };
export type Proposal = { id: Id; kind: 'trade' | 'work'; from: Id; to: Id; give: Bundle; want: Bundle; items: Stack[]; coins: number; expiresTick: number };
export type Sale = { tick: number; item: string; qty: number; unitPrice: number };
export type WorldState = {
  schema: 1; tick: number; rng: { s: number }; nextId: number;
  width: number; height: number; terrain: Terrain[]; // index = y * width + x
  characters: Record<Id, Character>; buildings: Record<Id, Building>;
  nodes: Record<Id, ResourceNode>; creatures: Record<Id, Creature>; piles: Record<Id, Pile>;
  offers: Record<Id, Offer>; proposals: Record<Id, Proposal>; sales: Sale[]; // last 500
  treasury: number; ledger: { coins: number; items: Record<string, number> };
  rules: RuleSet; ruleVersion: number;
};
export type WorldEvent = { tick: number; type: string; actorId?: Id; targetId?: Id; data: Record<string, string | number> };
```

`Action` and `ActionError` come from Task 4 and `RuleSet` from Task 3; until then export each as `unknown`.

- [ ] **Step 1:** Run `git init -b main`. Create `.gitignore` with `node_modules`, `dist`, `data`, `.env`, `.superpowers`, `test-results`. Create the workspace files and install the pinned versions. Root scripts: `test` = `vitest run`, `typecheck` = `tsc --noEmit -p` over each package, `dev` = server and Vite together, `e2e` = `playwright test`.
- [ ] **Step 2: Write the failing tests**

```ts
test('days are four real hours and start at 1', () => {
  expect(TICKS_PER_DAY).toBe(4 * 3600 * 5);
  expect(dayOf(0)).toBe(1);
  expect(dayOf(72000)).toBe(2);
  expect(hourOf(3000)).toBe(1);
  expect(isNight(21 * 3000)).toBe(true);
  expect(isNight(5 * 3000)).toBe(false);
});
test('same seed gives the same sequence', () => {
  const a = { s: 42 }, b = { s: 42 };
  const xs = Array.from({ length: 100 }, () => next(a));
  expect(xs).toEqual(Array.from({ length: 100 }, () => next(b)));
  expect(xs.every(x => x >= 0 && x < 1)).toBe(true);
  expect(new Set(xs).size).toBeGreaterThan(95);
});
```

- [ ] **Step 3:** Run `npm test`. Expected: FAIL, modules missing.
- [ ] **Step 4:** Implement `time.ts`, `world.ts` and `rng.ts` (mulberry32, storing its 32-bit state in `rng.s`).
- [ ] **Step 5:** Run `npm test && npm run typecheck`. Expected: PASS, no type errors.
- [ ] **Step 6:** Commit: `chore: set up workspace, world types and seeded randomness`. Include `docs/`.

### Task 2: Goods, coins and the audit

**Files:**
- Create: `packages/sim/src/inventory.ts`, `packages/sim/src/audit.ts`, `packages/sim/test/helpers.ts`
- Test: `packages/sim/test/inventory.test.ts`

**Interfaces:**
- Produces:

```ts
export type Holder = { kind: 'character' | 'pile' | 'offer' | 'proposal'; id: Id };
export type Purse = { kind: 'character' | 'offer' | 'proposal'; id: Id } | { kind: 'treasury' };
countItem(s: WorldState, h: Holder, item: string): number
createItem(s: WorldState, h: Holder, item: string, qty: number): void
destroyItem(s: WorldState, h: Holder, item: string, qty: number): boolean
moveItem(s: WorldState, from: Holder, to: Holder, item: string, qty: number): boolean
moveCoins(s: WorldState, from: Purse, to: Purse, amount: number): boolean
mintCoins(s: WorldState, to: Purse, amount: number): void
burnCoins(s: WorldState, from: Purse, amount: number): boolean
newId(s: WorldState, prefix: string): Id
audit(s: WorldState): string[]   // empty when everything adds up
```

- `boolean` functions return false and change nothing when there is not enough, or when the amount is not a positive whole number. Oldest stacks leave first. Stacks merge only when item, `bornDay` and `wear` all match; moved goods keep both.
- `helpers.ts` produces `testWorld(): WorldState` (12 x 12 grass, `c1` at 2,2 and `c2` at 3,2, driver `human`, needs all 100, no items, 100 coins each, `ledger.coins` 200), and `give(s, id, item, qty)`, which calls `createItem`.

- [ ] **Step 1: Write the failing tests**

```ts
test('refuses to move more than there is', () => {
  const s = testWorld(); give(s, 'c1', 'grain', 3);
  expect(moveItem(s, C('c1'), C('c2'), 'grain', 4)).toBe(false);
  expect(countItem(s, C('c1'), 'grain')).toBe(3);
});
test.each([0, -1, 1.5, NaN])('refuses to move %s coins', n => {
  const s = testWorld();
  expect(moveCoins(s, C('c1'), C('c2'), n)).toBe(false);
  expect(s.characters.c1.coins).toBe(100);
});
test('audit notices goods and coins from nowhere', () => {
  const s = testWorld(); expect(audit(s)).toEqual([]);
  s.characters.c1.coins += 1;
  s.characters.c1.items.push({ item: 'bread', qty: 1, bornDay: 1, wear: 0 });
  expect(audit(s)).toHaveLength(2);
});
test('random transfers always add up', () => { /* fast-check: 200 random create, destroy, move, mint and burn calls; audit(s) is [] after each */ });
```

(`C = (id) => ({ kind: 'character', id })`, exported from `helpers.ts`.)

- [ ] **Step 2:** Run `npx vitest run packages/sim/test/inventory.test.ts`. Expected: FAIL, modules missing.
- [ ] **Step 3:** Implement. `audit` totals characters, piles, offers, proposals and the treasury, compares them with `ledger`, and also reports negative or fractional quantities.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: add goods, coins and audit`.

### Task 3: Rules as data

**Files:**
- Create: `packages/shared/src/rules.ts`, `packages/sim/src/expr.ts`, `packages/sim/src/effects.ts`, `packages/sim/src/defaultRules.ts`
- Modify: `packages/shared/src/world.ts` (use the real `RuleSet`), `packages/sim/test/helpers.ts` (use `defaultRules()`)
- Test: `packages/shared/test/rules.test.ts`, `packages/sim/test/rules.test.ts`

**Interfaces:**
- Consumes: everything from Task 2.
- Produces, in `rules.ts` (zod schemas with these inferred types):

```ts
type Who = 'actor' | 'target' | 'target_owner' | 'treasury';
type Expr = number | { val: string } | { arg: string }
  | { stat: 'coins' | 'fed' | 'energy' | 'health'; of: Who }
  | { count: string; of: Who }
  | { op: '+' | '-' | '*' | '/' | 'min' | 'max'; a: Expr; b: Expr };
type Cond = boolean | { flag: string } | { cmp: '<' | '<=' | '=' | '>=' | '>'; a: Expr; b: Expr }
  | { all: Cond[] } | { any: Cond[] } | { not: Cond } | { may_use: 'target' };
type ItemRef = string | { arg: string };
type Effect =
  | { do: 'transfer_item'; from: Who; to: Who; item: ItemRef; qty: Expr }
  | { do: 'transfer_coins'; from: Who; to: Who; amount: Expr }
  | { do: 'create_item'; to: Who; item: ItemRef; qty: Expr }
  | { do: 'destroy_item'; from: Who; item: ItemRef; qty: Expr }
  | { do: 'mint_coins'; to: Who; amount: Expr } | { do: 'burn_coins'; from: Who; amount: Expr }
  | { do: 'change_need'; who: Who; need: 'fed' | 'energy' | 'health'; by: Expr }
  | { do: 'change_skill'; who: Who; skill: string; by: Expr }
  | { do: 'change_relationship'; a: Who; b: Who; by: Expr }
  | { do: 'change_owner'; to: Who | 'nobody' }          // of the target building, node or creature
  | { do: 'change_node'; by: Expr } | { do: 'set_terrain'; to: Terrain } // at the target
  | { do: 'set_value'; key: string; to: Expr } | { do: 'announce'; text: string };
type RuleSet = {
  values: Record<string, number | boolean>;
  items: Record<string, { name: string; tags: string[]; feeds: number; heals: number; wearLimit: number | null }>;
  nodes: Record<string, { item: string; max: number; regrowPerDay: number; ticks: number; skill: string; tool: string | null }>;
  recipes: Record<string, { in: Record<string, number>; out: string; qty: number; building: string | null; ticks: number; skill: string }>;
  buildings: Record<string, { name: string; w: number; h: number; cost: Record<string, number>; decayPerDay: number }>;
  species: Record<string, { name: string; habitat: Terrain; eats: string; drops: string; helps: string }>;
  actions: Record<ActionName, { enabled: boolean; ticks: Expr; requires: Cond; coins: Expr; effects: Effect[] }>;
  triggers: { id: string; on: TriggerEvent; when: Cond; effects: Effect[] }[];
};
type TriggerEvent = 'day_start' | 'hour_start' | 'character_day' | 'item_gathered' | 'item_crafted'
  | 'item_eaten' | 'item_sold' | 'talked' | 'building_built' | 'character_collapsed';
parseRules(json: unknown): { ok: true; rules: RuleSet } | { ok: false; errors: string[] }
```

- `ActionName` is `'move' | 'gather' | 'craft' | 'build' | 'eat' | 'sleep' | 'give' | 'trade' | 'post_offer' | 'take_offer' | 'talk' | 'work_for' | 'befriend' | 'petition' | 'wait'`, declared here.
- Produces, in `expr.ts`: `type RuleContext = { state: WorldState; events: WorldEvent[]; actorId?: Id; targetId?: Id; args: Record<string, string | number>; work: { left: number }; depth: number }`, `evalExpr(c: RuleContext, e: Expr): number`, `evalCond(c: RuleContext, x: Cond): boolean`.
- Produces, in `effects.ts`: `runEffects(c: RuleContext, effects: Effect[]): void`, `emit(c: RuleContext, type: string, data?: WorldEvent['data']): void` (adds the event, then fires matching triggers), `checkRulesAgainstWorld(s: WorldState, r: RuleSet): string[]`.
- Produces, in `defaultRules.ts`: `defaultRules(): RuleSet`.

Behaviour the types do not show:

- `parseRules` also rejects: references to unknown items, buildings, values or flags; more than 100 triggers; expressions nested deeper than 10; any number outside plus or minus 1,000,000; an `announce` over 200 characters; unknown keys. Error strings name the path.
- Each trigger firing gets 200 units of work; each expression, condition and effect uses 1. When it runs out, that firing stops and `rule_limit` is emitted. Triggers may set off triggers to depth 3.
- Division by zero and any result that is not finite evaluate to 0. Quantities and coin amounts round down.
- `transfer_*`, `destroy_item` and `burn_coins` take what is available if there is less than asked. An effect whose target does not exist does nothing. Needs stay within 0 to 100. Emitted `rule_limit` events never fire triggers.
- `may_use: 'target'` is true when `property.enforced` is false, or the target is public, or the actor owns it.
- `character_day` fires once per character at dawn. This replaces loops.
- `checkRulesAgainstWorld` returns an error for each item, node, building or species id that exists in the world but is missing from the new rules.

Starting content. Balance numbers may be tuned in Task 9; the ids may not change.

| Group | Contents |
|---|---|
| values | `property.enforced` true, `food.spoil_days` 0 (0 = never), `tax.sale_percent` 5, `needs.fed_per_day` 90, `needs.energy_per_day` 80, `needs.starve_per_day` 100, `move.ticks_per_tile` 2, `nature.growth` 1, `offer.days` 2, `work.public_wage` 4, `property.min_condition` 1 |
| raw items | `grain`, `berries` (feeds 8), `fish` (feeds 12), `wood`, `stone`, `ore`, `herbs` (heals 5) |
| made items | `flour`, `bread` (feeds 30), `meal` (feeds 45), `plank`, `tool` (wearLimit 40), `medicine` (heals 40). Everything with `feeds` has tag `food` |
| nodes | `field` grain, `berry_bush` berries, `fishing_spot` fish, `tree` wood (tool), `rock` stone (tool), `ore_vein` ore (tool), `herb_patch` herbs |
| recipes | `flour`: 2 grain at `mill`; `bread`: 1 flour at `bakery`; `meal`: 1 fish + 1 berries at `inn`; `plank` x2: 1 wood at `workshop`; `tool`: 1 plank + 1 ore at `workshop`; `medicine`: 2 herbs at `healer` |
| buildings | `house`, `mill`, `bakery`, `workshop`, `inn`, `healer`, `market`, `well`; a house costs 10 plank + 6 stone |
| species | `mossling` (forest, eats berries, drops herbs, helps wood), `pebblit` (hill, eats herbs, drops stone, helps mining), `reedfin` (tall_grass, eats grain, drops fish, helps fishing) |
| triggers | `sale_tax`: on `item_sold`, transfer `tax.sale_percent` percent of arg `total` from actor (the seller) to treasury |
| actions | all enabled except `petition`, which Part 3 turns on. `gather`, `craft` and `build` require `may_use: 'target'` |
| ticks | eat 25, give 5, talk 10, trade 10, post_offer 10, take_offer 10, befriend 50, build 1500 (repair 300), work_for 1500; gather 100 to 300 from the node; craft 200 to 600 from the recipe |

- [ ] **Step 1: Write the failing tests**

```ts
test('the starting rules are valid', () => {
  expect(parseRules(defaultRules())).toMatchObject({ ok: true });
});
test('unknown references are rejected with a path', () => {
  const r = structuredClone(defaultRules()) as any; r.recipes.bread.in = { moonrock: 1 };
  const out = parseRules(r);
  expect(out.ok).toBe(false);
  if (!out.ok) expect(out.errors.join()).toContain('recipes.bread.in.moonrock');
});
test('unknown effects and extra keys are rejected', () => {
  const r = structuredClone(defaultRules()) as any;
  r.triggers.push({ id: 'x', on: 'day_start', when: true, effects: [{ do: 'run_code', code: '1' }] });
  expect(parseRules(r).ok).toBe(false);
});
test('a poll tax takes what a poor character has and no more', () => {
  const s = testWorld(); s.characters.c1.coins = 3; s.ledger.coins = 103;
  s.rules.triggers = [{ id: 'poll', on: 'character_day', when: true, effects: [{ do: 'transfer_coins', from: 'actor', to: 'treasury', amount: 10 }] }];
  const c = ctx(s, 'c1'); emit(c, 'character_day');
  expect(s.characters.c1.coins).toBe(0);
  expect(s.treasury).toBe(3);
  expect(audit(s)).toEqual([]);
});
test('a trigger that sets itself off stops', () => {
  const s = testWorld();
  s.rules.triggers = [{ id: 'loop', on: 'day_start', when: true, effects: Array.from({ length: 300 }, () => ({ do: 'mint_coins' as const, to: 'treasury' as const, amount: 1 })) }];
  const c = ctx(s); emit(c, 'day_start');
  expect(s.treasury).toBeLessThanOrEqual(200);
  expect(c.events.some(e => e.type === 'rule_limit')).toBe(true);
});
test('dividing by zero gives 0', () => expect(evalExpr(ctx(testWorld()), { op: '/', a: 1, b: 0 })).toBe(0));
test('property can be abolished', () => {
  const s = testWorld(); s.nodes.n1 = { id: 'n1', kind: 'field', pos: { x: 4, y: 2 }, amount: 5, ownerId: 'c2' };
  const c = { ...ctx(s, 'c1'), targetId: 'n1' };
  expect(evalCond(c, { may_use: 'target' })).toBe(false);
  s.rules.values['property.enforced'] = false;
  expect(evalCond(c, { may_use: 'target' })).toBe(true);
});
test('an item people hold cannot vanish from the rules', () => {
  const s = testWorld(); give(s, 'c1', 'bread', 1);
  const r = structuredClone(s.rules); delete r.items.bread;
  expect(checkRulesAgainstWorld(s, r).join()).toContain('bread');
});
```

(`ctx(s, actorId?)`, exported from `helpers.ts`, builds a `RuleContext` with 200 work and depth 0.)

- [ ] **Step 2:** Run `npx vitest run rules`. Expected: FAIL, modules missing.
- [ ] **Step 3:** Implement the four files. Effects must use the Task 2 functions for all goods and coins.
- [ ] **Step 4:** Run `npx vitest run rules && npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: add rules as data`.

### Task 4: Moving and acting

**Files:**
- Create: `packages/shared/src/actions.ts`, `packages/sim/src/path.ts`, `packages/sim/src/actions.ts`, `packages/sim/src/step.ts`, `packages/sim/src/snapshot.ts`
- Modify: `packages/shared/src/world.ts` (use the real `Action` and `ActionError`)
- Test: `packages/sim/test/actions.test.ts`

**Interfaces:**
- Consumes: `emit`, `evalCond`, `evalExpr`, `runEffects`, Task 2 functions.
- Produces:

```ts
type Action =
  | { type: 'move'; to: Pos } | { type: 'gather'; targetId: Id }        // node or pile
  | { type: 'craft'; recipe: string; targetId: Id | null }              // building
  | { type: 'build'; kind: string; at: Pos } | { type: 'build'; repairId: Id }
  | { type: 'eat'; item: string } | { type: 'sleep' }
  | { type: 'give'; targetId: Id; item: string; qty: number }
  | { type: 'trade'; targetId: Id; give: Bundle; want: Bundle } | { type: 'trade'; accept: Id }
  | { type: 'post_offer'; side: 'sell' | 'buy'; item: string; qty: number; unitPrice: number }
  | { type: 'take_offer'; offerId: Id; qty: number }
  | { type: 'talk'; targetId: Id; text: string }                        // 1 to 200 characters
  | { type: 'work_for'; employerId: Id | 'treasury'; wage: number }
  | { type: 'befriend'; targetId: Id }
  | { type: 'petition'; lawId: Id; stance: 'for' | 'against'; text: string }
  | { type: 'wait'; ticks: number };                                    // 1 to 3000
type ActionError = 'not_enabled' | 'not_allowed' | 'unreachable' | 'bad_target' | 'no_item' | 'no_coins' | 'no_tool' | 'empty' | 'invalid';
type Input =
  | { kind: 'plan'; characterId: Id; actions: Action[] }                // at most 5, replaces the old plan
  | { kind: 'set_driver'; characterId: Id; driver: Driver }
  | { kind: 'set_rules'; rules: RuleSet };
ActionSchema, InputSchema                                               // zod
findPath(s: WorldState, from: Pos, to: Pos, adjacent: boolean): Pos[] | null
isWalkable(s: WorldState, p: Pos): boolean
applyTick(s: WorldState, inputs: Input[]): WorldEvent[]                 // changes s
cloneState(s: WorldState): WorldState
serialize(s: WorldState): string
deserialize(text: string): WorldState
hashState(s: WorldState): string
```

Behaviour:

- `applyTick` order: advance `tick`; apply inputs in order; for each character in insertion order, start or advance an action; then upkeep (Task 7), creatures (Task 8). Routine planning (Task 9) runs before characters act.
- Actions with a target walk next to it first. A new plan interrupts walking and waiting, but anything else finishes first.
- Requirements are checked when doing starts and again when it finishes. Goods leave only at the finish, so an interrupted action costs nothing.
- A failure sets `lastError`, clears the plan and emits `action_failed` with `data.error`. It never throws.
- Characters pass through each other. Water, walls, trees, rocks, ore veins and buildings block; gathering and using buildings work from an adjacent tile.
- `findPath` is A* with four directions and gives up after visiting every reachable tile. On failure the character may not search for that target again for 25 ticks: the plan is cleared and it waits.
- This task implements `move`, `gather`, `craft`, `build`, `eat`, `sleep`, `give`, `talk` and `wait`. Others return `not_enabled` until their task.
- `gather` yields 1, or 2 when skill >= 10. Tools gain 1 wear per use and are destroyed at `wearLimit`. Each successful gather or craft adds 0.1 skill. `sleep` restores 1 energy per 100 ticks until 100, and takes 2 times as long away from home. `talk` needs distance <= 3 and changes relationship by +1 both ways.

- [ ] **Step 1: Write the failing tests**

```ts
test('walks to a field and gathers', () => {
  const s = testWorld(); s.nodes.n1 = field('n1', 8, 2, 5);
  applyTick(s, [plan('c1', { type: 'gather', targetId: 'n1' })]); run(s, 400);
  expect(countItem(s, C('c1'), 'grain')).toBe(1);
  expect(s.nodes.n1.amount).toBe(4);
  expect(audit(s)).toEqual([]);
});
test('a walled-off target fails and the character can carry on', () => {
  const s = testWorld(); s.nodes.n1 = field('n1', 8, 8, 5);
  wallAround(s, { x: 8, y: 8 });
  const ev = applyTick(s, [plan('c1', { type: 'gather', targetId: 'n1' })]);
  expect(ev).toContainEqual(expect.objectContaining({ type: 'action_failed', data: { error: 'unreachable' } }));
  applyTick(s, [plan('c1', { type: 'move', to: { x: 2, y: 4 } })]); run(s, 60);
  expect(s.characters.c1.pos).toEqual({ x: 2, y: 4 });
});
test('two people racing for the last grain get one between them', () => {
  const s = testWorld(); s.nodes.n1 = field('n1', 2, 3, 1); s.characters.c2.pos = { x: 3, y: 3 };
  applyTick(s, [plan('c1', { type: 'gather', targetId: 'n1' }), plan('c2', { type: 'gather', targetId: 'n1' })]); run(s, 400);
  expect(countItem(s, C('c1'), 'grain') + countItem(s, C('c2'), 'grain')).toBe(1);
  expect(audit(s)).toEqual([]);
});
test('someone else\'s field is off limits', () => { /* n1.ownerId = 'c2'; c1 gathers; lastError 'not_allowed' */ });
test('a full day replays identically', () => {
  const a = testWorld(), b = deserialize(serialize(a));
  for (const s of [a, b]) { applyTick(s, [plan('c1', { type: 'sleep' })]); run(s, 5000); }
  expect(hashState(a)).toBe(hashState(b));
});
test('nonsense from outside never throws', () => { /* fast-check: arbitrary Action-shaped values with random ids and positions, 500 runs of 50 ticks; applyTick does not throw and audit is [] */ });
```

(Add `plan`, `run`, `field`, `wallAround` to `helpers.ts`.)

- [ ] **Step 2:** Run `npx vitest run actions`. Expected: FAIL.
- [ ] **Step 3:** Implement. Finishing an action runs its built-in result, then the `effects` from its rule, then `emit`s its event (`item_gathered`, `item_crafted`, `item_eaten`, `talked`, `building_built`) with `item`, `qty` or `text` in `data`.
- [ ] **Step 4:** Run `npx vitest run && npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: add movement and basic actions`.

### Task 5: Changing the rules while the world runs

**Files:**
- Modify: `packages/sim/src/step.ts`
- Test: `packages/sim/test/set-rules.test.ts`

**Interfaces:**
- Consumes: `set_rules` input, `parseRules`, `checkRulesAgainstWorld`.
- Produces: event `rules_changed` with `data.version`, or `rules_rejected` with `data.errors` as one string. `ruleVersion` rises by 1 only on success.

- [ ] **Step 1: Write the failing tests**

```ts
test('disabling an action cancels it midway at no cost', () => {
  const s = testWorld(); give(s, 'c1', 'bread', 1);
  applyTick(s, [plan('c1', { type: 'eat', item: 'bread' })]);
  const r = structuredClone(s.rules); r.actions.eat.enabled = false;
  const ev = applyTick(s, [{ kind: 'set_rules', rules: r }]);
  expect(ev.map(e => e.type)).toContain('rules_changed');
  run(s, 200);
  expect(countItem(s, C('c1'), 'bread')).toBe(1);
  expect(s.characters.c1).toMatchObject({ current: null, lastError: 'not_enabled' });
  expect(audit(s)).toEqual([]);
});
test('bad rules leave the old ones in place', () => {
  const s = testWorld(); give(s, 'c1', 'bread', 1);
  const r = structuredClone(s.rules); delete r.items.bread;
  const ev = applyTick(s, [{ kind: 'set_rules', rules: r }]);
  expect(ev.map(e => e.type)).toContain('rules_rejected');
  expect(s.ruleVersion).toBe(1);
  expect(s.rules.items.bread).toBeDefined();
});
test('a faster world moves faster', () => { /* move.ticks_per_tile 2 -> 1; ten tiles take 10 ticks (+1 at most) instead of 20 */ });
```

- [ ] **Step 2:** Run `npx vitest run set-rules`. Expected: FAIL.
- [ ] **Step 3:** Implement in `step.ts`. When `post_offer`, `take_offer`, `trade` or `work_for` is disabled, Task 6 returns everything held by open offers or proposals of that kind; leave a `releaseDisabled(s)` call here that Task 6 fills.
- [ ] **Step 4:** Run `npx vitest run`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: change rules in a running world`.

### Task 6: Trade and work

**Files:**
- Create: `packages/sim/src/market.ts`
- Modify: `packages/sim/src/actions.ts`, `packages/sim/src/step.ts`
- Test: `packages/sim/test/market.test.ts`

**Interfaces:**
- Produces: `recentPrice(s: WorldState, item: string): number | null` (average unit price over the last 10 sales, weighted by quantity), `releaseDisabled(s: WorldState): void`, `expireOffers(s: WorldState): void`.

Behaviour:

- `post_offer` and `take_offer` happen next to the `market` building. Posting moves the goods (sell) or coins (buy) into the offer. Offers last `offer.days` and then return what is left. Taking part of an offer is allowed. An offer cannot be taken by its poster.
- `item_sold` is emitted with the seller as actor, the buyer as target and `item`, `qty`, `unitPrice`, `total` in `data`. Face-to-face trades of one item for coins also count as sales.
- `trade` with `give` and `want` sets aside `give` and makes a proposal lasting 300 ticks. The other character accepts with `{ type: 'trade', accept }` within distance 3. Both sides swap in one step or nothing moves. A bundle must contain something on at least one side.
- `work_for` a character makes a `work` proposal asking for `wage`. On acceptance the wage is set aside; after 1500 ticks beside the employer's workplace the worker is paid and the employer receives 3 of the raw item for their job. If the worker leaves, the wage returns.
- `work_for` `'treasury'` needs no acceptance, pays `work.public_wage`, and adds 10 condition to the public building in the worst state. It fails with `no_coins` if the treasury cannot pay.

- [ ] **Step 1: Write the failing tests**

```ts
test('a sale moves goods, coins and tax', () => {
  const s = marketWorld(); give(s, 'c1', 'bread', 10);
  applyTick(s, [plan('c1', { type: 'post_offer', side: 'sell', item: 'bread', qty: 10, unitPrice: 4 })]); run(s, 100);
  const [o] = Object.values(s.offers); expect(countItem(s, C('c1'), 'bread')).toBe(0);
  applyTick(s, [plan('c2', { type: 'take_offer', offerId: o.id, qty: 10 })]); run(s, 100);
  expect(countItem(s, C('c2'), 'bread')).toBe(10);
  expect(s.characters.c1.coins).toBe(138); // 100 + 40 - 5%
  expect(s.treasury).toBe(2);
  expect(recentPrice(s, 'bread')).toBe(4);
  expect(audit(s)).toEqual([]);
});
test('two buyers finishing on the same tick cannot both get the last one', () => {
  /* marketWorld with c1 to c3; c1 sells 1 bread; c2 and c3 take it from equal distance on the same tick.
     Exactly one has bread, the other has lastError 'bad_target' and 100 coins, audit is [] */
});
test('an expired offer returns its goods', () => { /* run 2 days + 1 tick; bread back with c1, offers empty */ });
test('a barter needs both sides', () => { /* c2 lacks the wanted fish: accept fails 'no_item', c1 gets its goods back at expiry */ });
test('banning trade returns what was set aside', () => { /* disable post_offer with an open offer: offers is {}, c1 has 10 bread */ });
```

(`marketWorld()` in `helpers.ts` is `testWorld` plus a `market` at 6,6 and a third character `c3` with 100 coins.)

- [ ] **Step 2:** Run `npx vitest run market`. Expected: FAIL.
- [ ] **Step 3:** Implement. Goods that cannot be returned because their owner is gone go to a pile at the market.
- [ ] **Step 4:** Run `npx vitest run`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: add market, barter and paid work`.

### Task 7: Needs, spoiling, regrowth and dawn

**Files:**
- Create: `packages/sim/src/upkeep.ts`
- Modify: `packages/sim/src/step.ts`
- Test: `packages/sim/test/upkeep.test.ts`

**Interfaces:**
- Produces: `runUpkeep(s: WorldState, events: WorldEvent[]): void`, called every tick; it does needs once every 50 ticks.

Behaviour:

- `fed` and `energy` fall at the daily rates in `values`; energy does not fall during sleep. While `fed` is 0, health falls at `needs.starve_per_day`. While `fed` > 50, health recovers 20 a day.
- At health 0: status `collapsed`, everything carried goes to a pile there (coins stay with the character), the plan clears, and `character_collapsed` is emitted. At the next dawn they wake beside the `healer` (or at home, or where they fell) with all needs at 50.
- Energy 0 makes a character fall asleep where they are.
- At dawn (hour 5), in order: spoil food at least `food.spoil_days` old when that is above 0; regrow nodes by `regrowPerDay * nature.growth` up to `max`; reduce building condition; emit `day_start`, then `character_day` for each character. `hour_start` fires each hour.
- A building at condition 0 cannot be used for crafting until repaired. Repair costs 1 plank for 25 condition. Piles vanish after 3 days through `destroyItem`.

- [ ] **Step 1: Write the failing tests**

```ts
test('a starving character collapses, drops goods and wakes at the healer', () => {
  const s = testWorld(); s.buildings.b1 = { id: 'b1', kind: 'healer', pos: { x: 8, y: 8 }, ownerId: null, condition: 100 };
  give(s, 'c1', 'wood', 5); Object.assign(s.characters.c1.needs, { fed: 0, health: 1 });
  run(s, 2000);
  expect(s.characters.c1.status).toBe('collapsed');
  expect(Object.values(s.piles)[0].items[0]).toMatchObject({ item: 'wood', qty: 5 });
  expect(s.characters.c1.coins).toBe(100);
  runToDawn(s);
  expect(s.characters.c1.status).toBe('awake');
  expect(s.characters.c1.needs.health).toBeGreaterThanOrEqual(49);
  expect(audit(s)).toEqual([]);
});
test('a rot law destroys old food only', () => { /* spoil_days 3: bread 3 days old goes, 2 days old stays, wood stays, audit [] */ });
test('growth 0 stops regrowth and growth 1 respects max', () => { /* one field each way */ });
test('dawn events fire once a day per character', () => { /* over 3 days: 3 day_start, 6 character_day */ });
```

- [ ] **Step 2:** Run `npx vitest run upkeep`. Expected: FAIL.
- [ ] **Step 3:** Implement. (`runToDawn` goes in `helpers.ts`.)
- [ ] **Step 4:** Run `npx vitest run`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: add needs, spoiling, regrowth and dawn`.

### Task 8: The starting world and its creatures

**Files:**
- Create: `packages/sim/src/worldgen.ts`, `packages/sim/src/creatures.ts`
- Modify: `packages/sim/src/actions.ts` (`befriend`), `packages/sim/src/step.ts`
- Test: `packages/sim/test/worldgen.test.ts`

**Interfaces:**
- Produces: `createWorld(seed: number, residents: 10 | 25): WorldState`, `runCreatures(s: WorldState, events: WorldEvent[]): void`.

Behaviour:

- 96 x 96: town in the middle, fields south, forest west, hills and mine north, lake east, tall grass between, wall-type tree border. Map features are placed by hand-written rectangles with seeded variation at the edges.
- Every resident has a house and a job: `farmer`, `miller`, `baker`, `fisher`, `woodcutter`, `miner`, `carpenter`, `cook`, `healer`, `forager`. With 10 residents there is one of each; 25 adds more farmers, fishers, woodcutters, foragers and miners. Job buildings and fields belong to the person with that job. The market, well and inn are public.
- Each starts with 100 coins, 5 bread, and a tool where their job needs one. The treasury starts with 200.
- 12 creatures, four per species, in their habitats. They move about once a second, eat 1 of their food from a nearby node each day, and drop 1 item in a pile. `befriend` uses 1 of the food the species eats and succeeds with chance 0.4. A companion follows its owner and makes the matching gather work take 25% less time. One companion each.

- [ ] **Step 1: Write the failing tests**

```ts
test.each([1, 2, 3, 4, 5])('seed %i gives a usable world', seed => {
  const s = createWorld(seed, 10);
  expect(Object.keys(s.characters)).toHaveLength(10);
  expect(audit(s)).toEqual([]);
  expect(parseRules(s.rules).ok).toBe(true);
  const from = Object.values(s.characters)[0].pos;
  for (const t of [...Object.values(s.nodes), ...Object.values(s.buildings)])
    expect(findPath(s, from, t.pos, true), t.id).not.toBeNull();
});
test('same seed, same world', () => expect(hashState(createWorld(7, 25))).toBe(hashState(createWorld(7, 25))));
test('befriending uses the food and gives one companion', () => { /* repeat with 20 berries until success; second attempt with a companion fails 'not_allowed' */ });
```

- [ ] **Step 2:** Run `npx vitest run worldgen`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npx vitest run`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: add starting world and creatures`.

### Task 9: Scripted behaviour and a working economy

**Files:**
- Create: `packages/sim/src/routine.ts`, `packages/sim/scripts/economy.ts`
- Modify: `packages/sim/src/step.ts`, `packages/sim/src/defaultRules.ts` (numbers only)
- Test: `packages/sim/test/economy.test.ts`

**Interfaces:**
- Produces: `routinePlan(s: WorldState, id: Id): Action[]`. `applyTick` calls it for each awake `routine` character with no plan and no current action, at most once every 25 ticks each. It reads the world and may use `state.rng`, but changes nothing else.

First match wins:

1. Health < 40 and carrying something that heals: eat it.
2. `fed` < 50: eat the most filling food carried; else buy the cheapest food per point; else gather from the nearest usable berries or fishing spot.
3. Energy < 20, or night and energy < 80: go home and sleep.
4. Job needs a tool and has none: buy one.
5. Holding over 4 spare units of what the job makes: post a sell offer at the recent price (starting price if none), 1 lower if an offer of theirs expired unsold, 1 higher if the last sold within a day; never under 1.
6. Job needs ingredients: buy up to 6 from the market if affordable.
7. Own building under 50 condition: buy a plank and repair.
8. Do the job: gather or craft.
9. Coins < 10: `work_for` the treasury.
10. Walk somewhere in town and wait 100 to 300 ticks.

- [ ] **Step 1: Write the failing tests**

```ts
test.each([1, 2, 3])('ten residents keep a town going for 6 days (seed %i)', seed => {
  const s = createWorld(seed, 10); const seen: WorldEvent[] = [];
  for (let i = 0; i < 6 * TICKS_PER_DAY; i++) {
    seen.push(...applyTick(s, []).filter(e => e.type === 'item_sold' || e.type === 'character_collapsed'));
    if (i % 3000 === 0) expect(audit(s)).toEqual([]);
  }
  for (let d = 2; d <= 6; d++) expect(seen.some(e => e.type === 'item_sold' && dayOf(e.tick) === d), `sales on day ${d}`).toBe(true);
  expect(seen.filter(e => e.type === 'character_collapsed').length).toBeLessThanOrEqual(6);
  expect(new Set(s.sales.map(x => x.item)).size).toBeGreaterThanOrEqual(4);
}, 120_000);
test('a town survives abolishing property', () => { /* set property.enforced false at day 2, run to day 4: no throw, audit [] */ });
test('6 days with 25 residents runs in under 60 seconds', () => { /* Part 3 trials depend on this */ }, 90_000);
```

- [ ] **Step 2:** Run `npx vitest run economy`. Expected: FAIL.
- [ ] **Step 3:** Implement `routinePlan`, then `economy.ts`, which takes `--seed --days --residents` and prints per-day sales, prices, stocks, treasury, collapses and richest/poorest.
- [ ] **Step 4:** Tune numbers in `defaultRules.ts` using the report until the tests pass. Do not loosen the tests. If a target proves impossible, stop and report the printed numbers.
- [ ] **Step 5:** Run `npx vitest run`. Expected: PASS.
- [ ] **Step 6:** Commit: `feat: add scripted residents and balance the economy`.

### Task 10: The server that never loses the world

**Files:**
- Create: `packages/shared/src/protocol.ts`, `packages/server/src/{store,loop,view,sockets,main}.ts`
- Test: `packages/server/test/store.test.ts`, `packages/server/test/sockets.test.ts`

**Interfaces:**
- Consumes: `applyTick`, `createWorld`, `serialize`, `deserialize`, `hashState`, `InputSchema`.
- Produces:

```ts
// protocol.ts
type CharacterView = Pick<Character, 'id' | 'name' | 'look' | 'pos' | 'facing' | 'status' | 'driver' | 'job'> & { doing: string };
type ServerMessage =
  | { t: 'world'; tick: number; width: number; height: number; terrain: Terrain[]; buildings: Building[]; nodes: ResourceNode[]; characters: CharacterView[]; creatures: Creature[]; piles: Pile[]; events: WorldEvent[] } // last 50 events
  | { t: 'frame'; tick: number; characters: CharacterView[]; creatures: Creature[] }          // changed ones only
  | { t: 'things'; nodes: ResourceNode[]; buildings: Building[]; piles: Pile[] }              // full lists, at most once a second, only if changed
  | { t: 'events'; events: WorldEvent[] }
  | { t: 'detail'; character: Character };                                                     // once a second while followed
type ClientMessage = { t: 'follow'; id: Id | null };
// store.ts
class Store {
  constructor(path: string)
  saveSnapshot(s: WorldState): void
  logInputs(tick: number, inputs: Input[]): void
  logEvents(events: WorldEvent[]): void
  setLastTick(tick: number): void
  restore(): WorldState | null          // newest snapshot, then replays logged inputs to the last tick
  recentEvents(limit: number): WorldEvent[]
  close(): void
}
// loop.ts
class WorldLoop {
  constructor(state: WorldState, store: Store)
  submit(input: Input): void            // applied on the next tick
  onTick(fn: (s: WorldState, events: WorldEvent[]) => void): () => void
  start(): void; stop(): void; step(): void
}
// main.ts
startServer(o: { port: number; dbPath: string; seed: number; residents: 10 | 25 }): Promise<{ port: number; close(): Promise<void> }>
```

Behaviour:

- Snapshot when a new world is created, every 3000 ticks (10 minutes), before each `set_rules`, and on clean shutdown. Keep the newest 144. Last tick is saved every 5 ticks; inputs are saved in the tick they apply to, before it runs.
- If the loop falls behind it runs at most 10 ticks at once and then drops the lost time; the world slows rather than jumping.
- An exception in `applyTick` stops the loop, keeps the last good snapshot, logs the tick and exits with code 1. It never saves a broken state. `audit` runs at each snapshot, and a failure is treated the same way.
- `action_failed` events are not stored or sent.
- The server listens on 127.0.0.1 by default, port 8787, `METAVILLE_DB` default `data/world.db`. In production it also serves `packages/web/dist`. Browser messages over 1 KB or not matching the schema are ignored. A client more than 1 MB behind is disconnected.
- In this part no browser message can change the world.

- [ ] **Step 1: Write the failing tests**

```ts
test('a killed server resumes from the last logged second', () => {
  const s = createWorld(1, 10), store = new Store(file), loop = new WorldLoop(s, store);
  for (let i = 0; i < 3100; i++) {
    if (i === 3050) loop.submit({ kind: 'set_driver', characterId: 'c1', driver: 'human' });
    loop.step();
  }
  // no close(), as if killed
  const back = new Store(file).restore()!;
  expect(back.tick).toBe(3100);
  expect(hashState(back)).toBe(hashState(s));
});
test('a new viewer gets the world, then frames', async () => { /* startServer on port 0 with a temp file; first message t 'world' with 10 characters; a 'frame' within 2 seconds */ });
test('following sends that character\'s detail, and junk is ignored', async () => { /* send '{bad', 2 KB of text, then follow c1; 'detail' for c1 arrives and the socket stays open */ });
```

- [ ] **Step 2:** Run `npx vitest run packages/server`. Expected: FAIL.
- [ ] **Step 3:** Implement. SQLite in WAL mode with tables `snapshots(tick, body)`, `inputs(tick, seq, body)`, `events(id, tick, type, body)`, `meta(key, value)`.
- [ ] **Step 4:** Run `npx vitest run && npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Run `npm run dev` for one minute, stop it with Ctrl+C and start it again. Expected: the log shows it resuming at the tick where it stopped.
- [ ] **Step 6:** Commit: `feat: add persistent world server`.

### Task 11: Watching the town

**Files:**
- Create: all files under `packages/web/`, `playwright.config.ts`, `README.md`
- Test: `packages/web/e2e/watch.spec.ts`

**Interfaces:**
- Consumes: `ServerMessage`, `ClientMessage`.
- Produces: `connect(url: string, onMessage: (m: ServerMessage) => void, onStatus: (s: 'live' | 'reconnecting') => void): { send(m: ClientMessage): void }`. `<body data-status data-tick data-following data-view>` reflects live state for the tests.

Behaviour:

- `textures.ts` draws 16 x 16 tiles and characters in code, following the approved mockup at `.superpowers/brainstorm/65327-1798227964/content/watch-layouts-v2.html`. Part 4 replaces them with final art.
- Opens in `data-view="close"`: the camera follows one character, at a whole-number zoom showing about 15 tiles across. Until the director exists in Part 4, it follows the character in the newest `item_sold` or `talked` event and stays at least 20 seconds.
- A "Whole town" button switches to `data-view="town"`: drag to move, a side panel with the last 20 events in plain sentences, and the day and hour.
- Clicking a character follows them and shows name, job, needs, belongings, coins and what they are doing. A "Stop following" button or Escape releases them.
- Characters glide between tiles over the time between frames. Night darkens the scene.
- On disconnect a small "Reconnecting" label appears; it retries after 1, 2, 4 and then every 5 seconds. A new `world` message rebuilds the scene.
- Text from the server is inserted with `textContent`, never as HTML.
- At widths under 700 px the panel sits below the map.

- [ ] **Step 1: Write the failing tests** at 1280 x 800 and 390 x 844:

```ts
test('opens on a live close-up', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('body')).toHaveAttribute('data-status', 'live');
  await expect(page.locator('body')).toHaveAttribute('data-view', 'close');
  const t = Number(await page.locator('body').getAttribute('data-tick'));
  await expect.poll(async () => Number(await page.locator('body').getAttribute('data-tick'))).toBeGreaterThan(t + 5);
});
test('zooms out and shows the news', async ({ page }) => { /* click 'Whole town'; data-view 'town'; news list visible; no sideways scrolling */ });
test('comes back after the server restarts', async ({ page }) => {
  /* the test starts the server itself with a temp database; close it; data-status 'reconnecting';
     start it again on the same port; data-status 'live' within 10 s and data-tick rising, with no page reload */
});
```

- [ ] **Step 2:** Run `npx playwright install chromium && npm run e2e`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm run e2e && npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Take a screenshot of both views at both sizes and look at them: characters are recognisable, text is readable, nothing overlaps.
- [ ] **Step 6:** Write `README.md`: what it is, `npm install`, `npm run dev`, the address to open, how to start a fresh world (delete `data/`), and how to run the tests.
- [ ] **Step 7:** Commit: `feat: watch the town in a browser`.

---

## Part 1 is finished when

- All tests pass, and `npm run dev` shows 10 residents working and trading.
- The server has run for one real hour without an audit failure, and has survived one forced kill with no lost progress.
- The owner has watched it and said whether the town feels right, before Part 2 is planned.
