# How Metaville works

One program runs the world. Everything else, from a resident's thought to a tap on your phone, is a request to it.

```
residents, players, world mind  →  request  →  the rules decide  →  the world changes  →  your browser
```

## From a decision to the screen

1. **Somebody decides.** A resident follows habit, or DeepSeek is told what that resident can see and answers with a plan. A player presses a button.
2. **The plan is checked.** Is the thing still there? Can they reach it, pay for it, and does the law allow it? A plan that fails is refused, whoever made it.
3. **It takes time.** People walk there and do the work. The rules are asked once more before anything is paid or made.
4. **The town changes** and the browser is told what is different.

The same rules hold for everyone. Neither DeepSeek nor a player can simply write goods or coins into the world.

## Follow a market order

When someone places a buy order, the town sets aside coins. Delivery pays the seller. In a wild village the goods go into the buyer's bag if they are at the market, or wait at the stall until pickup. That is why a sale can appear in **News** before the buyer carries the item.

A resident following a routine checks again when an order arrives during another purchase. They may still need more of the same item. A player can deliberately buy another one. See the [pickup example](Player-Guide.md#collect-an-order).

## Time

An hour in town takes 10 minutes and a day takes four hours, while the server runs and keeps pace.

## The world mind

With a DeepSeek key, a second AI looks at the whole town every six hours of town time. It can send weather, announce a disaster a day ahead, add new things to find or make, and propose laws.

A law or new thing is first tried for six days on a copy of the town, and then announced. A small one takes effect after a day. One that touches property, trade or money, or allows or forbids an action, takes six. Residents can speak for or against it, and the world mind can still soften or withdraw it.

Without a key there is no world mind. The rules stay as they are unless the owner changes them.

## Saving

The world is saved every hour of town time, with everything that was asked of it since. After a stop, the server loads the last save and plays the rest again, so the town goes on from where it was.

## The code

| Folder | What it does |
| --- | --- |
| `packages/shared` | Rules, actions and messages that all parts use |
| `packages/sim` | The world itself |
| `packages/minds` | What residents and the world mind are told, and what it costs |
| `packages/server` | Runs, saves and sends out the world |
| `packages/web` | The page you watch |

The **How it works** link in a running town shows six of these steps one by one.

[Running a town](Running-a-Town.md) · [Village life](Village-Life.md) · [Home](Home.md)
