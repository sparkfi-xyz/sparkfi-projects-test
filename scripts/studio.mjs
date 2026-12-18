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
async function refreshFeedback(i) {
  assert(bot(i))
  let feedback
  // Association badges can show "CONTRIBUTOR" for organization admins.
  // Only accept explicit comments from reviewers with current write access.
  if (editable(i) || label(i, 'rejected')) {
    const comments = await api('/' + i.number + '/comments?per_page=100')
    for (const comment of comments.reverse()) {
      if (!comment.body.startsWith('Studio:') || comment.user?.type !== 'User') continue
      const login = encodeURIComponent(comment.user.login)
      const access = await request(
        'https://api.github.com/repos/' + repo + '/collaborators/' + login + '/permission',
        env.GH_TOKEN,
      )
      if (['admin', 'maintain', 'write'].includes(access.permission)) {
        feedback = comment
        break
      }
    }
  }
  await service({
    op: 'feedback',
    issue: i.number,
    text: feedback?.body.slice(7).trim().slice(0, 1500) || '',
    editable: editable(i),
    hash: hash(i.body),
  })
}
if (env.ISSUE) {
  assert(/^[1-9]\d*$/.test(env.ISSUE))
  await refreshFeedback(await api('/' + env.ISSUE))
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
  if (env.GITHUB_EVENT_NAME !== 'schedule') {
    for (const i of await api('?state=open&labels=changes-requested&per_page=100')) {
      if (bot(i)) await refreshFeedback(i)
    }
  }
}
