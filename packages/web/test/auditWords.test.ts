import { expect, test } from 'vitest';
import { auditWords } from '../src/auditWords';

const found = [{ id: 'x', principle: 'labor', question: 'Can it?', evidence: 'it did' }];
test('an audit that did not run never reads like a clean one', () => {
  expect(auditWords({ tried: 24, skipped: 0, findings: [] })).toEqual(['24 silly things tried in a copy of the town, and none of them worked']);
  expect(auditWords({ tried: 0, skipped: 24, findings: [] })).toEqual(['Audit incomplete: 0 of 24 checks ran']);
  expect(auditWords({ tried: 20, skipped: 4, findings: [] })).toEqual(['Audit incomplete: 20 of 24 checks ran, and none of those worked']);
  expect(auditWords({ tried: 20, skipped: 4, findings: found })).toEqual(['Audit incomplete: 20 of 24 checks ran, and 1 of those worked', 'Can it? Yes: it did (labor).']);
  expect(auditWords({ tried: 23, skipped: 1, findings: [], missed: ['x: nobody to try it with'] })).toEqual(['Audit incomplete: 23 of 24 checks ran, and none of those worked', 'Not tried: x: nobody to try it with']);
  expect(auditWords({ tried: 0, skipped: 0, findings: [], failed: true })).toEqual(['Audit failed: the checks stopped before they had an answer']);
});
