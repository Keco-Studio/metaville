# Getting started

You need Git, npm and Node.js 22.12 or newer. The commands below use a POSIX shell such as Bash. Use a browser with WebGL 2 and hardware acceleration. The first run creates its own local save.

```sh
git clone https://github.com/Keco-Studio/metaville.git
cd metaville
npm ci
npm run three
```

Open [your local village](http://127.0.0.1:8810/). Select a portrait in Willowbrook, then **Take control**. The village crest opens the road to Riverside. See the [player guide](Player-Guide.md) for movement, work and trade. No account or AI key is needed.

Press **Ctrl+C** to save and stop. Run the same command again to return.

| Command | Starting place | Save directory |
| --- | --- | --- |
| `npm run three` | Willowbrook with travel to Riverside | `data/three/willowbrook` |
| `npm run three -- --riverside` | Standalone settled town with character creation | `data/three/settled` |
| `npm run three -- --wild` | Wild town with huts and plots | `data/three/wild` |

To start fresh and keep existing saves, set `METAVILLE_THREE_SAVES` to a new directory. For example, `METAVILLE_THREE_SAVES=data/cove npm run three` starts a second village.

## Development and shared towns

To run the full development server with its usual configuration, use

```sh
npm run dev
```

Open [the village](http://127.0.0.1:5173/). The clock and the people moving around the map tell you that the server is running. Choose the book icon and **How the town works** to open [six interactive walkthroughs](http://127.0.0.1:5173/system.html).

On a clean installation, residents follow their routines without a DeepSeek key. To try a separate local town with no town key, even if you have configured one elsewhere, stop the server with **Ctrl+C** and run the following.

```sh
METAVILLE_KEY_FILES=off DEEPSEEK_API_KEY='' METAVILLE_DB=data/practice.db npm run dev
```

This skips both `.env` and `.deepseek-key`. Use a fresh database for this exercise. A returning player's own key is separate from the town key.

## Pick a starting world for the development server

The server prints the seed as it starts. Keep the seed, land type, starting population and release version together to reproduce the same starting village. Changing the seed on an existing save resumes that save.

| Setting | Default | What it changes |
| --- | --- | --- |
| `METAVILLE_DB` | `data/world.db` | The saved town to open, or a new file to create |
| `METAVILLE_LAND` | `wild` | Start with huts and plots, or use `settled` to start with a built town |
| `METAVILLE_RESIDENTS` | `11` | Choose 11 or 25 founding residents |
| `METAVILLE_SEED` | Random | Set a number to repeat a starting world. Seed 1 keeps the original cast |

Try these one at a time, pressing **Ctrl+C** between runs. Pick unused filenames if you have already tried this example.

```sh
METAVILLE_DB=data/valley-7.db METAVILLE_SEED=7 METAVILLE_LAND=wild npm run dev
METAVILLE_DB=data/town-7.db METAVILLE_SEED=7 METAVILLE_LAND=settled npm run dev
```

Closing the tab leaves the server running. **Ctrl+C** in the terminal saves the world and stops both development processes. To return to a village, use its `METAVILLE_DB` again.

## If the page is blank or reconnecting

- Use the web address printed by Vite. The default browser port is `5173`. The world server listens on `8797` and Vite forwards game messages there.
- If the server port is busy, stop the earlier process or choose a free port with `METAVILLE_PORT=8801 npm run dev`.
- If the same saved town stops repeatedly, preserve it and check [Running a town](Running-a-Town.md) before attempting recovery.

[Next, learn the controls](Player-Guide.md) · [Home](Home.md)
