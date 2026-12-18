export function validPrograms(value) {
  return typeof value === 'string' && value.length > 0 &&
    ['fixed', 'genesis', 'mining'].filter(id => value.split(',').includes(id)).join(',') === value
}

const fields = {
  'Project name / 项目名称': 'name',
  'Symbol / 代币代码': 'symbol',
  'Category / 类别': 'category',
  'Description / 项目介绍': 'description',
  'Website / 官网': 'website',
  'Logo URL / 标志链接': 'logo',
  'Whitepaper / 白皮书': 'whitepaper',
  'Network / 目标网络': 'network',
  'Launch date / 计划上线日期': 'launchDate',
  'Risks / 风险披露': 'risk',
  'Issuance plan / 发行计划': 'plan',
  'SparkFi programs / 申请项目': 'programs',
  'Confirmation / 确认': 'consent',
}

export function parseForm(body) {
  const values = {}
  const [before, ...sections] = body.replaceAll('\r\n', '\n').split(/^### /m)
  if (before.trim()) throw new Error('Unexpected text before form')
  for (const section of sections) {
    const [label, ...lines] = section.split('\n')
    if (!Object.hasOwn(fields, label) || Object.hasOwn(values, fields[label])) {
      throw new Error('Unexpected or duplicate field')
    }
    const value = lines.join('\n').trim()
    values[fields[label]] = value === '_No response_' ? '' : value
  }
  for (const key of Object.values(fields)) {
    if (!['network', 'launchDate', 'plan', 'programs'].includes(key) && !Object.hasOwn(values, key))
      throw new Error('Incomplete form')
  }
  if (values.network === 'Undecided') values.network = ''
  if (values.network && !['Testnet', 'Mainnet'].includes(values.network)) throw new Error('Unknown network')
  if (
    values.launchDate &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(values.launchDate) ||
      new Date(values.launchDate).toISOString().slice(0, 10) !== values.launchDate)
  )
    throw new Error('Invalid date')
  if (values.consent !== '- [x] I confirm accuracy and consent to publication / 确认资料真实并同意公开')
    throw new Error('Confirmation required')
  if (Object.hasOwn(values, 'programs') && !validPrograms(values.programs)) throw new Error('Invalid SparkFi programs')
  delete values.consent
  if (!['DeFi', 'Infrastructure', 'AI', 'Gaming', 'Social', 'NFT', 'Other'].includes(values.category))
    throw new Error('Unknown category')
  return values
}
