import type { ClientMessage } from '@metaville/shared';
import { expect, test } from 'vitest';
import { Drive } from '../src/drive';

test('the latest held key wins and stopping clears every held direction', () => {
  const sent: ClientMessage[] = [], drive = new Drive(m => sent.push(m));
  drive.key('KeyW', true);
  drive.key('KeyD', true);
  drive.key('KeyW', true);
  drive.heartbeat();
  drive.key('KeyD', false);
  drive.stop();
  drive.heartbeat();
  expect(sent).toEqual(['up', 'right', 'right', 'up', null].map(dir => ({ t: 'walk', dir })));
});

test('tapping a tile cancels held directions and plans a single move', () => {
  const sent: ClientMessage[] = [], drive = new Drive(m => sent.push(m));
  drive.pad('down');
  drive.tap({ x: 10, y: 15 });
  drive.heartbeat();
  expect(sent).toEqual([
    { t: 'walk', dir: 'down' }, { t: 'walk', dir: null },
    { t: 'act', action: { type: 'move', to: { x: 10, y: 15 } } },
  ]);
});
