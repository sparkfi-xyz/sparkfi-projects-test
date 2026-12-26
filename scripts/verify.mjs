import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, existsSync, cpSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { prepare, prepareProfileUpdate } from './registry.mjs'
import assert from 'node:assert/strict'

const [number, sha] = process.argv.slice(2)
assert.match(number, /^[1-9]\d*$/)
assert.match(sha, /^[a-f0-9]{40}$/)
const api = (path) =>
  JSON.parse(execFileSync('gh', ['api', 'repos/sparkfi-xyz/sparkfi-projects-test/' + path], { encoding: 'utf8' }))
const pr = api('pulls/' + number)
assert.equal(pr.state, 'open')
assert.equal(pr.base.ref, 'main')
assert.equal(pr.head.sha, sha)
assert.equal(pr.changed_files, 1)
const [file] = api('pulls/' + number + '/files')
assert.ok(['added','modified'].includes(file.status))
assert.match(file.filename, /^projects\/[A-Z][A-Z0-9]{1,9}\.json$/)
const blob = api('git/blobs/' + file.sha)
assert.ok(blob.size < 32768)
const raw = Buffer.from(blob.content, 'base64').toString('utf8')
const candidate=JSON.parse(raw)
const updating=file.status==='modified'
const issue=updating ? candidate.update?.issue : candidate.source.issue
assert.ok(Number.isSafeInteger(issue) && issue > 0)
const dir = mkdtempSync(join(tmpdir(), 'registry-review-'))
try {
  if (existsSync('projects')) cpSync('projects', dir, { recursive: true })
  const project = (updating ? prepareProfileUpdate : prepare)(api('issues/' + issue), dir)
  const expected = readFileSync(join(dir, project.symbol + '.json'), 'utf8')
  assert.equal(file.filename, 'projects/' + project.symbol + '.json')
  if (raw !== expected) throw new Error('Stale or altered snapshot. Review the current issue again.')
  console.log('Verified issue', issue, project.symbol)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
