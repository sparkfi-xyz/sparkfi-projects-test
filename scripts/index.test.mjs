import test from 'node:test'
import assert from 'node:assert/strict'
import { generate } from './index.mjs'
const p = {
  symbol: 'ST',
  name: 'Sample',
  description: 'Sample',
  website: '',
  risk: 'Example',
  source: { issue: 1, sha256: 'f'.repeat(64) },
}
const issue = {
  number: 1,
  title: '[Project] ST',
  state: 'open',
  assignees: [],
  labels: [],
  events: [],
  created_at: '2026-01-01',
  body: 'private text',
}
test('only merged records grant registration, untrusted text is omitted', () => {
  const pending = generate({}, [issue], [], 'a')
  assert.equal(pending.projects.length, 0)
  assert.equal(pending.applications[0].status, 'Changes Requested')
  assert.ok(!JSON.stringify(pending).includes(issue.body))
  const approved = generate({ 'ST.json': p }, [{ ...issue, state: 'closed' }], [], 'a')
  assert.equal(approved.applications[0].status, 'Registered')
  assert.deepEqual(approved.projects, [{...p, marketplace: {status: 'unlisted'}}])
})
test('invalid links, extra fields, mismatched paths and duplicate sources block publication', () => {
  for (const data of [
    { website: 'javascript:alert(1)' },
    { symbol: 'OTHER' },
    { contact: 'x' },
    { source: { ...p.source, email: 'x' } },
  ])
    assert.throws(() => generate({ 'ST.json': { ...p, ...data } }, [], [], 'a'))
  assert.throws(() => generate({ 'ST.json': p, 'XY.json': { ...p, symbol: 'XY' } }, [], [], 'a'))
})

test('Marketplace approval is separate from project registration and matches the reviewed snapshot', () => {
  const project = {...p, network:'Testnet'}
  const files = {'ST.json':project}
  const listing = {status:'listed', issuance:'Spark', assetId:'btknrt-test', source:p.source,
    deposit:{contract:'flon.mtoken',sym:'0,ST'}}
  const result = generate(files, [], [], 'a', {'ST.json':listing})
  assert.deepEqual(result.projects[0].marketplace, {status:'listed', issuance:'Spark', assetId:'btknrt-test',
    deposit:{contract:'flon.mtoken',sym:'0,ST'}})
  assert.equal(generate(files, [], [], 'a', {'ST.json':{...listing,status:'unlisted'}}).projects[0].marketplace.status,'unlisted')
  assert.throws(()=>generate({}, [], [], 'a', {'ST.json':listing}),/no project/)
  for (const bad of [
    {...listing, source:{...p.source,sha256:'a'.repeat(64)}},
    {...listing, status:true},
    {...listing, deposit:{...listing.deposit,sym:'0,OTHER'}},
  ]) assert.throws(()=>generate(files, [], [], 'a', {'ST.json':bad}),/Invalid Marketplace record/)
  assert.throws(()=>generate({'ST.json':{...project,marketplace:listing}}, [], [], 'a'),/Invalid public record/)
})

test('the reviewed participation projection is independent of TrueDEX and excludes private data', () => {
  const files = {'ST.json': {...p, network:'Testnet'}}
  const listing = {status:'listed', issuance:'Spark', assetId:'btknrt-test', source:p.source,
    deposit:{contract:'flon.mtoken',sym:'0,ST'}}
  const index = record => generate(files,[],[],'a',{'ST.json':record}).projects[0].marketplace
  const participation = {powerPackage:'purchase',curve:{id:'610061541',issuer:'tesla'}}
  assert.deepEqual(index({...listing,participation}).participation,participation)
  assert.deepEqual(index({...listing,status:'unlisted',participation}).participation,participation)
  assert.equal(index(listing).participation,undefined)
  assert.deepEqual(index({...listing,participation,packageOffers:['7','8']}).packageOffers,['7','8'])
  for (const packageOffers of [['7','7'],[7],['0'],['18446744073709551616']]) {
    assert.throws(() => index({...listing,participation,packageOffers}),/Invalid Marketplace record/)
  }
  assert.throws(() => index({...listing,packageOffers:['7']}),/Invalid Marketplace record/)
  for (const bad of [
    {powerPackage:'open'},
    {powerPackage:'view',invite:'PRIVATE'},
    {curve:{id:'18446744073709551616',issuer:'tesla'}},
    {curve:{id:'610061541',issuer:'tesla',url:'https://example.com'}},
  ]) assert.throws(() => index({...listing,participation:bad}),/Invalid Marketplace record/)
})
