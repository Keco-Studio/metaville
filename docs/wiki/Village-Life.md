# Village life

Start with a question the town can answer. If there is no bread at market, look for grain, flour, a working bakery, someone who can use it and a seller willing to part with the bread. Hand-making a loaf is another option. That takes time too.

## Why a building takes time

A marked site is a promise to build. The owner still needs supplies and skilled labour.

In this settled town Robin chose **Actions → Town → Build House** while standing on the edge of the proposed plot. Robin had to step off it first. One coin for the step and two for marking the site left Robin with **two of the original five coins**. The stakes show where the house will go. The site still needs ten planks and six units of stone.

![Robin stands beside a newly marked plot with two coins left, five bread and a tool.](images/marked-site.png)

1. **Find a site.** The footprint must fit the terrain, other buildings and the town plan. Space beside a road can matter.
2. **Bring supplies.** Each building has a material list. A delivery moves the goods out of the carrier's inventory. Carrying stone elsewhere in town leaves the site short.
3. **Find a builder.** A trained carpenter or a resident who has learned building can do the skilled work. Someone without that experience can invite a builder. When wages are due, the payer must have the coins.
4. **Finish five stages.** Work proceeds through the foundation, frame, walls, roof and finishing touches. A site can stand unfinished while the town waits for supplies, a builder or payment.

**How to learn building** — own the site or deliver materials to it, then stay awake within three tiles of the footprint while a qualified builder completes a stage. Each such stage teaches one lesson. Five lessons qualify someone to build independently. Walking past a carpenter or watching unrelated workshop work gives no building credit.

## When the walk costs too much

A resident with a hot meal and four coins wants to eat at the inn. The walk costs more than four coins. If eating itself is free, the resident eats on the spot and keeps all four coins. The same goes for sleep when a bed is out of reach.

Some tasks need a particular place. Gathering berries five steps away at a coin per step, with a two-coin gathering fee, takes **seven coins**. A resident with six stays put. [Check the charges in Actions](Player-Guide.md#check-what-an-action-costs). Walking to [collect food or medicine the town bought for you](Market-Orders.md) remains free.

## Bread by the fire

A resident in a wild village can [make one loaf by hand](Player-Guide.md#make-a-loaf) with two grain. If the fire at home is already lit, the resident uses it. Otherwise a few twigs do for cooking. The game supplies the twigs, so the wood in the bag stays available for heating the home at night.

Follow the baker to see inside a house. At a hut, look for the fire outside. A resident without a home can cook where they are. The same applies if the town has turned off walking. Someone standing in crops tries to step clear first.

![Robin bakes at home in a town where walking is free. The panel shows two grain and two wood before the loaf is ready.](images/baking-at-home.png)

A [bakery job](Village-Life.md#what-a-worker-needs) uses flour and a workshop. The hand recipe still works when the village has neither.

## Furnish a home

The [Nearby menu](Player-Guide.md#furnish-your-house) offers the first missing piece in this list. A chair, a chest of drawers and a shelf of books each shorten sleep at home and lower the chance of catching a cold. Settled villages stop there. In villages that started wild, the last three pieces decorate the room.

| Piece, in order | Materials |
| --- | --- |
| Chair | 8 planks |
| Chest of drawers | 8 planks |
| Shelf of books | 8 planks |
| Painting | 2 planks and 4 berries |
| Tall clock | 4 planks and 3 ore |
| Tree in a pot | 4 stones and 1 wood |

**Why did the menu change?** In a wild village each piece wears out separately. The game checks what the room needs again when work finishes. If the chair broke while you were making a clock, you keep the planks and ore. Replace the chair, then choose the clock again. The rest of the room stays furnished.

Follow a resident sleeping at home to look inside. In a wild village with eleven founders and seed 5, Moss had all six pieces by the evening of day 13. Look for the painting above the hearth, the clock beside the bed and the little tree by the table.

![Moss sleeps beside a lit hearth. The room has a painting, a tall clock and a potted tree.](images/furnished-house.png)

## Work and trade

In villages that began wild, someone with free time can watch a skilled neighbour work. Ten observed pieces of qualified workshop work can teach a craft from scratch. A baker can then make bread by hand more quickly. A resident who took up a job later needs practice before they can teach it.

Residents short of coins can look for paid work and take up a second trade. For example, if medicine has been selling well and a healer's workshop is available, a fisher with no fishing to do might gather herbs, make medicine and offer it below the recent price. Buyers still have to want it and be able to pay.

## Who can sell

In villages that started **wild**, a workshop owner can sell there or hire a helper. A worker making goods on site can also serve customers. Residents without a shop use the market stall. A seller who leaves the counter needs someone else there to keep it open.

When a keeper sells someone else's goods at the common stall, the keeper's share comes out of the seller's proceeds. The share is a tenth rounded down, with a minimum of one coin on sales of five coins or more. On a six-coin sale the seller gets five and the keeper gets one, before any fees.

A buyer can also post an order. The seller gets paid on delivery. If the buyer is away, the goods wait at the market for that buyer. [Learn how to collect an order](Market-Orders.md).

### What the town buys

In a wild village, the town checks staffed counters on the hour from 09:00 through 19:00. It looks first for medicine for sick or injured residents who cannot afford it, counting the cost of travel and action fees. It can also buy food for the poor and materials for public repairs. A closed counter, a high asking price or an exhausted budget can delay help.

On `main` after 0.2.0, the town reserves aid for residents. Visitors leave through the pass without a food order waiting for them. If a resident is away, the town checks that they can reach the seller. A meal or medicine set aside for someone counts toward what they already have. Their character panel shows where to [collect it](Market-Orders.md#when-the-town-pays).

In this example, **News** records the town’s nine-coin purchase from Rosa. Robin’s panel shows one dose waiting at the healer. Robin still carries only bread and a tool.

![Robin’s panel shows zero coins and medicine waiting at the healer. The purchase from Rosa appears in News.](images/town-paid.png)

### What a worker needs

A baker hiring someone to make bread needs a suitable bakery, flour and the wage. The employer sets aside ingredients for whole batches. If a law moves baking to a different building before the employer agrees, the old job can no longer be accepted. Once someone has been hired, a later change can reduce output while the worker still earns the agreed wage.

## Read the landscape

| What you see | What it means |
| --- | --- |
| A worn trail between houses | A visual footpath. It grants no construction rights or movement bonus. |
| A proposed road | Planned work. The town still needs paving materials and funds. |
| A paved road | Completed work that can change which route people take. |
| A visitor in **People** | A traveller passing through. Visitors do not count towards the majority for town decisions. |
| A building going dark or showing an interior | The view reflects the time of day and what people are doing inside. |

A working inn can attract travellers later in the day. Rain, cold, injuries and dangerous animals can all change people's priorities. A resident gathering wood for heat or seeking medicine may set other work aside.

## When a trade looks wrong

Check the offer quantity, goods on hand, travel, wages and current laws. This release has known edge cases around job charges, travel costs and furniture orders. The [release history](Release-History.md) lists them. A useful report includes the version, initial seed and land type, game day and hour, and the actions just before the problem. Keep keys, email links and private saves out of public reports.

[How Metaville works](How-Metaville-Works.md) · [Player guide](Player-Guide.md) · [Home](Home.md)
