import test from 'node:test'
import assert from 'node:assert/strict'
import { validPrograms } from './form.mjs'
test('platform requests allow independent or combined programs in canonical order', () => {
  for (const value of ['fixed','genesis','mining','fixed,genesis','fixed,mining','genesis,mining','fixed,genesis,mining'])
    assert.equal(validPrograms(value), true)
  for (const value of ['',null,'fixed,fixed','mining,genesis','truedex','issue','fixed,foo'])
    assert.equal(validPrograms(value), false)
})
