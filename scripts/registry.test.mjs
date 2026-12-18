import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseIssue, prepare } from './registry.mjs'

const project = {
  name: '示例',
  symbol: 'TEST',
  website: 'https://example.org/',
  description: 'Test only',
  risk: 'Example risk',
}
function fixture(fields = {}, overrides = {}) {
  const data = { ...project, ...fields }
  return {
    number: 12,
    state: 'open',
    title: '[Project] ' + data.symbol,
    body: '\x60\x60\x60json\n' + JSON.stringify(data) + '\n\x60\x60\x60',
    ...overrides,
  }
}
test('records only the public snapshot and source hash', () => {
  const issue = fixture()
  const a = parseIssue(issue)
  assert.equal(a.source.issue, 12)
  assert.match(a.source.sha256, /^[a-f0-9]{64}$/)
  assert.notEqual(a.source.sha256, parseIssue(fixture({ name: 'Other' })).source.sha256)
  assert.equal(parseIssue(fixture({}, { body: issue.body.replaceAll('\n', '\r\n') })).name, '示例')
})
test('rejects invalid sources, paths and unexpected private fields', () => {
  for (const fields of [
    { symbol: '../A' },
    { symbol: 'bad' },
    { contact: 'private' },
    { website: 'javascript:alert(1)' },
    { website: 'https://name:pass@example.org' },
    { risk: '' },
  ])
    assert.throws(() => parseIssue(fixture(fields)))
  for (const overrides of [
    { state: 'closed' },
    { pull_request: {} },
    { title: 'Wrong' },
    { body: 'invalid' },
    { body: fixture().body + '\n' + fixture().body },
  ])
    assert.throws(() => parseIssue(fixture({}, overrides)))
})
test('does not overwrite an existing project or reuse an issue', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'sparkfi-registry-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const saved = prepare(fixture(), dir)
  assert.throws(() => prepare(fixture({ symbol: 'OTHER' }), dir))
  assert.throws(() => prepare(fixture({ name: 'Other' }, { number: 14 }), dir))
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'TEST.json'))), saved)
})

const formBody = `### Project name / 项目名称

SparkFi workflow test

### Symbol / 代币代码

ZZCHECK

### Category / 类别

Infrastructure

### Description / 项目介绍

Isolated workflow verification only.

### Website / 官网

_No response_

### Logo URL / 标志链接

https://example.org/logo.png

### Whitepaper / 白皮书

_No response_

### Risks / 风险披露

Test only. No asset or production listing.

### Confirmation / 确认

- [x] I confirm accuracy and consent to publication / 确认资料真实并同意公开`
test('native GitHub form supports optional links, CRLF and explicit consent', () => {
  const read = (body) => parseIssue(fixture({ symbol: 'ZZCHECK' }, { body }))
  const p = read(formBody.replaceAll('\n', '\r\n'))
  assert.equal(p.website, '')
  assert.equal(p.category, 'Infrastructure')
  assert.equal(p.logo, 'https://example.org/logo.png')
  for (const body of [
    formBody.replace('[x]', '[ ]'),
    formBody.replace('https:', 'javascript:'),
    formBody.replace('Infrastructure', 'invalid'),
    formBody + '\n### Symbol / 代币代码\nZZCHECK',
    formBody + '\n### Secret\nx',
    formBody.replace('ZZCHECK', 'OTHER'),
  ])
    assert.throws(() => read(body))
})

import { projectFields } from './fields.mjs'
test('maps review lifecycle and protects private reviewer decisions', () => {
  const body = formBody.replace(
    '### Risks',
    '### Network / 目标网络\n\nTestnet\n\n### Launch date / 计划上线日期\n\n2027-01-02\n\n### Risks',
  )
  const issue = fixture(
    { symbol: 'ZZCHECK' },
    { body, labels: [], assignees: [], created_at: '2026-12-18T10:00:00Z' },
  )
  const read = (label, edits = {}, record, editedAt) =>
    projectFields(
      { ...issue, labels: label ? [{ name: label }] : [], ...edits },
      record,
      label ? [{ event: 'labeled', label: { name: label }, created_at: '2026-12-19T10:00:00Z' }] : [],
      editedAt,
      { Priority: 'High', 'Risk Level': 'Medium' },
    )
  const data = read()
  assert.equal(data.Status, 'Submitted')
  assert.equal(data.Network, 'Testnet')
  assert.equal(data['Launch Date'], '2027-01-02')
  const removed = read(null, {
    body: body.replace('Testnet', 'Undecided').replace('2027-01-02', '_No response_'),
  })
  assert.equal(removed.Network, null)
  assert.equal(removed['Launch Date'], null)
  assert.equal(data.Priority, undefined)
  assert.equal(data['Risk Level'], undefined)
  assert.equal(read(null, { assignees: [{}] }).Status, 'Reviewing')
  assert.equal(read('approved').Status, 'Approved')
  assert.equal(read('approved')['Review Date'], '2026-12-19')
  assert.equal(read('approved', {}, null, '2026-12-20T10:00:00Z').Status, 'Reviewing')
  assert.equal(read('changes-requested').Status, 'Changes Requested')
  assert.equal(read('rejected', { state: 'closed' }).Status, 'Rejected')
  assert.equal(read(null, { state: 'closed' }).Status, 'Closed')
  const record = parseIssue(issue)
  const stored = read(null, { state: 'closed', body: 'changed' }, record)
  assert.equal(stored.Status, 'Registered')
  assert.equal(stored.Symbol, 'ZZCHECK')
  assert.equal(stored.Version, record.source.sha256.slice(0, 12))
  assert.throws(() => parseIssue({ ...issue, body: body.replace('2027-01-02', '2027-02-29') }))
  assert.throws(() => parseIssue({ ...issue, body: body.replace('Testnet', 'fake') }))
})
