import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validatePlan } from './plan.mjs'
const p = {
  total: '2100000000',
  sale: '420000000',
  rewards: '1470000000',
  team: '210000000',
  opens: '2035-01-02T03:04Z',
  closes: '2035-01-03T03:04Z',
  floor: '2',
  minRaise: '1000',
  cap: '100',
  voucher: 'VABC',
  burn: '80',
  interval: '60',
  emission: '101',
  periods: '100',
  stages: '3',
  cliff: '12',
  months: '36',
}
export const examplePlan = JSON.stringify(p)
test('integer emission schedule accounts for remaining budget', () => {
  const r = validatePlan(examplePlan, 'ABC')
  assert.deepEqual(
    r.schedule.map((s) => s.rate),
    ['101', '50', '25'],
  )
  assert.equal(r.remaining, '1469982400')
})
test('reject unsafe schedules, over-allocation, altered burn, ambiguous and hidden inputs', () => {
  for (const bad of [
    { team: '210000001' },
    { total: '2100000001', team: '210000001' },
    { burn: '79' },
    { months: '0' },
    { emission: '999999999' },
    { floor: '1e2' },
    { voucher: 'ABC' },
    { opens: p.closes },
    { closes: '2035-02-31T02:00Z' },
    { cap: '420000001' },
    { stages: '8' },
    { hidden: '' },
  ])
    assert.throws(() => validatePlan(JSON.stringify({ ...p, ...bad }), 'ABC'))
})
