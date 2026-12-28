import type { ActionError } from '@metaville/shared';

export type AuditSeen = { tried: number; skipped: number; findings: { id: string; principle: string; question: string; evidence: string; live?: true }[]; failed?: boolean; /** Which checks could not be tried, and why. Older records do not say. */ missed?: string[] };

const WHY: Record<ActionError, string> = {
  not_enabled: 'the law forbids it', not_allowed: 'it was not allowed', unreachable: 'there was no way there', bad_target: 'there was nothing to do it to', no_item: 'something was missing',
  no_coins: 'there were not enough coins', no_tool: 'there was no tool', empty: 'nothing was left', asleep: 'somebody was asleep', invalid: 'it made no sense', blocks_way: 'it would block the way', no_reason: 'nothing called for it', busy: 'somebody was at work there', planned: 'that ground is set aside for something else', closed: 'nobody was there to sell it',
};
/** The record keeps the short names; the owner reads words. */
const missing = (m: string): string => { const at = m.indexOf(': '); return at < 0 ? m.replaceAll('_', ' ') : `${m.slice(0, at).replaceAll('_', ' ')}, because ${m.slice(at + 2).replace(/\((\w+)\)$/, (all, k: string) => (k in WHY ? `(${WHY[k as ActionError]})` : all))}`; };

/** What one morning's checks showed, for the owner. Checks that did not run are never passed off as a clean result. */
export function auditWords({ tried, skipped, findings, failed, missed = [] }: AuditSeen): string[] {
  const n = findings.filter(f => !f.live).length, worked = n === 0 ? `none of ${skipped > 0 ? 'those' : 'them'} worked` : skipped > 0 ? `${n} of those worked` : `${n} worked`;
  const first = failed ? 'Audit failed: the checks stopped before they had an answer'
    : skipped > 0 ? `Audit incomplete: ${tried} of ${tried + skipped} checks ran${tried > 0 ? `, and ${worked}` : ''}`
      : `${tried} silly things tried in a copy of the town, and ${worked}`;
  return [first, ...findings.map(f => (f.live ? `Seen in the town itself: ${f.evidence} (${f.principle}).` : `${f.question} Yes: ${f.evidence} (${f.principle}).`)), ...missed.map(m => `Not tried: ${missing(m)}`)];
}
