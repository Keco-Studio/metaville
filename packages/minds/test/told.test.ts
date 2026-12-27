import { expect, test } from 'vitest';
import { createItem, createWorld } from '@metaville/sim';
import { lawsText } from '../src/laws';
import { observe, placeName } from '../src/observe';

const none = { days: [], notes: [], recent: [] };
const town = () => { const s = createWorld(1, 10), by = (job: string) => Object.values(s.characters).find(c => c.job === job)!; return { s, by, see: (job: string) => observe(s, by(job).id, none) }; };
test('whoever has a cold is not told that no cold is about', () => {
  const { s, by, see } = town(); expect(see('miner')).toContain('There is no fever or cough about.'); by('miner').illUntil = s.tick + 9000;
  expect(see('miner')).toContain('Nobody else in town is ill or going hungry.'); expect(see('miner')).not.toContain('no fever or cough');
});
test('the place where healing is done is not called a healer', () => {
  const { s, by, see } = town(), b = Object.values(s.buildings).find(x => x.kind === 'healer')!;
  expect(placeName(s, b.id, by('miner').id)).toBe('the healing house'); expect(placeName(s, b.id, b.ownerId ?? '')).toMatch(/healing house$/);
  expect(see('healer')).not.toMatch(/my healer|the healer \(|, healer b\d/); expect(lawsText(s.rules)).not.toMatch(/ at a (inn|healer)\b/);
});
test('whoever has a pile unsold is not told what they lack to make more of it', () => {
  const { s, by, see } = town(), baker = by('baker'); baker.items = baker.items.filter(k => k.item !== 'flour'); expect(see('baker')).toContain('You cannot make bread now');
  createItem(s, { kind: 'character', id: baker.id }, 'bread', 15); expect(see('baker')).toContain('bread unsold'); expect(see('baker')).not.toContain('You cannot make bread now');
});
test('people know how their home is furnished', () => {
  const { s, by, see } = town(), home = s.buildings[by('fisher').homeId!]!; expect(see('fisher')).not.toContain('You have added'); expect(see('fisher')).not.toContain(`You own house ${home.id}`);
  home.comfort = 2; expect(see('fisher')).toContain('You have added a chair and a chest of drawers.'); home.comfort = 3; expect(see('fisher')).toContain('You have added a chair, a chest of drawers and a shelf of books.');
});
