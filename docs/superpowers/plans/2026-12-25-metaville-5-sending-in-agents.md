# Metaville Part 5: Sending in Agents Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A stranger signs in with an email link, creates a character, adds their own DeepSeek key and a daily limit, and that character lives in the same economy as everyone else, with no advantage.

**Architecture:** Accounts, keys and moderation live in `server` and never enter `sim`. A joined character is an ordinary character added through an ordinary logged input. `Minds` is given a separate mind (key, budget, instructions) for each character, so one person's broken key or spent limit touches nobody else.

**Tech Stack:** As before, plus `nodemailer` 11.2.1 (MIT-0) and `@types/nodemailer` 8.0.2 for sending email. Encryption uses Node's own `crypto`.

**Spec:** `docs/superpowers/specs/2026-12-25-metaville-design.md` ("Joining: sending in an agent", "Hostile text", "Spending and failure")

**Needs:** Parts 2 to 4 finished. Written before they were built: before Task 1, compare every "Consumes" line with the code and correct the plan where they differ. Sign-ups open to the public only after the seven-day run of part 4 has succeeded.

## Global Constraints

- Everything in the Global Constraints of parts 1 to 4 still holds.
- A joined character has no power or shortcut that residents lack.
- Keys are encrypted in the database with a master key held outside it. They never reach a browser, log, error, prompt or backup in readable form, are used only for that person's character, and can be deleted at once.
- Email addresses are private: never shown to others, never in a prompt or log.
- Any coins for a newcomer come from the treasury. Food and one tool are made through the normal ledger functions.
- At most 100 joined characters, one for each account, then a waiting list.
- Thoughts and speech are public, and people are told so before joining. Only the owner can read stored private instructions. Disclose the private selection call and what can be inferred from public actions before submission (Task 4).
- Everything runs on one local machine with no outside accounts. Sign-in links are then printed to the console.
- Sign-ups default to closed. `METAVILLE_SIGNUPS=open` enables them only within the selected `METAVILLE_MODE=local|public`. Default to local, bind only to loopback and reject forwarded traffic, non-local origins and proxy trust. The local web development proxy must also bind only to loopback. Use the console mailer only in local mode. Public mode never falls back to console mail.

## Review Focus

1. An email program opens links by itself to scan them: the sign-in link still works when the person clicks it. (Task 1)
2. Someone puts their key in a text field by mistake, or an AI repeats something that looks like a key: it is never shown to anyone. (Tasks 3 and 5)
3. Someone leaves while their character has goods on the market, a trade waiting and a wage agreed: nothing is lost from the books and nobody waits forever. (Task 2)
4. A newcomer arrives when the treasury is empty: they still get food, a tool and a bed, and simply no coins. (Task 2)
5. The master key is lost or changed: the town runs, those characters live by habit, and their owners are asked to add their key again. (Task 3)

## File Structure

```
packages/sim/src/newcomers.ts       arrive, lodge, leave
packages/shared/src/forms.ts        what people may type, and its limits
packages/server/src/accounts/
  mail.ts        console or SMTP
  sessions.ts    links, cookies, limits on guessing
  vault.ts       encrypting keys
  players.ts     one account, one character, its settings
  routes.ts      the HTTP side of all this
packages/server/src/moderation.ts   filter, reports, hiding, suspending
packages/web/{join.html,me.html}, src/{join,me}.ts
```

---

### Task 1: Signing in

**Files:**
- Create: `packages/server/src/accounts/{mail,sessions}.ts`
- Modify: `packages/server/src/{http,run}.ts`, `packages/server/package.json`, `packages/web/vite.config.ts` (proxy local API requests without trusting forwarded headers)
- Test: `packages/server/test/sessions.test.ts`

**Interfaces:**
- Consumes: the router in `http.ts` and its `Origin` check (part 3).
- Produces:

```ts
export interface Mailer { send(to: string, subject: string, text: string): Promise<void> }
export const consoleMailer: Mailer;
export function smtpMailer(url: string, from: string): Mailer;     // METAVILLE_SMTP_URL, METAVILLE_MAIL_FROM
export type Account = { id: string; email: string; suspended: boolean; createdAt: number };
export class Sessions {
  requestLink(email: string, address: string): Promise<void>;       // says the same thing whether or not the account exists
  useLink(token: string): { cookie: string } | null;
  accountFor(cookieHeader: string | undefined): Account | null;
  sessionFor(cookieHeader: string | undefined): { sessionId: string; expiresAt: number } | null;
  activeAccount(sessionId: string): Account | null; // recheck expiry and account status
  signOut(cookieHeader: string | undefined): void;
  revokeAccount(accountId: string): void;
  onRevoked(fn: (sessionId: string) => void): () => void; // opaque server ID, never a cookie
}
```

**Rules:** links last 15 minutes and work once. Only hashes of links and cookies are stored. Check expiry and account status on lookup. Publish revocations synchronously when committed, schedule expiry and recheck before processing queued commands. Require matching Origin on every state-changing request including DELETE. Opening the link shows a page with a "Sign in" button; only pressing it uses the link. At most 3 links an hour for an email and 10 for an address. Cookies are `HttpOnly`, `SameSite=Lax`, `Secure` when the site is on https, and last 30 days. `METAVILLE_PUBLIC_URL` is what links start with; the `Host` header is never used for them.

- [ ] **Step 1: Write the failing tests**

```ts
test('a link signs in once, within 15 minutes', …);
test('logout, expiry, suspension and deletion invalidate live sessions and notify subscribers', …);
test('merely opening the link does not use it up', …);
test('the reply is the same for known, unknown and blocked addresses, and takes about as long', …);
test('too many links are not sent', …);
test('a link never points where the Host header says', …);
test('the database holds neither links nor cookies that would work', …);
test('A@Example.com and a@example.com are one account', …);
test('a mail server that is down gives a plain message and is not a crash', …);
```

- [ ] **Step 2: Run them and see them fail.** Run: `npx vitest run packages/server/test/sessions.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: sign in with an emailed link`

---

### Task 2: Arriving, lodging and leaving

**Files:**
- Create: `packages/sim/src/newcomers.ts`, `packages/server/src/accounts/admissions.ts`
- Modify: `packages/shared/src/{world,actions}.ts`, `packages/sim/src/{step,upkeep,snapshot,index}.ts`, `packages/server/src/{view,store,loop,sockets}.ts`, `packages/web/src/{index,TownScene}.ts`
- Test: `packages/sim/test/newcomers.test.ts`, `packages/server/test/admissions.test.ts`

**Interfaces:**
- Produces: `Character.lodged: boolean` and `Character.joined: boolean`. `InputSchema` gains:

```ts
{ kind: 'arrive', characterId, grant: { kit: boolean, coinLimit: number }, name, look: { hair, shirt }, personality, goals: string[], job }
{ kind: 'lodge', characterId, on: boolean }
{ kind: 'edit_character', characterId, personality, goals }
{ kind: 'leave', characterId }
```

Events: `arrived { name }`, `lodged`, `woke_up`, `left { name }`. The `arrived` event's `actorId` confirms the reserved ID. Send a roster refresh or explicit removal on departure. Clear departed sprites, pins and cached details on all viewers.

**Ownership and admission**
- Reserve a permanent joined ID such as `j246` from a durable, strictly increasing server sequence outside rewindable state. Never reuse a reserved ID, even on rollback or account deletion. The numeric suffix preserves routine scheduling. Update ID validators, prompt tests and protocol documentation. Only the server assigns the arrival ID and grant. Validate the ID prefix, uniqueness and safe numeric suffix, and a whole-number coin limit of 0 to 50. Reject a nonzero limit without a kit. No account identifiers or private data enter the simulation.
- Reserve capacity and a pending admission under unique account and character constraints. Recheck inside the tick, then atomically commit the logged arrival, events, binding, grant and tick as in part 3. Failed or abandoned reservations release capacity without consuming a kit. Apply the same atomic commit to leave and binding removal. Use stable request IDs so retries return the same result. Never infer ownership from event order, names or a rewound counter.
- On startup, recovery or rewind, invalidate sessions controlling the old world and all queued work. Reconcile the current binding table against restored joined IDs before serving requests or billing. A missing character clears its binding and lets the account rejoin. A restored character without its original active binding receives no mind, key or controller. Schedule a logged normal departure as the first input on resume. Never restore a deleted account or superseded binding. Rebuild capacity and waiting order from durable admissions. Make reconciliation idempotent.

**Starter grants [call]**
- Give a verified account one kit and at most one coin grant on first admission. Leaving and restarting never renew eligibility. The one exception is a rewind to before the tick at which the grant was given: that kit and those coins no longer exist in the world, so the account may have the same grant once more, with no cooldown, and it does not count again toward any limit. Record the grant's tick and world ID so that this is decided from the record alone. After account deletion retain for grant matching only a keyed digest of the normalized email for 30 days to prevent immediate re-registration grants. Disclose this retention and expire it automatically. Keep grant history separate from login and key data.
- Limit new kits across all accounts to 100 in a rolling seven real days and two per source address per 24 hours. Queue eligible arrivals over either limit with a visible reason and retry time. A returning account can rejoin after a 24-hour cooldown without a new grant. Limit all starter coins together to 10% of the treasury at the start of each UTC day, rounded down. Derive each logged coin limit from the remaining allowance inside the admission transaction. No account churn, concurrent request or deletion can refill these allowances, and a rewind restores only the exact grants it erased. Preview eligibility before confirmation and report the actual transfer on arrival. Enforce the same limits on queued admissions.

**Rules:**
- A newcomer stands beside the inn with `homeId` the inn. A granted kit creates 5 bread and 1 tool through the ledger. Transfer the least of 50 coins, a tenth of the current treasury rounded down, and the logged remaining coin limit. With no grant, both kit and coins are zero.
- A lodged character lies asleep at the inn. Hunger, tiredness and AI stop. Their goods, land and coins stay where they are and stay subject to law.
- On leaving: offers and proposals are closed the normal way, goods are left in a pile beside the inn, coins go to the treasury, land and buildings become public, a companion goes free, and others' feelings about them are dropped.
- With no inn standing, the healer's or the first free path tile is used.

- [ ] **Step 1: Write the failing tests**

```ts
test('rewind before A joins, admit B, then rejoin A with a fresh ID and no cross-account access', …);
test('rewind across leave, deletion and a replacement character never revives an old binding', …);
test('crashes before and after arrival commit never duplicate grants, slots or ownership', …);
test('transfer, leave, pick up, restart and rejoin give no second kit or coins', …);
test('a rewind to before a grant gives it again exactly once, and a rewind to after it does not', …);
test('deletion and re-registration, simultaneous requests and distinct accounts respect all limits', …);
test('expiry of the cooldown and rolling limits wakes eligible waiting accounts in order', …);
test('a departure clears the pinned card and sprite for existing viewers', …);
test('a newcomer gets what is promised, and the books still balance', …);
test('an empty treasury means no coins, and nothing else changes', …);
test('leaving in the middle of trades, hiring and work leaves nothing hanging', …);  // audit clean; no reference to the id anywhere in the state
test('a lodged character does not starve, act or answer, and can still be taxed', …);
test('two people cannot have the same name, whatever the capitals or accents', …);
test('the full two-copy trial with 125 people fits in 60 seconds, and most are fed', …); // set test timeout above 60 seconds
test('it all replays to the same world', …);
```

- [ ] **Step 2: Run them and see them fail.** Run: `npx vitest run packages/sim/test/newcomers.test.ts packages/server/test/admissions.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** If the 125-person town goes hungry, raise the number of wild food plants for new worlds and let the world mind know the population has grown; do not give newcomers more.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: people can arrive, lodge and leave`

---

### Task 3: Keeping keys safe

**Files:**
- Create: `packages/server/src/accounts/vault.ts`
- Modify: `packages/server/src/run.ts`
- Test: `packages/server/test/vault.test.ts`

**Interfaces:**
- Produces:

```ts
/** AES-256-GCM, a new random nonce each time, tied to the account it belongs to. */
export class Vault {
  constructor(db: Database.Database, masterKey: Buffer);   // 32 bytes
  put(accountId: string, key: string): void;
  get(accountId: string): string | null;                   // null if missing or unreadable
  drop(accountId: string): void;                           // overwritten, then deleted
  has(accountId: string): boolean;
}
export function masterKey(env: NodeJS.ProcessEnv, path: string): Buffer;
```

The master key is `METAVILLE_MASTER_KEY` (32 bytes, base64). In local mode only, without one a file `data/master.key`, readable only by its owner, is made on first use, and the console says to keep it apart from backups of the database. In public mode fail startup for missing configuration. If a configured key cannot open existing rows, return null and notify the affected owners.

- [ ] **Step 1: Write the failing tests**

```ts
test('what goes in comes out, and the file on disk does not contain it', …);
test("one person's stored key cannot be moved to another's row", …);
test('a wrong master key gives null, not a crash and not rubbish', …);
test('a deleted key is gone from the database file and its log', …);        // secure_delete on, checkpoint, search the bytes
test('a master key of the wrong length is refused at the start, in plain words', …);
```

- [ ] **Step 2: Run them and see them fail.** Run: `npx vitest run packages/server/test/vault.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: keys are kept encrypted`

---

### Task 4: A mind for each person

**Files:**
- Create: `packages/server/src/accounts/players.ts`
- Modify: `packages/minds/src/{minds,budget,prompt,reply,memory}.ts`, `packages/server/src/{main,mindStore,store}.ts`
- Test: `packages/minds/test/minds.test.ts`, `packages/server/test/players.test.ts`

**Interfaces:**
- Consumes: `Minds`, `Budget`, `deepseek`, `Vault`.
- Produces:

```ts
export type SelectPlan = (choices: ReadonlyArray<Extract<Reply, { ok: true }>>, generation: number) => Promise<number | null>;
export type Mind = { ask: Ask; budget: Budget; model: Model; select?: SelectPlan; account: string | null };  // null: the town's own
// MindsOptions: `ask`, `budget` and `model` are replaced by
//   mindOf(id: Id): Mind | null        null: live by habit
export type Player = {
  accountId: string; characterId: Id | null; state: 'waiting' | 'living' | 'paused' | 'lodged' | 'left';
  instructions: string; limit: number; trouble: 'key' | 'balance' | 'limit' | null; troubleSince: number | null;
};
export class Players { /* one row for each account */ forAccount(id: string): Player | null; forCharacter(id: Id): Player | null; everyHour(): void }
```

**Rules:**
- The daily limit is $0.10 to $20, $1 by default. Show an estimate from recent usage, including selection and summaries. Scope every reservation to the account, including verification before a key is saved. Never fall back to the town key for a joined character.
- Trouble with a key (wrong, empty, slow) backs off for that key alone.
- The first time each kind of trouble starts, the owner gets one email; the page always shows it.
- After 7 real days of trouble or pause, `lodge` is submitted. Fixing the cause wakes them.
- The town's own cap is for residents and the world mind only. Keep part 2’s ten concurrent requests per key and set an overall maximum of 100 including verification, selection and the world mind.
- A key or account change, pause, suspension, departure or instruction edit increments the part 2 generation immediately. Revalidate eligibility and obtain the current key at dispatch, including for queued retries. Settle existing requests even when their result is discarded.
- Public thoughts, speech, petitions, notes and summaries use only public observations, approved memories and the public profile. No private instruction text enters these prompts. For an owner with instructions, ask the public planner for up to three candidate plans in one call. Validate each independently using part 2 and filter the candidate text before selection.
- A separate private request with that owner's key receives only their instructions and the checked candidates. For public profiles, explicitly label personality and goals as public and quote them as data. Accept exactly one in-range integer choice in a strict JSON object. Reuse the chosen candidate verbatim. Never copy selector text, errors or extra fields into actions, public prompts, retries, storage, logs or memory. Invalid, late or unaffordable selection falls back to routine. Without instructions use the ordinary single-plan path.
- Before accepting instructions say plainly what they do: they steer which of up to three plans the character picks, and cannot write a plan, so a very specific secret order may never come up. The public goals are the place for what the character should pursue. Also explain that DeepSeek receives the text, selection can cost one extra call per thought and observable choices may reveal preferences. Warn against entering secrets. Only the authenticated owner may retrieve the stored text. Never send it to the admin dashboard or public detail endpoint.

- [ ] **Step 1: Write the failing tests**

```ts
test("each character's calls use its own key and count against its own limit", …);
test("one wrong key does not slow anyone else", …);
test('a unique private phrase reaches only the owner and their selector, never the public planner or summaries', …);
test('a selector echo, extra speech, invalid index or quoted instruction produces no public text', …);
test('scan logs, public sockets, history, detail, memories and every other prompt for the private phrase', …);
test('a valid selection publishes exactly one checked candidate and debits the owner for both calls', …);
test('a budget refusal, key deletion or handover between calls prevents private dispatch', …);
test('trouble sends one email, not one an hour', …);
test('after 7 days of trouble they lodge, and wake when it is put right', …);
test('deleting a key stops its use at once, even for a call about to be made', …);
test('125 minds keep to 10 calls at once for each key and 100 in all', …);
```

- [ ] **Step 2: Run them and see them fail.** Run: `npx vitest run packages/minds packages/server/test/players.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: every joined character thinks with its owner's key`

---

### Task 5: Text from strangers

**Files:**
- Create: `packages/shared/src/forms.ts`, `packages/server/src/moderation.ts`
- Modify: `packages/server/src/{main,admin,sockets,facts}.ts`, `packages/minds/src/{minds,memory}.ts`, `packages/web/src/{panel,dialogue,admin}.ts`, `packages/web/admin.html`
- Test: `packages/server/test/moderation.test.ts`, `packages/web/e2e/admin.spec.ts`

**Interfaces:**
- Produces:

```ts
export const NameSchema, PersonalitySchema, GoalsSchema, InstructionsSchema;
// name 2..20 letters, spaces, ' and -; personality 20..200; 1..3 goals of at most 100; instructions at most 1,000
export type Verdict = { ok: true } | { ok: false; why: 'words' | 'contact' | 'secret' | 'name' };
export function check(text: string): Verdict;
/** Everything an AI or a person sends into the world passes here first. */
export function clean(i: Input): { input: Input | null; removed: string[] };
export class Moderation { report(by: string, what: { characterId: Id; tick: number; text: string }): void; hide(eventId: number): void; suspend(accountId: string, reason: string): void; open(): Report[] }
```

**The filter** compares after folding capitals, accents, look-alike letters, repeated letters and digits used as letters. It refuses slurs and sexual words, web and email addresses, phone numbers and anything shaped like a key. The word list ships with the code; `data/filter.txt` adds to it and is read again when it changes. Whole words only, so that "Scunthorpe" and "grape" pass.

Apply the filter to summaries, notes, public candidates and world-mind text before persistence and display. Hiding invalidates cached history, catch-up and detail, and removes the line from active views and future recall. A refused thought is dropped, and a refused `talk` or `petition` is taken out of the plan; the character is told "you thought better of saying it". World mind text that is refused counts as an unusable answer.

- [ ] **Step 1: Write the failing tests**

```ts
test.each(/* 20 harmless sentences, with traps */)('lets through: %s', …);
test.each(/* disguised words, addresses, phone numbers, keys */)('stops: %s', …);
test('nothing refused is ever sent to a viewer, stored as news or put in a prompt', …);
test('a name cannot be a resident\'s, "Mayor", "World mind" or "Admin"', …);
test('a hidden line disappears for people already watching and from history and catch-up', …);
test('a suspended account cannot sign in, and its character lodges', …);
test('one person reporting 50 times is one report', …);
// e2e: report from the dialogue box in two taps; the owner hides it from a phone
```

- [ ] **Step 2: Run them and see them fail.** Run: `npx vitest run packages/server/test/moderation.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run e2e`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: strangers' text is checked, reported and hidden`

---

### Task 6: Joining and your own page

**Files:**
- Create: `packages/server/src/accounts/routes.ts`, `packages/web/{join.html,me.html}`, `packages/web/src/{join,me}.ts`
- Modify: `packages/web/{index.html,vite.config.ts}`
- Test: `packages/server/test/join.test.ts`, `packages/web/e2e/join.spec.ts`

**Interfaces:**
- Produces, under `/api/me`: `GET` (state, spending, last 50 events, trouble, own instructions; never the key or the email of others), `POST character`, `POST key`, `DELETE key`, `POST limit`, `POST goals`, `POST instructions`, `POST pause`, `POST resume`, `POST leave { confirm: name }`, `DELETE account`.

**The steps on the page:** email, link, character (look painted live with the town's own art, name, job, personality, goals, private instructions), key and limit, a preview of grant eligibility and privacy notices before submission, then straight to the town with the camera on the newcomer once admitted. Keep setup as a draft until confirmation, with no public arrival or grant before completion.

A key is tried with one budgeted call of 1 output token after consent. Successful authentication can produce a length-limited reply. Use the API status for this check. Rate-limit attempts and charge every attempt to the same account even when the key is rejected. The field is a password field, is emptied after sending, and the page afterwards says only "Key added on 3 January".

- [ ] **Step 1: Write the failing tests**

```ts
test('the 101st character waits until a slot and any required kit are available, then gets one email', …);
test('two people sending at once cannot both take the last place', …);
test('one account cannot have two characters, even with two quick clicks', …);
test('a wrong key is refused with a plain reason and is not kept', …);
test('nobody can read or change another account', …);      // every route, with someone else's cookie
test('deleting the account removes email, key, instructions and sessions, and the character leaves', …);
test('closed sign-ups refuse new registrations without blocking existing owners', …);
test('a public character and starter grant appear only after setup and privacy confirmation', …);
// e2e, phone and desktop, against the fake DeepSeek
test('a stranger goes from the front page to watching their own character', …);
test('mistakes in the form are explained beside the field, and nothing typed is lost', …);
```

- [ ] **Step 2: Run them and see them fail.** Run: `npx vitest run packages/server/test/join.test.ts` and `npm run e2e -- join`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** everything. Look at both pages on both sizes. Expected: PASS.
- [ ] **Step 5: Commit** `feat: send in your own character`

---

### Task 7: Ready to be put online

**Files:**
- Create: `Dockerfile`, `docs/hosting.md`, `packages/server/scripts/backup.ts`
- Modify: `packages/server/src/{http,run}.ts`, `README.md`. Add `.dockerignore` excluding credentials, local data, `.env`, `.deepseek-key` and version control metadata. Copy only build inputs.
- Test: `packages/server/test/online.test.ts`

- [ ] **Step 1: Write the failing tests:** security headers on every page (content policy with no outside sources and no inline scripts, no framing, no referrer); the visitor's address is taken from `X-Forwarded-For` only when `METAVILLE_TRUST_PROXY=1`; local open sign-ups succeed on loopback with a console link and no SMTP or HTTPS, and refuse non-loopback access. Public mode requires a configured HTTPS public URL, SMTP and sender, persistent external master key and admin password even when registration is closed. Fail startup naming missing settings without disclosing values. Unknown modes fail closed. Test existing accounts with closed registration. Verify `GET /health` reports whether ticks are moving and a backup made while running opens and passes the audit.
- [ ] **Step 2: Run them and see them fail.** Run: `npx vitest run packages/server/test/online.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `docs/hosting.md` lists what the owner must supply (a server, a domain, an email provider), the local and public settings, daily backups of world and billing kept for 14 days, keeping the master key elsewhere, expiry of admission records and the restoration procedure. Never restore a stale backup of account or grant data as part of an ordinary world rewind.
- [ ] **Step 4: Review security** across authentication, account authorization, revocation, secret handling, admission limits, restore and moderation. Use the `security-review` skill if available. Add regression tests for findings before fixing them.
- [ ] **Step 5: Commit** `feat: ready to host`
- [ ] **Step 6: Going public. Needs the owner's go-ahead, their hosting, domain and email accounts.** Nothing is put online without them.

## Part 5 is finished when

- An outsider joins without help and their agent completes a trade. That also finishes **stage 2** of the spec.
- A search of the database, the logs, every message to browsers and every prompt finds no key and no email address where it should not be.
- A character whose owner's key fails keeps living, and its owner knows.
