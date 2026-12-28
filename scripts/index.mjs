import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, lstatSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { validatePlan } from './plan.mjs'
import { validPrograms } from './form.mjs'
import { projectFields } from './fields.mjs'

const repo = 'sparkfi-xyz/sparkfi-projects-test'
const positive = (n) => Number.isSafeInteger(n) && n > 0
const lengths = {
  name: 80,
  plan: 1024,
  programs: 20,
  symbol: 10,
  description: 500,
  risk: 500,
  website: 200,
  telegram: 200,
  twitter: 200,
  category: 32,
  logo: 200,
  whitepaper: 200,
  network: 12,
  launchDate: 10,
}
function validate(p, file) {
  const invalid = () => {
    throw new Error('Invalid public record: ' + file)
  }
  if (
    !p ||
    !Object.hasOwn(p, 'source') ||
    !positive(p.source?.issue) ||
    !/^[a-f0-9]{64}$/.test(p.source.sha256) ||
    Object.keys(p.source).length !== 2
  )
    invalid()
  if (Object.hasOwn(p,'update') && (p.symbol!=='HGENQA' || p.source.issue!==21 ||
    !positive(p.update?.issue) || !/^[a-f0-9]{64}$/.test(p.update.sha256) ||
    Object.keys(p.update).length!==2)) invalid()
  if (!/^[A-Z][A-Z0-9]{1,9}$/.test(p.symbol) || file !== p.symbol + '.json') invalid()
  for (const key of ['name', 'description', 'risk']) if (!p[key]?.trim()) invalid()
  for (const [key, value] of Object.entries(p)) {
    if (key === 'source' || key === 'update') continue
    if (
      !Object.hasOwn(lengths, key) ||
      typeof value !== 'string' ||
      value.length > lengths[key] ||
      /[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value)
    )
      invalid()
    if (value && ['website', 'telegram', 'twitter', 'logo', 'whitepaper'].includes(key)) {
      const url = new URL(value)
      if (url.protocol !== 'https:' || url.password || url.username || /\s/.test(value)) invalid()
    }
  }
  if (Object.hasOwn(p, 'programs') && !validPrograms(p.programs)) invalid()
  if (Object.hasOwn(p, 'plan')) validatePlan(p.plan, p.symbol)
  if (p.network && !['Testnet', 'Mainnet'].includes(p.network)) invalid()
  if (p.launchDate && new Date(p.launchDate).toISOString().slice(0, 10) !== p.launchDate) invalid()
}
function validParticipation(value, deposit) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const keys = Object.keys(value)
  if (!keys.length || keys.some(key => !['powerPackage', 'curve'].includes(key))) return false
  if (Object.hasOwn(value, 'powerPackage') && !['view', 'purchase'].includes(value.powerPackage)) return false
  if (!Object.hasOwn(value, 'curve')) return true
  const curve = value.curve
  return deposit.contract === 'flon.mtoken' && curve &&
    Object.keys(curve).sort().join() === 'id,issuer' &&
    typeof curve.id === 'string' && /^[1-9][0-9]{0,19}$/.test(curve.id) &&
    BigInt(curve.id) <= 18446744073709551615n &&
    typeof curve.issuer === 'string' && /^[a-z1-5.]{1,12}$/.test(curve.issuer)
}
function marketplaceRecord(project, record) {
  if (record === undefined) return { status: 'unlisted' }
  const valid =
    project.network === 'Testnet' &&
    record && Object.keys(record).filter(key => !['participation','packageOffers'].includes(key)).sort().join() === 'assetId,deposit,issuance,source,status' &&
    Object.keys(record.source ?? {}).sort().join() === 'issue,sha256' &&
    record.source.issue === project.source.issue && record.source.sha256 === project.source.sha256 &&
    ['listed', 'unlisted'].includes(record.status) &&
    ['Spark', 'Lightning'].includes(record.issuance) &&
    typeof record.assetId === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(record.assetId) &&
    Object.keys(record.deposit ?? {}).sort().join() === 'contract,sym' &&
    typeof record.deposit.contract === 'string' && /^[.a-z1-5]{1,12}$/.test(record.deposit.contract) &&
    typeof record.deposit.sym === 'string' && /^(0|[1-9]|1[0-8]),[A-Z][A-Z0-9]{1,9}$/.test(record.deposit.sym) &&
    record.deposit.sym.split(',')[1] === project.symbol &&
    (!Object.hasOwn(record, 'participation') || validParticipation(record.participation, record.deposit)) &&
    (!Object.hasOwn(record, 'packageOffers') ||
      (['view','purchase'].includes(record.participation?.powerPackage) && Array.isArray(record.packageOffers) &&
        new Set(record.packageOffers).size === record.packageOffers.length &&
        record.packageOffers.every(id => typeof id === 'string' && /^[1-9][0-9]{0,19}$/.test(id) &&
          BigInt(id) <= 18446744073709551615n)))
  if (!valid) throw new Error('Invalid Marketplace record: ' + project.symbol)
  const {status, issuance, assetId, deposit, participation, packageOffers} = record
  return { status, issuance, assetId, deposit, ...(participation ? {participation} : {}), ...(packageOffers ? {packageOffers} : {}) }
}
export function generate(files, issues, prs, revision, marketplace = {}) {
  for (const file of Object.keys(marketplace)) {
    if (!Object.hasOwn(files, file)) throw new Error('Marketplace record has no project: ' + file)
  }
  const byId = new Map()
  const projects = Object.keys(files)
    .sort()
    .map((file) => {
      const p = files[file]
      validate(p, file)
      if (byId.has(p.source.issue)) throw new Error('Duplicate issue')
      byId.set(p.source.issue, p)
      return { ...p, marketplace: marketplaceRecord(p, marketplace[file]) }
    })
  const reviews = new Map()
  for (const pr of prs) {
    const match = /^review\/issue-([1-9]\d*)-[a-f0-9]{16}$/.exec(pr.head.ref)
    if (
      match &&
      pr.head.repo?.full_name === repo &&
      pr.base.ref === 'main' &&
      positive(pr.number) &&
      pr.user.login === 'github-actions[bot]' &&
      !reviews.has(+match[1])
    )
      reviews.set(+match[1], pr.number)
  }
  const applications = issues
    .filter((i) => i.title.startsWith('[Project]') && !byId.has(i.number))
    .map((i) => {
      const status = projectFields(i, null, i.events, i.editedAt).Status
      const symbol = /^\[Project\] ([A-Z][A-Z0-9]{1,9})$/.exec(i.title.trim())?.[1]
      return {
        issue: i.number,
        status,
        symbol,
        pr: status === 'Approved' ? reviews.get(i.number) : undefined,
      }
    })
  for (const [issue, p] of byId) applications.push({ issue, symbol: p.symbol, status: 'Registered' })
  return { schema: 1, revision, projects, applications: applications.sort((a, b) => b.issue - a.issue) }
}
const gh = (...args) =>
  JSON.parse(execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }))
function applications() {
  const query = `query($endCursor:String){repository(owner:"sparkfi-xyz",name:"sparkfi-projects-test"){
    issues(first:50,after:$endCursor){pageInfo{hasNextPage endCursor} nodes{number title body state createdAt lastEditedAt
    labels(first:100){nodes{name}} assignees(first:1){nodes{login}}
    timelineItems(last:50,itemTypes:[LABELED_EVENT]){nodes{...on LabeledEvent{createdAt label{name}}}}
  }}}}`
  return gh('api', 'graphql', '--paginate', '--slurp', '-f', 'query=' + query)
    .flatMap((page) => page.data.repository.issues.nodes)
    .map((i) => ({
      ...i,
      state: i.state.toLowerCase(),
      created_at: i.createdAt,
      editedAt: i.lastEditedAt,
      labels: i.labels.nodes,
      assignees: i.assignees.nodes,
      events: i.timelineItems.nodes
        .filter((e) => e?.label)
        .map((e) => ({ event: 'labeled', label: e.label, created_at: e.createdAt })),
    }))
}
function loadRecords(directory) {
  const files = {}
  if (existsSync(directory)) {
    if (!lstatSync(directory).isDirectory()) throw new Error('Invalid directory')
    for (const file of readdirSync(directory).filter(f => f.endsWith('.json'))) {
      const path = directory + '/' + file
      if (!lstatSync(path).isFile()) throw new Error('Unexpected link')
      files[file] = JSON.parse(readFileSync(path))
    }
  }
  return files
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = loadRecords('projects')
  const marketplace = loadRecords('marketplace')
  const prs = gh('api', '--paginate', '--slurp', 'repos/' + repo + '/pulls?state=open&per_page=100').flat()
  const revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  console.log(JSON.stringify(generate(files, applications(), prs, revision, marketplace), null, 2))
}
