import { expect, test } from 'vitest';
import { applyTick, audit } from '../src/index';
import { marketWorld } from './helpers';

const talk = (text: string) => ({ type: 'talk' as const, targetId: 'c2', text });
test('what the owner takes back is not thought, not planned and not said any more, and nothing else changes', () => {
  const s = marketWorld(); for (const c of Object.values(s.characters)) c.driver = 'human'; const a = s.characters.c1!; a.pos = { ...s.characters.c2!.pos };
  applyTick(s, [{ kind: 'plan', characterId: 'c1', actions: [talk('Rude'), talk('Kind'), talk('Rude')], thought: 'Rude' }]); expect(a.current).not.toBeNull(); expect(a.thought).toBe('Rude');
  s.laws.l1 = { id: 'l1', title: 'x', reason: 'x', prediction: 'x', changes: [], announced: [], major: false, announcedTick: 0, effectTick: 99_999, delayed: false, petitions: [{ by: 'c1', stance: 'for', text: 'Rude', tick: 1 }, { by: 'c2', stance: 'for', text: 'Rude', tick: 1 }] };
  const events = applyTick(s, [{ kind: 'hush', characterId: 'c1', text: 'Rude' }, { kind: 'hush', characterId: 'nobody', text: 'Rude' }]); for (let i = 0; i < 100; i++) events.push(...applyTick(s, []));
  expect(a.thought).toBe(''); expect(events.filter(e => e.type === 'talked').map(e => e.data.text)).toEqual(['Kind']); expect(s.laws.l1.petitions.map(p => p.by)).toEqual(['c2']); expect(audit(s)).toEqual([]);
});
