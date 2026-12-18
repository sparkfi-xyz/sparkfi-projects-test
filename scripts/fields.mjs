import { parseIssue } from './registry.mjs'

export function projectFields(issue, record, events, editedAt, current = {}) {
  let parsed
  try {
    parsed = parseIssue({ ...issue, state: 'open' })
  } catch {
    /* needs changes */
  }
  const data = record || parsed
  const labels = new Set(issue.labels.map((l) => l.name))
  const decision = events
    .filter(
      (e) =>
        e.event === 'labeled' &&
        labels.has(e.label.name) &&
        ['approved', 'changes-requested', 'rejected'].includes(e.label.name),
    )
    .at(-1)
  const stale = editedAt && (!decision || editedAt >= decision.created_at)
  let status = 'Submitted'
  if (record) status = 'Registered'
  else if (labels.has('rejected')) status = 'Rejected'
  else if (issue.state === 'closed') status = 'Closed'
  else if (!parsed || labels.has('changes-requested')) status = 'Changes Requested'
  else if (labels.has('approved') && !stale) status = 'Approved'
  else if (issue.assignees.length || labels.has('approved')) status = 'Reviewing'
  const out = {
    Status: status,
    'Apply Date': issue.created_at.slice(0, 10),
    'Review Date': record
      ? current['Review Date'] || decision?.created_at.slice(0, 10)
      : decision && (!stale || status === 'Rejected')
        ? decision.created_at.slice(0, 10)
        : null,
    Symbol: data?.symbol ?? null,
    Category: data ? data.category || 'Other' : null,
    Version: data?.source.sha256.slice(0, 12) ?? null,
  }
  if (!current.Priority) out.Priority = 'Normal'
  if (data && Object.hasOwn(data, 'network')) out.Network = data.network || null
  if (data && Object.hasOwn(data, 'launchDate')) out['Launch Date'] = data.launchDate || null
  return out
}
