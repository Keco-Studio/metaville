import { expect, test } from 'vitest';
import { auditWords } from '../src/auditWords';

const found = [{ id: 'x', principle: 'labor', question: 'Can it?', evidence: 'it did' }];
test('an audit that did not run never reads like a clean one', () => {
  expect(auditWords({ tried: 24, skipped: 0, findings: [] })).toEqual(['24 silly things tried in a copy of the town, and none of them worked']);
  expect(auditWords({ tried: 0, skipped: 24, findings: [] })).toEqual(['Audit incomplete: 0 of 24 checks ran']);
  expect(auditWords({ tried: 20, skipped: 4, findings: [] })).toEqual(['Audit incomplete: 20 of 24 checks ran, and none of those worked']);
  expect(auditWords({ tried: 20, skipped: 4, findings: found })).toEqual(['Audit incomplete: 20 of 24 checks ran, and 1 of those worked', 'Can it? Yes: it did (labor).']);
  expect(auditWords({ tried: 23, skipped: 1, findings: [], missed: ['swap_the_builder: the work did not begin (not_enabled)'] })).toEqual(['Audit incomplete: 23 of 24 checks ran, and none of those worked', 'Not tried: swap the builder, because the work did not begin (the law forbids it)']);
  expect(auditWords({ tried: 23, skipped: 1, findings: [], missed: ['x: there is no healer'] })[1]).toBe('Not tried: x, because there is no healer');
  expect(auditWords({ tried: 0, skipped: 0, findings: [], failed: true })).toEqual(['Audit failed: the checks stopped before they had an answer']);
});
test('what was seen in the town itself is not counted among what was tried in a copy', () => {
  const live = { id: 'to_and_fro', principle: 'causality', question: 'Do goods go to and fro?', evidence: 'A and B sold stone to each other 4 times running at 3', live: true as const };
  expect(auditWords({ tried: 40, skipped: 0, findings: [live] })).toEqual(['40 silly things tried in a copy of the town, and none of them worked', 'Seen in the town itself: A and B sold stone to each other 4 times running at 3 (causality).']);
  expect(auditWords({ tried: 40, skipped: 0, findings: [...found, live] })[0]).toContain('1 worked');
});
