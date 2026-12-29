# Running a town

This page is for whoever starts the server. To put a town on the internet, follow [the hosting guide](https://github.com/Keco-Studio/metaville/blob/main/docs/hosting.md).

## Let the residents think

Put a DeepSeek key in a file called `.deepseek-key` in the project folder, or in `DEEPSEEK_API_KEY`. Git ignores the file.

**This spends money.** The town stops spending at its daily cap, and residents live by habit until 00:00 UTC.

- `METAVILLE_DAILY_CAP` sets the daily limit in dollars for the town’s key. The default is `10`.
- `METAVILLE_MODEL` selects the model for residents. The default is `deepseek-flash`.
- `METAVILLE_WORLD_MIND` defaults to `on`. Set it to `off` to stop the world mind while residents keep thinking.
- `METAVILLE_KEY_FILES` defaults to `on`. Set it to `off` to ignore `.env` and `.deepseek-key`.

`npm run minds:report -- --hours 24` shows what was spent and on what. The commands `quick`, `week`, `minds:check` and `world:check` also spend money. The [README](https://github.com/Keco-Studio/metaville#readme) gives the limit of each.

## The owner's page

Open `/admin.html` on your town. There you can pause it, see spending, look at laws and go back in time. Set `METAVILLE_ADMIN_PASSWORD`, or use the one the server makes up at each start.

## Back up

```sh
npm run backup
```

This copies the world and the spending record into `data/backups`, and the town may keep running. Copies older than 14 days are removed. Send them to another machine if the town matters to you. In a town with accounts they hold email addresses and private wishes, so keep them private.

## Update an existing town

Make a [backup](#back-up) and stop the server. For a clean checkout on `main`, run `git pull --ff-only` and `npm ci`. If you serve the built web app, rebuild it with `npm run build -w @metaville/web`. Restart with the same database settings and check the game day, the people and any outstanding orders.

**Upgrading an older wild village?** Completed furnishings stay in the house. An unfinished shelf still costs eight planks. The upgrade cancels old eight-plank orders for paintings, clocks and potted trees, including any extra orders in the queue. You keep the materials. Open **Actions → Nearby** at home to see the [new recipe](Village-Life.md#furnish-a-home) and start again.

**What if someone is already walking?** A saved town checks the cost of the remaining journey and the action before charging for another step. The resident can eat or sleep where they are if they can pay for the action itself. If a task needs a particular location and the resident cannot afford to finish the trip, they stop. Steps already taken stay paid. [Read the prices on the buttons](Player-Guide.md#check-what-an-action-costs).

**What happens to a loaf during the upgrade?** In a wild village, a completed loaf stays in the bag. Someone already baking finishes once at the old spot. The game clears orders to bake by hand that were still queued or on the way so nobody pays for an unexpected walk home. A second loaf ordered after the update shows the new travel cost even while the first one is baking. To start again, [check the trip in Nearby](Player-Guide.md#make-a-loaf).

The shop and pickup rules apply to villages that began wild. Opening a settled save keeps its trading rules. To try a wild village alongside it, use a [different save file](Getting-Started.md#pick-a-starting-world).

## If the town goes wrong

| What happened | What to do |
| --- | --- |
| Residents go hungry near ripe berries | Check **Laws** for recent changes. Even one coin per step can put gathering out of reach. [Compare the full cost with a resident’s coins](Village-Life.md#when-the-walk-costs-too-much). |
| It took a bad turn | Use **go back in time** on the owner's page |
| It stops again after every restart | Stop it and run `npm run recover`. It returns to just before the last rule change and keeps a copy of the broken world |
| The file is lost or damaged | Follow "If something went wrong" in the [hosting guide](https://github.com/Keco-Studio/metaville/blob/main/docs/hosting.md) |

Use the same `METAVILLE_DB` for these commands as for the town itself. Do not use a backup merely to undo a bad day: deleted accounts would come back.

[Getting started](Getting-Started.md) · [Release history](Release-History.md) · [Home](Home.md)
