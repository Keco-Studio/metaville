# Metaville

A small pixel town that keeps living whether or not anyone is watching. Its residents gather, make, trade,
eat and sleep under rules stored as data, so the rules themselves can change while the world runs.

The residents think with DeepSeek if you give it a key, and live by habit if you do not. The design is in
`docs/superpowers/specs` and the build plans, one for each of six parts, in `docs/superpowers/plans`.

[Wiki](https://github.com/Keco-Studio/metaville/wiki) · [Player guide](docs/wiki/Player-Guide.md) · [Release history](docs/wiki/Release-History.md)

## Run it

You need Node 22.12 or newer.

```
npm install
npm run dev
```

Open http://127.0.0.1:5173. Ctrl+C saves the world and stops it; the next start carries on from there.

To try a new village without changing a saved town, stop the server and use a new database filename.
For example, run `METAVILLE_DB=data/brook.db npm run dev`. The server prints the seed it chose.
The same seed, starting population and land setting reproduce the same founding households and landscape.

Travellers come through the passes in daylight, seek out locals and leave on foot. A working inn
draws later visitors. They appear as visiting in the People list and use no separate AI calls.
The dirt trails between huts are trampled grass. They grant no movement benefits or construction rights.

If the server says the world has stopped and it happens again after a restart, `npm run recover` takes the
world back to just before the last rule change. A full copy of the broken world is kept beside it.

| Setting | Default | |
|---|---|---|
| `METAVILLE_RESIDENTS` | 11 | 11 or 25, for a new world |
| `METAVILLE_LAND` | `wild` | How a new world begins. `wild`: everyone has a hut and a plot, and builds the rest. `settled`: the town is there already |
| `METAVILLE_SEED` | random | Set a number for a repeatable new town. Seed 1 keeps the original cast |
| `METAVILLE_PORT` | 8797 | The world server |
| `METAVILLE_DB` | `data/world.db` | Where the world is saved |

## Let them think

Put a DeepSeek API key in a file called `.deepseek-key` in this folder, only the key and nothing else, and
start the town again. Git ignores the file. `DEEPSEEK_API_KEY`, in the environment or in `.env`, works too
and comes first.

**This spends money.** Spending stops at a daily cap, $10 unless you change it, and the residents then live
by habit until the next day begins at 00:00 UTC. They do the same whenever DeepSeek is down or refuses the key.

| Setting | Default | |
|---|---|---|
| `METAVILLE_DAILY_CAP` | 10 | Dollars a day, for everything that uses this key |
| `METAVILLE_MODEL` | `deepseek-flash` | Or `deepseek-v4-pro`, which costs over three times as much |
| `METAVILLE_RUN`, `METAVILLE_RUN_LIMIT` | none | A name and a limit in dollars for one stretch of running, across days and restarts |
| `METAVILLE_BILLING_DB` | `~/.metaville/billing.db` | What has been spent. It is outside this folder so that a fresh world does not reset it |
| `METAVILLE_ADMIN_PASSWORD` | made up at each start | For the owner's page, `/admin.html`: pause, spending, laws, going back in time |
| `METAVILLE_HOST`, `METAVILLE_ORIGIN` | this computer only | To open the town and the owner's page from your phone: `METAVILLE_HOST=0.0.0.0`, and this computer's address on your network, such as `METAVILLE_ORIGIN=http://192.168.1.5:8797`. Run `npm run build -w packages/web` first. Everyone on that network can then see the town, and the password travels unencrypted, so only do this at home |
| `METAVILLE_WORLD_MIND` | on | `off` keeps the world mind from changing anything; the residents still think |

```
npm run minds:check                  # three real thoughts, for less than one cent
npm run minds:report -- --hours 24   # what was spent, and what it was spent on
npm run world:check                  # six looks at a copy of the town by the world mind, for at most 50 cents
```

## Let others send someone in

People sign in with a link sent to their email address, add a DeepSeek key of their own and send in one character.
`METAVILLE_SIGNUPS=open npm run dev` tries this out on your own computer: the links appear in the terminal instead of in
a mail, and nobody else can reach that part. To put a town on the internet, see [docs/hosting.md](docs/hosting.md).

## Take control of your character

Open **Yours** and choose **Take control**. Use the arrow keys, WASD or the on-screen arrows to walk.
Click or tap a tile to walk there. Open **Actions** with Space, Enter or the button to interact with nearby
people and resources, use items or trade at the market.

Choose **Return control** when you finish. Your character remembers what you did and resumes thinking
with their own key when available. Control also returns after five minutes without input or fifteen
seconds disconnected. Walking stops when the connection drops.

## Leave it alone for a week

```
npm run quick                       # a quick test: two days in town in about 45 minutes, at most $1
npm run week -- --phase rehearsal   # 10 residents for 24 hours, at most $5
npm run week -- --phase full        # 25 residents for 168 hours, at most $10 a day and $70 in all
npm run week -- --resume <name>     # go on with one that was stopped
npm run week:report                 # how the latest went; --run <name> for another
```

**These spend money.** Each start of a phase makes a new town in a folder of its own under `data/week`, and leaves your
other town alone. Watch it on http://127.0.0.1:8799 after `npm run build -w packages/web`. If the town stops it is started
again, and only the time it was really alive counts. Ctrl+C saves it. The computer has to stay on and awake.

## Check it

```
npm test            # the simulation and server
npm run typecheck
npm run backup       # a copy of the world and of what was spent, in data/backups; the town may be running
npm run e2e         # the page, in a real browser (first time: npx playwright install chromium)
npx tsx packages/sim/scripts/economy.ts --seed 1 --days 6   # a day-by-day report on the economy
```

`npx tsx packages/server/scripts/viewers.ts --count 200` sends a crowd to a town of its own on this computer. With 200
viewers, a quarter of them following someone, the town kept its full pace, used 2% of one processor and 111 MB of
memory, and sent each viewer about 11 kB a second. At most 20 can watch from one address, and 1,000 in all.

## Where things are

- `packages/shared`: types, rules, actions and messages used on both sides
- `packages/sim`: the world itself; `applyTick` is the only thing that changes it
- `packages/minds`: what a resident sees, thinks and remembers, and what it may cost
- `packages/server`: runs, saves and streams the world
- `packages/web`: the page people watch
