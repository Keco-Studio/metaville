import test from 'node:test';
import assert from 'node:assert/strict';
import { VillageSet } from '../src/set.ts';
import { houses } from '../src/houses.ts';
import { nature } from '../src/nature.ts';
import { at, bank, dist, keys, onBridge, onJetty, sites } from '../src/landmarks.ts';
import { Village, bag, goods, price, trade, work } from '../src/village.ts';

// Include the actual booths, props and trees so changes to the art exercise navigation.
const scene = new VillageSet();
houses(scene);
nature(scene);
scene.paths.prepare();
const dt = 1 / 30;
function quiet() {
  const s = new Village(scene.paths);
  for (const c of s.people) {
    s.take(c);
    s.take(null);
    c.rest = 1000;
  }
  return s;
}
function finish(s, c, q) {
  assert.equal(s.assign(c, q), null);
  for (let i = 0; c.order && i < 1400; i++) s.tick(dt);
  assert.equal(c.order, null, JSON.stringify(q));
}

test('every resident can get from each work site to their own counter position and back', () => {
  const s = quiet();
  for (const c of s.people) {
    const market = s.destination(c, trade('buy', 'apple'));
    for (const k of keys) {
      const point = sites[k].goal;
      c.at = point;
      for (const order of [trade('buy', 'apple'), { site: 'walk', point }]) {
        assert.equal(s.assign(c, order), null, c.look.name + ' at ' + k);
        let prev = c.at;
        for (const next of c.walk) {
          assert.ok(s.paths.direct(prev, next), c.look.name + ' at ' + k);
          prev = next;
        }
        assert.ok(dist(prev, order.site === 'market' ? market : point) < 0.1);
        c.at = prev;
      }
    }
  }
});

test('one day of autonomous work, trade and sleep with no impassable steps', () => {
  const s = new Village(scene.paths);
  const initial = s.people.map((c) => c.coins);
  for (let i = 0; i < 9400; i++) {
    s.tick(dt);
    for (const c of s.people) {
      const { x, z } = c.at;
      assert.ok(s.paths.clear(x, z), c.look.name + ' at ' + x + ',' + z);
      if (bank(x, z) < 0) assert.ok(onBridge(x, z) || onJetty(x, z));
      assert.ok(c.coins >= 0 && c.energy > 0 && c.energy <= 100);
      for (const k of goods) assert.ok(s.stock[k] >= 0 && c.bag[k] >= 0);
    }
    s.notices.length = 0;
  }
  for (const c of s.people) {
    assert.ok(c.cycles > 5, c.look.name + ' could not work');
    assert.ok(c.coins > initial[c.id], c.look.name + ' could not trade');
    assert.ok(c.asleep && dist(c.at, sites.inn.goal) < 0.1, c.look.name + ' missed bedtime');
  }
  s.skip();
  assert.equal(s.day, 2);
  assert.ok(s.people.every((c) => !c.asleep && c.energy === 100));
  for (let i = 0; i < 900; i++) s.tick(dt);
  assert.ok(s.people.every((c) => dist(c.at, sites.inn.goal) > 0.6));
});

test('take control, harvest, grind, bake, eat, sell and return to habit', () => {
  const s = quiet(),
    c = s.people[0];
  c.bag = bag();
  s.take(c);
  assert.ok(s.assign(c, work('bakery')));
  finish(s, c, work('field'));
  assert.deepEqual(c.bag, bag({ grain: 2 }));
  finish(s, c, work('mill'));
  assert.deepEqual(c.bag, bag({ flour: 1 }));
  finish(s, c, work('bakery'));
  assert.deepEqual(c.bag, bag({ bread: 2 }));
  const before = c.energy;
  finish(s, c, { site: 'eat' });
  assert.ok(c.energy > before);
  const coins = c.coins,
    stock = s.stock.bread;
  finish(s, c, trade('sell', 'bread'));
  assert.equal(s.stock.bread, stock + 1);
  assert.equal(c.coins, coins + price.bread);
  assert.deepEqual(c.bag, bag());
  s.take(null);
  s.tick(dt);
  assert.equal(c.order.site, 'field');
});

test('two buyers reaching the last apple charge only one purse', () => {
  const s = quiet(),
    [first, last] = s.people,
    order = trade('buy', 'apple');
  s.stock.apple = 1;
  s.take(last);
  const coins = [first.coins, last.coins];
  for (const c of [first, last]) {
    c.at = s.destination(c, order);
    assert.equal(s.assign(c, order), null);
  }
  for (let i = 0; i < 48; i++) s.tick(dt);
  assert.equal(first.bag.apple, 1);
  assert.equal(first.coins, coins[0] - price.apple);
  assert.equal(last.bag.apple, 0);
  assert.equal(last.coins, coins[1]);
  assert.equal(s.stock.apple, 0);
  assert.match(s.notices.at(-1).message, /sold out/);
});

test('invalid and interrupted orders never spend coins or consume ingredients', () => {
  const s = quiet(),
    c = s.people[0],
    coins = c.coins,
    stock = { ...s.stock };
  s.take(c);
  for (const n of [0, -1, 1.5, 1000]) assert.ok(s.assign(c, trade('buy', 'fish', n)));
  assert.ok(s.assign(c, trade('sell', 'fish')));
  assert.ok(s.assign(c, { site: 'walk', point: at(sites.inn.x, sites.inn.z) }));
  assert.equal(s.assign(c, trade('buy', 'fish')), null);
  s.tick(dt);
  assert.equal(s.assign(c, work('mill')), null);
  for (let i = 0; i < 500 && c.walk.length; i++) s.tick(dt);
  assert.equal(c.walk.length, 0);
  s.direction = at(0, 1);
  s.tick(dt);
  assert.equal(c.order, null);
  assert.equal(c.coins, coins);
  assert.deepEqual(c.bag, bag({ grain: 2 }));
  assert.deepEqual(stock, s.stock);
});

test('two millers or bakers leave room for one another', () => {
  for (const job of ['mill', 'bakery']) {
    const s = quiet(),
      [one, two] = s.people;
    for (const c of [one, two]) {
      c.bag = bag({ flour: 1, grain: 2 });
      assert.equal(s.assign(c, work(job)), null);
    }
    const a = one.walk.at(-1) ?? one.at,
      b = two.walk.at(-1) ?? two.at;
    assert.ok(dist(a, b) > 0.95);
    for (let i = 0; i < 700 && (!one.cycles || !two.cycles); i++) s.tick(dt);
    assert.equal(one.cycles, 1);
    assert.equal(two.cycles, 1);
  }
});

test('exhaustion can be resolved without spending coins', () => {
  const s = quiet(),
    c = s.people[3];
  s.take(c);
  c.energy = 1;
  c.coins = 0;
  c.bag = bag();
  assert.ok(s.assign(c, work('field')));
  finish(s, c, work('well'));
  assert.ok(c.energy > 7);
  finish(s, c, work('field'));
  assert.equal(c.bag.grain, 2);
  assert.equal(c.coins, 0);
});

test('the stall reflects stock depletion and restocking on every shelf', async () => {
  const { Actors } = await import('../src/people.ts');
  const s = quiet(),
    actors = new Actors(scene, s);
  for (const qty of [9, 2, 0, 3, 12, 1]) {
    for (const [i, k] of goods.entries()) s.stock[k] = (qty + i) % 13;
    actors.update(dt, 0, true);
    for (const k of goods) assert.equal(scene.stock.get(k).filter((o) => o.visible).length, s.stock[k], k);
  }
});
