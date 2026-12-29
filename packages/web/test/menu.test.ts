import { expect, test, vi } from 'vitest';
vi.mock('../src/menu.css', () => ({}));
test('the numbers that may be taken are named shortly', async () => { const { numbers } = await import('../src/menu'); expect([numbers([2, 3, 4]), numbers([2, 3]), numbers([2, 4, 6]), numbers([3])]).toEqual(['2 to 4', '2 or 3', '2, 4 or 6', 'only 3']); });
