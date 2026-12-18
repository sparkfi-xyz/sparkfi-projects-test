import { execFileSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { projectFields } from './fields.mjs'
import { existsSync, readFileSync, readdirSync } from 'node:fs'

// Avoid dumping gh stdout (including private field values) on subprocess errors.
function execute(args, input) {
  try {
    return JSON.parse(
      execFileSync('gh', args, {
        input,
        encoding: 'utf8',
        maxBuffer: 16 * 1024 * 1024,
        stdio: ['pipe', 'pipe', 'pipe'],
      }),
    )
  } catch (error) {
    const message = String(error.stderr || '')
    const kind = message.match(
      /HTTP [0-9]{3}|Resource not accessible|Bad credentials|Could not resolve|rate limit|Field '[a-zA-Z]+' doesn't exist/,
    )?.[0]
    throw new Error('GitHub API request failed: ' + (kind || 'check permissions and schema'))
  }
}

const org = 'sparkfi-xyz'
const repo = org + '/sparkfi-projects-test'
const title = 'SparkFi Project Registry Test'
if (process.env.GITHUB_REPOSITORY !== repo || process.env.GITHUB_REF !== 'refs/heads/main')
  throw new Error('Test registry main only')
const gh = (...args) => execute(args)
function graphql(query, variables = {}) {
  const result = execute(['api', 'graphql', '--input', '-'], JSON.stringify({ query, variables }))
  if (result.errors) throw new Error('GraphQL operation failed')
  return result.data
}
function mutate(name, input, selection = 'clientMutationId') {
  const type = name[0].toUpperCase() + name.slice(1) + 'Input'
  return graphql('mutation($input:' + type + '!){' + name + '(input:$input){' + selection + '}}', { input })[
    name
  ]
}
const mode = process.argv[2]
if (!['setup', 'sync'].includes(mode)) throw new Error('Use setup or sync')
const target = graphql('{organization(login:"sparkfi-xyz"){projectV2(number:2){id title closed public}}}')
  .organization.projectV2
if (!target || target.title !== title || target.closed || target.public)
  throw new Error('Expected private test registry #2')
const projectId = target.id
function details() {
  return graphql(
    `
      query ($id: ID!) {
        node(id: $id) {
          ... on ProjectV2 {
            url
            public
            views(first: 40) {
              nodes {
                name
                layout
              }
            }
            fields(first: 70) {
              nodes {
                ... on ProjectV2FieldCommon {
                  id
                  name
                  dataType
                }
                ... on ProjectV2SingleSelectField {
                  options {
                    id
                    name
                    color
                    description
                  }
                }
              }
            }
          }
        }
      }
    `,
    { id: projectId },
  ).node
}
let board = details()
if (board.url !== 'https://github.com/orgs/sparkfi-xyz/projects/2' || board.public) throw new Error('Expected private registry board')
if (mode === 'setup') console.log(board.url)
const statuses = [
  'Submitted',
  'Reviewing',
  'Changes Requested',
  'Approved',
  'Registered',
  'Rejected',
  'Closed',
]
const definitions = {
  Status: statuses,
  Symbol: 'TEXT',
  Category: ['DeFi', 'Infrastructure', 'AI', 'Gaming', 'Social', 'NFT', 'Other'],
  Priority: ['High', 'Normal', 'Low'],
  'Risk Level': ['Low', 'Medium', 'High'],
  'Apply Date': 'DATE',
  'Review Date': 'DATE',
  'Launch Date': 'DATE',
  Network: ['Testnet', 'Mainnet'],
  Version: 'TEXT',
}
const field = (name) => board.fields.nodes.find((f) => f?.name === name)
if (mode === 'setup') {
  for (const [name, kind] of Object.entries(definitions)) {
    const prior = field(name)
    if (prior && name !== 'Status') continue
    const singleSelectOptions = Array.isArray(kind)
      ? kind.map(
          (v, i) =>
            prior?.options.find((o) => o.name === v) ?? {
              name: v,
              color: ['GRAY', 'BLUE', 'YELLOW', 'PURPLE', 'GREEN', 'RED', 'GRAY'][i % 7],
              description: v,
            },
        )
      : undefined
    if (!prior)
      mutate('createProjectV2Field', {
        projectId,
        name,
        dataType: singleSelectOptions ? 'SINGLE_SELECT' : kind,
        singleSelectOptions,
      })
    else if (!kind.every((v) => prior.options.some((o) => o.name === v))) {
      const unused = prior.options.filter((o) => !kind.includes(o.name))
      mutate('updateProjectV2Field', {
        fieldId: prior.id,
        singleSelectOptions: [...singleSelectOptions, ...unused],
      })
    }
  }
  board = details()
  for (const [name, layout] of [
    ['Application review', 'BOARD_LAYOUT'],
    ['Project register', 'TABLE_LAYOUT'],
  ]) {
    if (!board.views.nodes.some((v) => v.name === name))
      mutate('createProjectV2View', { projectId, name, layout })
  }
  const ready = details()
  for (const [name, kind] of Object.entries(definitions)) {
    const f = ready.fields.nodes.find((v) => v?.name === name)
    if (!f || (Array.isArray(kind) ? !kind.every((v) => f.options?.some((o) => v === o.name)) : f.dataType !== kind))
      throw new Error('Invalid test board schema for ' + name)
  }
  console.log('Verified test board fields and views', ready.views.nodes)
} else {
  const query = `query($id:ID!){node(id:$id){... on ProjectV2Item{
    fieldValues(first:60){nodes{
      ...on ProjectV2ItemFieldTextValue{text field{...on ProjectV2FieldCommon{name}}}
      ...on ProjectV2ItemFieldDateValue{date field{...on ProjectV2FieldCommon{name}}}
      ...on ProjectV2ItemFieldSingleSelectValue{name field{...on ProjectV2FieldCommon{name}}}
    }}
  }}}`
  function read(id) {
    const values = graphql(query, { id }).node.fieldValues.nodes
    return Object.fromEntries(
      values.filter((x) => x?.field).map((x) => [x.field.name, x.text ?? x.date ?? x.name]),
    )
  }
  function apply(itemId, expected, current) {
    for (const [name, value] of Object.entries(expected)) {
      if (value === undefined || (current[name] ?? null) === value) continue
      const f = field(name)
      if (!f) throw new Error('Missing field ' + name)
      const input = { projectId, itemId, fieldId: f.id }
      if (value === null) mutate('clearProjectV2ItemFieldValue', input)
      else {
        const val = f.options
          ? { singleSelectOptionId: f.options.find((o) => o.name === value).id }
          : definitions[name] === 'DATE'
            ? { date: value }
            : { text: value }
        mutate('updateProjectV2ItemFieldValue', { ...input, value: val })
      }
    }
  }
  // GitHub can set Closed or Reviewing asynchronously after add, close or link.
  // Read back after those rules settle. Never retry writes to reviewer-owned fields.
  async function reconcile(itemId, expected, current) {
    for (const wait of [2000, 4000, 8000]) {
      apply(itemId, expected, current)
      await delay(wait)
      current = read(itemId)
      const mismatch = Object.keys(expected).filter(
        (key) => expected[key] !== undefined && (current[key] ?? null) !== expected[key],
      )
      if (!mismatch.length) return
      if (mismatch.some((key) => key !== 'Status'))
        throw new Error('Readback mismatch for ' + mismatch.join(', '))
      expected = { Status: expected.Status }
    }
    throw new Error('Status did not settle after three checks')
  }
  const records = existsSync('projects')
    ? readdirSync('projects')
        .filter((f) => f.endsWith('.json'))
        .map((f) => JSON.parse(readFileSync('projects/' + f)))
    : []
  const requested = process.argv[3]
  const numbers =
    requested === 'all'
      ? gh('api', '--paginate', '--slurp', 'repos/' + repo + '/issues?state=all&per_page=100')
          .flat()
          .filter((i) => !i.pull_request && i.title.startsWith('[Project]'))
          .map((i) => i.number)
      : [requested]
  for (const number of numbers) {
    if (!/^[1-9]\d*$/.test(number)) throw new Error('Issue number required')
    const path = 'repos/' + repo + '/issues/' + number
    const issue = gh('api', path)
    const record = records.find((p) => p.source.issue === issue.number)
    if (issue.repository_url !== 'https://api.github.com/repos/' + repo || issue.number !== Number(number))
      throw new Error('Unexpected issue origin')
    if (issue.pull_request || (!record && !issue.title.startsWith('[Project]')))
      throw new Error('Not an application')
    const events = gh('api', '--paginate', '--slurp', path + '/events?per_page=100').flat()
    const editedAt = graphql('query($id:ID!){node(id:$id){... on Issue{lastEditedAt}}}', {
      id: issue.node_id,
    }).node.lastEditedAt
    const { item } = mutate('addProjectV2ItemById', { projectId, contentId: issue.node_id }, 'item{id}')
    const current = read(item.id)
    const expected = projectFields(issue, record, events, editedAt, current)
    await reconcile(item.id, expected, current)
    console.log('Verified application #' + number + ' by reading back synchronized fields')
  }
}
