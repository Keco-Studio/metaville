import { expect, test } from 'vitest';
import { asTold } from '../src/index';
test('what somebody wants is told about them, not by them', () => {
  expect(asTold('Convince a neighbour to teach me a second trade')).toBe('convince a neighbour to teach them a second trade'); expect(asTold('Build my own home by myself')).toBe('build their own home by themselves'); expect(asTold("Win Isolde's respect")).toBe("win Isolde's respect"); expect(asTold('Mine stone for my own house')).toBe('mine stone for their own house'); expect(asTold('Work in the mine with my friends')).toBe('work in the mine with their friends'); expect(asTold('Know some meadow')).toBe('know some meadow');
});
