import { applyTick, countItem, createItem, createWorld } from '../src/index';
import { expect, test } from 'vitest';

// A law made medicine too weak to close a wound, and the hunter bought thirteen doses, one after another, and used none.
test.each([[19, 0], [20, 1], [40, 1]])('with medicine that heals %i, a wounded shopper buys %i', (heals, buys) => {
  const s = createWorld(7, 11, 'settled'), all = Object.values(s.characters), of = (job: string) => all.find(c => c.job === job)!, kell = of('hunter'), halden = of('healer'); s.creatures = {}; for (const c of all) if (c !== kell) { c.driver = 'human'; c.plan = []; }
  s.rules = { ...s.rules, items: { ...s.rules.items, medicine: { ...s.rules.items.medicine!, heals } } }; createItem(s, { kind: 'character', id: halden.id }, 'medicine', 9); let sold = 0;
  applyTick(s, [{ kind: 'plan', characterId: halden.id, actions: [{ type: 'post_offer', side: 'sell', item: 'medicine', qty: 9, unitPrice: 5 }] }]); while (halden.current || halden.plan.length) applyTick(s, []);
  for (const id in s.offers) if (s.offers[id]!.item === 'medicine' && s.offers[id]!.by !== halden.id) delete s.offers[id];
  s.ledger.coins += 100 - kell.coins; kell.coins = 100; kell.hurtUntil = s.tick + 200_000; for (let i = 0; i < 9000; i++) sold += applyTick(s, []).filter(e => e.type === 'item_sold' && (e.actorId === kell.id || e.targetId === kell.id) && e.data.item === 'medicine').length;
  expect(sold).toBe(buys); expect(kell.hurtUntil === undefined).toBe(buys === 1); expect(countItem(s, { kind: 'character', id: kell.id }, 'medicine')).toBe(0);
});
test('weak medicine is still taken by whoever is in danger', () => {
  const s = createWorld(7, 11, 'settled'), c = Object.values(s.characters)[0]!; s.rules = { ...s.rules, items: { ...s.rules.items, medicine: { ...s.rules.items.medicine!, heals: 19 } } }; c.items = []; createItem(s, { kind: 'character', id: c.id }, 'medicine', 1); c.needs.health = 30; c.hurtUntil = s.tick + 90_000;
  for (let i = 0; i < 300; i++) applyTick(s, []); expect(c.needs.health).toBeGreaterThan(45);
});
