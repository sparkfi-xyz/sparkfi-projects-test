import { appendFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { parseIssue } from './registry.mjs'
import assert from 'node:assert/strict'
const env = process.env
const repo = 'sparkfi-xyz/sparkfi-projects-test'
assert.equal(env.GITHUB_REPOSITORY, repo)
assert.equal(env.GITHUB_REF, 'refs/heads/main')
const origin = 'https://test.sparkfi.xyz/studio-api/worker'
const authUrl = new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL)
authUrl.searchParams.set('audience', origin)
async function request(url, token, method = 'GET', data) {
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
      'User-Agent': 'SparkFi-Studio',
    },
    body: JSON.stringify(data),
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  })
  if (!res.ok) throw Error('Request failed for ' + new URL(url).hostname + ' HTTP ' + res.status)
  return res.status === 204 ? null : res.json()
}
const jwt = (await request(authUrl, env.ACTIONS_ID_TOKEN_REQUEST_TOKEN)).value
const claims = JSON.parse(Buffer.from(jwt.split(".")[1],"base64url"))
console.log("Studio identity",claims.repository_id,claims.sub,claims.workflow_ref,claims.event_name,claims.aud)
const service = (data) => request(origin, jwt, 'POST', data)
const api = (path, method, data) =>
  request('https://api.github.com/repos/' + repo + '/issues' + path, env.GH_TOKEN, method, data)
const hash = (v) => createHash('sha256').update(v).digest('hex')
const bot = (i) => i.user.login === 'github-actions[bot]' && !i.pull_request
const label = (i, name) => i.labels.some((l) => l.name === name)
const editable = (i) =>
  i.state === 'open' && label(i, 'changes-requested') && !label(i, 'approved') && !label(i, 'rejected')
async function receive(row) {
  const title = '[Project] ' + row.symbol
  const body = row.body
  const p = parseIssue({ state: 'open', number: 1, title, body })
  assert.equal(p.symbol, row.symbol)
  let issue
  if (!row.issue) {
    // A previous create may have succeeded before its receipt reached Studio.
    for (let page = 1; !issue; page++) {
      const list = await api('?state=all&creator=github-actions%5Bbot%5D&per_page=100&page=' + page)
      issue = list.find((i) => bot(i) && i.title === title && i.body === body)
      if (list.length < 100) break
    }
    if (!issue) issue = await api('', 'POST', { title, body })
  } else {
    assert(Number.isSafeInteger(row.issue))
    issue = await api('/' + row.issue)
    assert(bot(issue) && issue.title === title)
    if (issue.body !== body) {
      assert(
        editable(issue) && hash(issue.body) === row.lastBody && !existsSync('projects/' + p.symbol + '.json'),
      )
      issue = await api('/' + row.issue, 'PATCH', { body })
    }
    if (editable(issue)) await api('/' + issue.number + '/labels/changes-requested', 'DELETE')
  }
  assert(bot(issue) && issue.body === body && issue.title === title)
  await service({ op: 'ack', id: row.id, version: row.version, issue: issue.number })
  console.log('Verified Studio submission #' + issue.number + ' v' + row.version)
}
if (env.ISSUE) {
  assert(/^[1-9]\d*$/.test(env.ISSUE))
  const i = await api('/' + env.ISSUE)
  assert(bot(i))
  const comments = await api('/' + i.number + '/comments?per_page=100')
  const feedback = comments
    .filter(
      (c) =>
        ['OWNER', 'MEMBER', 'COLLABORATOR'].includes(c.author_association) && c.body.startsWith('Studio:'),
    )
    .at(-1)
  await service({
    op: 'feedback',
    issue: i.number,
    text: feedback?.body.slice(7).trim().slice(0, 1500) || '',
    editable: editable(i),
    hash: hash(i.body),
  })
} else {
  const list = await service({ op: 'list' })
  let failed = false
  for (const row of list) {
    try {
      await receive(row)
    } catch (e) {
      console.error(
        'Studio sync failed',
        e.message.startsWith('Request failed') ? e.message : 'record mismatch',
      )
      failed = true
    }
  }
  if (list.length) appendFileSync(env.GITHUB_OUTPUT, 'changed=true\n')
  if (failed) process.exitCode = 1
}
