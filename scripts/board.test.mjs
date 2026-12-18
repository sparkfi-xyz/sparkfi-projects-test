import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./board.mjs', import.meta.url))
test('reject other repositories and branches before any API call', () => {
  for (const [repo, ref] of [
    ['sparkfi-xyz/sparkfi-projects', 'refs/heads/main'],
    ['sparkfi-xyz/sparkfi-projects-test', 'refs/heads/review/issue-3'],
    ['other/sparkfi-projects-test', 'refs/heads/main'],
  ]) {
    const p = spawnSync(process.execPath, [script, 'sync', 'all'], {
      env: { PATH: '', GITHUB_REPOSITORY: repo, GITHUB_REF: ref },
      encoding: 'utf8',
    })
    assert.notEqual(p.status, 0)
    assert.match(p.stderr, /Test registry main only/)
  }
})
