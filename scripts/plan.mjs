// Canonical, signed and publicly reviewable. Amounts are whole tokens and integer sats.
const legacyFields = {
  total: '供应预算',
  sale: 'Genesis 发行量',
  rewards: '挖矿奖励预算',
  team: '团队预算',
  opens: '开始时间',
  closes: '结束时间',
  floor: '最低单价',
  minRaise: '最低募集量',
  cap: '单账户上限',
  voucher: '凭证代码',
  burn: '销毁比例',
  interval: '发奖间隔',
  emission: '初始产量',
  periods: '每阶段周期数',
  stages: '减半阶段数',
  cliff: '等待月数',
  months: '释放月数',
}
export const planFields = Object.fromEntries(Object.entries(legacyFields).filter(([k]) => !['burn','voucher'].includes(k)))
export function validatePlan(serialized, symbol) {
  const fail = () => {
    throw Error('请检查发行预算、时间和奖励参数。')
  }
  if (typeof serialized !== 'string' || serialized.length > 1024) fail()
  let p
  try {
    p = JSON.parse(serialized)
  } catch {
    fail()
  }
  // Preserve canonical historical signatures without requesting obsolete inputs.
  const legacy = p && 'object' === typeof p && 'voucher' in p
  const fields = legacy ? legacyFields : planFields
  if (!p || typeof p !== 'object' || Object.keys(p).length !== Object.keys(fields).length) fail()
  const normalized = {}
  for (const key of Object.keys(fields)) {
    const v = p[key]
    if (typeof v !== 'string') fail()
    normalized[key] = v
    if (key === 'opens' || key === 'closes') {
      if (
        !/^\d{4}-\d\d-\d\dT\d\d:\d\dZ$/.test(v) ||
        !Number.isFinite(Date.parse(v)) ||
        new Date(v).toISOString().slice(0, 16) !== v.slice(0, 16)
      )
        fail()
    } else if (key === 'voucher') {
      if (!/^[A-Z][A-Z0-9]{1,9}$/.test(v) || [symbol, 'SATS', 'BTC', 'USDT'].includes(v)) fail()
    } else if (!/^(0|[1-9]\d{0,18})$/.test(v) || (!['cliff', 'minRaise'].includes(key) && v === '0')) fail()
  }
  if (JSON.stringify(normalized) !== serialized) fail()
  const total = BigInt(p.total),
    sale = BigInt(p.sale),
    budget = BigInt(p.rewards)
  if (
    total > 2100000000n ||
    sale + budget + BigInt(p.team) !== total ||
    BigInt(p.cap) > sale ||
    (legacy && p.burn !== '80') ||
    p.opens >= p.closes ||
    BigInt(p.floor) * sale > 4611686018427387903n ||
    BigInt(p.minRaise) > 4611686018427387903n ||
    BigInt(p.stages) > 64n ||
    BigInt(p.months) > 1200n ||
    BigInt(p.cliff) > 1200n ||
    BigInt(p.interval) * BigInt(p.periods) * BigInt(p.stages) > 52596000n
  )
    fail()
  let remaining = budget
  const schedule = []
  for (let i = 0; i < Number(p.stages); i++) {
    const rate = BigInt(p.emission) >> BigInt(i)
    const amount = rate * BigInt(p.periods)
    if (!rate || amount > remaining) fail()
    remaining -= amount
    schedule.push({ rate: String(rate), amount: String(amount) })
  }
  return { values: p, schedule, remaining: String(remaining) }
}
