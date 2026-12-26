import { validatePlan } from './plan.mjs'
import { parseForm } from './form.mjs'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

function requireValid(value, message) {
  if (!value) throw new Error(message)
}

export function parseIssue(issue) {
  requireValid(issue.state === 'open' && !issue.pull_request, 'Expected an open issue')
  requireValid(Number.isSafeInteger(issue.number) && issue.number > 0, 'Invalid issue number')
  const blocks = [...issue.body.matchAll(/^```json[ \t]*\r?\n([\s\S]*?)^```[ \t]*\r?$/gm)]
  const form = issue.body.trimStart().startsWith('### ')
  const limits = { name: 80, symbol: 10, description: 500, website: 200, risk: 500 }
  let data
  if (form) {
    requireValid(!blocks.length, 'Ambiguous form')
    // Strip only the exact public Studio receipt footer. Hash the entire original snapshot below.
    data = parseForm(
      issue.body.replace(
        /\r?\n\r?\nSubmitted via SparkFi Studio · [0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12} · v[1-9]\d*$/,
        '',
      ),
    )
    if (Object.hasOwn(data, 'plan')) {
      validatePlan(data.plan, data.symbol)
      limits.plan = 1024
    }
    if (Object.hasOwn(data, 'programs')) limits.programs = 20
    if (Object.hasOwn(data, 'network')) limits.network = 12
    if (Object.hasOwn(data, 'launchDate')) limits.launchDate = 10
    Object.assign(limits, { category: 32, logo: 200, whitepaper: 200 })
  } else {
    requireValid(blocks.length === 1, 'Expected exactly one JSON block')
    data = JSON.parse(blocks[0][1])
  }
  requireValid(
    data && Object.keys(data).sort().join() === Object.keys(limits).sort().join(),
    'Unexpected or missing fields',
  )
  const project = {}
  for (const [key, limit] of Object.entries(limits)) {
    const val = data[key]
    requireValid(
      typeof val === 'string' &&
        val.trim().length <= limit &&
        (['website', 'logo', 'whitepaper', 'network', 'launchDate'].includes(key) || val.trim()),
      'Invalid ' + key,
    )
    requireValid(
      !/[\x00-\x09\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(val),
      'Invalid characters in ' + key,
    )
    project[key] = val.trim()
  }
  requireValid(/^[A-Z][A-Z0-9]{1,9}$/.test(project.symbol), 'Invalid symbol')
  requireValid(issue.title.trim() === '[Project] ' + project.symbol, 'Issue title must match symbol')
  for (const link of [project.website, project.logo, project.whitepaper].filter(Boolean)) {
    requireValid(URL.canParse(link) && !/\s/.test(link), 'Invalid website')
    const url = new URL(link)
    requireValid(url.protocol === 'https:' && !url.username && !url.password, 'Expected a public HTTPS URL')
  }
  const digest = createHash('sha256').update(issue.body).digest('hex')
  return { ...project, source: { issue: issue.number, sha256: digest } }
}

export function prepareProfileUpdate(issue, directory) {
  requireValid(issue.state === 'open' && !issue.pull_request && Number.isSafeInteger(issue.number) &&
    issue.number > 0 && issue.user?.login === 'sparkfiops' && issue.title === '[Profile Update] HGENQA' &&
    issue.labels?.some(label => label.name === 'approved') &&
    !issue.labels.some(label => ['changes-requested','rejected'].includes(label.name)), 'Expected an approved Studio profile update')
  const data=JSON.parse(issue.body)
  const limits={name:80,description:500,risk:500,launchDate:10,category:32,website:200,whitepaper:200,logo:200}
  const fields=Object.keys(limits)
  const keys=Object.keys(data).sort().join()
  requireValid((keys==='base,description,name,request,symbol' ||
    keys===['base','request','symbol',...fields].sort().join()) &&
    data.symbol==='HGENQA' && /^[a-f0-9-]{36}$/.test(data.request), 'Unexpected profile fields')
  const changes={}
  for(const key of fields.filter(key=>Object.hasOwn(data,key))){
    const value=data[key]
    requireValid(typeof value==='string' && value.length<=limits[key] && value===value.trim() &&
      (!['name','description','risk'].includes(key) || value.length>0) &&
      !/[\x00-\x1f\x7f\u2028-\u202e\u2066-\u2069@<>`]/u.test(value),'Invalid '+key)
    if(key==='category')requireValid(['DeFi','Infrastructure','AI','Gaming','Social','NFT','Other'].includes(value),'Invalid category')
    if(key==='launchDate' && value)
      requireValid(/^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
        new Date(value).toISOString().slice(0,10)===value,'Invalid launch date')
    if(['website','whitepaper','logo'].includes(key) && value){
      requireValid(URL.canParse(value) && !/\s/.test(value),'Invalid '+key)
      const url=new URL(value)
      requireValid(url.protocol==='https:' && !url.username && !url.password,'Invalid '+key)
    }
    changes[key]=value
  }
  const file=join(directory,'HGENQA.json')
  const prior=JSON.parse(readFileSync(file,'utf8'))
  const base=prior.update?.sha256 ?? prior.source?.sha256
  requireValid(prior.source?.issue===21 && prior.network==='Testnet' && prior.symbol==='HGENQA' &&
    /^[a-f0-9]{64}$/.test(base) && base===data.base, 'Stale or unrelated profile update')
  requireValid(Object.entries(changes).some(([key,value])=>value!==(prior[key]??'')),'Profile has not changed')
  const project={...prior,...changes,
    update:{issue:issue.number,sha256:createHash('sha256').update(issue.body).digest('hex')}}
  writeFileSync(file,JSON.stringify(project,null,2)+'\n')
  return project
}

export function prepare(issue, directory) {
  const project = parseIssue(issue)
  mkdirSync(directory, { recursive: true })
  for (const name of readdirSync(directory).filter((name) => name.endsWith('.json'))) {
    const prior = JSON.parse(readFileSync(join(directory, name), 'utf8'))
    requireValid(prior.source.issue !== issue.number, 'This issue is already registered')
    requireValid(prior.symbol !== project.symbol, 'This symbol is already registered')
  }
  const file = join(directory, project.symbol + '.json')
  writeFileSync(file, JSON.stringify(project, null, 2) + '\n', { flag: 'wx' })
  return project
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const issue = JSON.parse(readFileSync(0, 'utf8'))
  const project = issue.title.startsWith('[Profile Update]')
    ? prepareProfileUpdate(issue,'projects') : prepare(issue, 'projects')
  console.log(project.symbol)
}
