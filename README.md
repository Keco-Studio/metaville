# Metaville

A small pixel town that keeps living whether or not anyone is watching. Its residents gather, make, trade,
eat and sleep under rules stored as data, so the rules themselves can change while the world runs.

This is part 1 of 6. Residents follow simple scripts for now; AI minds come in part 2. The design is in
`docs/superpowers/specs` and the build plan in `docs/superpowers/plans`.

## Run it

You need Node 22.12 or newer.

```
npm install
npm run dev
```

Open http://127.0.0.1:5173. Ctrl+C saves the world and stops it; the next start carries on from there.

To start a fresh world, stop the server and delete the `data` folder.

If the server says the world has stopped and it happens again after a restart, `npm run recover` takes the
world back to just before the last rule change. A full copy of the broken world is kept beside it.

| Setting | Default | |
|---|---|---|
| `METAVILLE_RESIDENTS` | 10 | 10 or 25, for a new world |
| `METAVILLE_SEED` | 1 | A different number gives a different map |
| `METAVILLE_PORT` | 8797 | The world server |
| `METAVILLE_DB` | `data/world.db` | Where the world is saved |

## Check it

```
npm test            # the simulation and server
npm run typecheck
npm run e2e         # the page, in a real browser (first time: npx playwright install chromium)
npx tsx packages/sim/scripts/economy.ts --seed 1 --days 6   # a day-by-day report on the economy
```

## Where things are

- `packages/shared`: types, rules, actions and messages used on both sides
- `packages/sim`: the world itself; `applyTick` is the only thing that changes it
- `packages/server`: runs, saves and streams the world
- `packages/web`: the page people watch
