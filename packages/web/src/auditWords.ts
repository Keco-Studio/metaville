export type AuditSeen = { tried: number; skipped: number; findings: { id: string; principle: string; question: string; evidence: string }[]; failed?: boolean; /** Which checks could not be tried, and why. Older records do not say. */ missed?: string[] };

/** What one morning's checks showed, for the owner. Checks that did not run are never passed off as a clean result. */
export function auditWords({ tried, skipped, findings, failed, missed = [] }: AuditSeen): string[] {
  const n = findings.length, worked = n === 0 ? `none of ${skipped > 0 ? 'those' : 'them'} worked` : skipped > 0 ? `${n} of those worked` : `${n} worked`;
  const first = failed ? 'Audit failed: the checks stopped before they had an answer'
    : skipped > 0 ? `Audit incomplete: ${tried} of ${tried + skipped} checks ran${tried > 0 ? `, and ${worked}` : ''}`
      : `${tried} silly things tried in a copy of the town, and ${worked}`;
  return [first, ...findings.map(f => `${f.question} Yes: ${f.evidence} (${f.principle}).`), ...missed.map(m => `Not tried: ${m}`)];
}
