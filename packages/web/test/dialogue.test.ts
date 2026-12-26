import { expect, test } from 'vitest';
import { aloud, Dialogue, type Line } from '../src/dialogue';

const line = (text: string, more: Partial<Line> = {}): Line => ({ who: 'c1', text, kind: 'speech', tick: 100, ...more });
const box = (whole = false): Dialogue => { const d = new Dialogue(whole); d.follow('c1'); return d; };
const text = (d: Dialogue, ms: number, tick = 100): string | null => { const n = d.now(ms, tick); return n && n.line.text.slice(0, n.shown); };

test('types forty characters a second', () => { const d = box(); d.say(line('x'.repeat(100))); expect(text(d, 0)).toHaveLength(0); expect(text(d, 1000)).toHaveLength(40); expect(text(d, 2500)).toHaveLength(100); expect(text(d, 3000)).toHaveLength(100); });
test('a line stays two seconds and a little for each character, at most nine seconds', () => {
  const d = box(); d.say(line('x'.repeat(20))); d.now(0, 100); expect(d.now(2990, 100)).not.toBeNull(); expect(d.now(3010, 100)).toBeNull();
  const e = box(); e.say(line('x'.repeat(200))); e.now(0, 100); expect(e.now(8990, 100)).not.toBeNull(); expect(e.now(9010, 100)).toBeNull();
});
test('three lines wait at most, and the oldest goes first', () => { const d = box(true); d.say(line('now')); expect(text(d, 0)).toBe('now'); for (const x of ['a', 'b', 'c', 'd']) d.say(line(x)); const got: (string | null)[] = []; for (let ms = 100; ms < 15_000; ms += 100) { const t = text(d, ms); if (t !== got.at(-1)) got.push(t); } expect(got).toEqual(['now', 'b', 'c', 'd', null]); });
test('nothing old is shown after an hour asleep, or from a world that was taken back', () => {
  const d = box(); d.say(line('old')); expect(d.now(3_600_000, 18_100)).toBeNull(); d.say(line('fresh', { tick: 18_099 })); expect(text(d, 3_601_000, 18_100)).toBe('');
  const e = box(); e.say(line('from the future', { tick: 9000 })); expect(e.now(0, 100)).toBeNull(); const f = box(); f.say(line('edge')); expect(f.now(0, 200)).not.toBeNull(); const g = box(); g.say(line('edge')); expect(g.now(0, 201)).toBeNull();
});
test('following someone clears the lines of others, and catches what brought us there', () => {
  const d = box(true); d.say(line('mine')); d.say(line('mine too')); d.say(line('theirs', { who: 'c2', to: 'c3' })); d.now(0, 100); expect(text(d, 10)).toBe('mine'); d.follow('c2'); expect(text(d, 20)).toBe('theirs'); expect(text(d, 5000)).toBeNull(); d.follow('c1'); expect(d.now(5100, 100)).toBeNull();
});
test('a line said to the person followed counts as theirs', () => { const d = box(true); d.say(line('hello', { who: 'c9', to: 'c1' })); expect(d.now(0, 100)?.line.who).toBe('c9'); d.follow('c1'); expect(d.now(1, 100)).not.toBeNull(); });
test('a tap finishes the line, then moves on', () => { const d = box(); d.say(line('x'.repeat(100))); d.say(line('next')); d.now(0, 100); d.tap(100); expect(text(d, 110)).toHaveLength(100); d.tap(200); expect(d.now(210, 100)?.line.text).toBe('next'); d.tap(220); d.tap(230); expect(d.now(240, 100)).toBeNull(); d.tap(250); });
test('with reduced motion a line appears whole', () => { const d = box(true); d.say(line('x'.repeat(100))); expect(text(d, 0)).toHaveLength(100); });
test('the same thought is not repeated while it waits or shows, and empty lines are ignored', () => { const d = box(true); d.say(line('Hm.', { kind: 'thought' })); d.now(0, 100); d.say(line('Hm.', { kind: 'thought' })); d.say(line('  ')); expect(text(d, 9500)).toBeNull(); });
test('letters made of two halves are not cut', () => { const d = box(); d.say(line('🍞'.repeat(40))); for (let ms = 0; ms < 2000; ms += 25) expect(text(d, ms)).not.toMatch(/[\ud800-\udbff]$/); });
test('words of someone who has walked away are not shown, and end when they go', () => {
  const here = new Set(['c1', 'c9']), near = (id: string): boolean => here.has(id), d = box(true);
  d.say(line('hello', { who: 'c9', to: 'c1' })); expect(d.now(0, 100, near)?.line.text).toBe('hello');
  here.delete('c9'); expect(d.now(10, 100, near)).toBeNull();
  d.say(line('still there?', { who: 'c9', to: 'c1' })); d.say(line('Gone already.', { kind: 'thought' })); expect(d.now(20, 100, near)?.line.text).toBe('Gone already.');
});
test('a line of the person followed stays, whoever it was said to', () => { const d = box(true); d.say(line('bye', { to: 'c9' })); expect(d.now(0, 100, () => false)?.line.text).toBe('bye'); });
test('only those awake think aloud, and only while an AI thinks for them', () => {
  expect(aloud({ driver: 'ai', status: 'awake' })).toBe(true);
  for (const c of [{ driver: 'ai', status: 'asleep' }, { driver: 'ai', status: 'collapsed' }, { driver: 'routine', status: 'awake' }, { driver: 'human', status: 'awake' }] as const) expect(aloud(c)).toBe(false);
});
