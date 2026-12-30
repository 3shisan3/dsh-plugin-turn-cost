import { lookup } from './pricing.js'

// Two decimal factors, each up to 32 fractional places, then per million.
function fixed(value) {
  if (!/^\d+(?:\.\d{1,32})?$/.test(String(value))) return null
  const [whole, fraction = ''] = String(value).split('.')
  return BigInt(whole + fraction.padEnd(32, '0'))
}

function format(value, places = 70) {
  const digits = value.toString().padStart(places + 1, '0')
  const tail = digits.slice(-places).replace(/0+$/, '')
  return digits.slice(0, -places) + (tail ? '.' + tail : '')
}

const fields = [
  ['hit', 'cacheReadTokens', 'cacheHitInputPerMillion'],
  ['miss', 'inputTokens', 'cacheMissInputPerMillion'],
  ['output', 'outputTokens', 'outputPerMillion'],
  ['write', 'cacheWriteTokens', 'cacheWritePerMillion'],
]
const valid = n => Number.isSafeInteger(n) && n >= 0

export function estimateTurn(calls, config = {}) {
  const buckets = new Map()
  let totalTokens = 0
  for (const call of calls) {
    const { provider = 'unknown', model = 'unknown' } = call
    const usage = call.usage ?? {}
    const quote = lookup(call, config)
    const { rate = {}, period = 'unknown', source = 'unknown', multiplier = '1' } = quote ?? {}
    const key = JSON.stringify([provider, model, call.endpointId, period, source, rate])
    if (!buckets.has(key)) {
      const group = { provider, model, period, source, multiplier, currency: rate.currency ?? 'CNY',
        callCount: 0, cacheUnavailable: false, rows: [], totalCost: null }
      if (rate.version) group.version = rate.version
      buckets.set(key, { group, rate, counts: new Map(), incomplete: !quote })
    }
    const bucket = buckets.get(key)
    bucket.group.callCount++
    bucket.group.cacheUnavailable ||= !valid(usage.cacheReadTokens)
    // DSH reports disjoint input/read/write; reasoning is already in output.
    const counts = new Map()
    let sum = 0
    for (const [kind, field] of fields) {
      const n = usage[field]
      if (!valid(n)) {
        if (n != null || kind === 'miss' || kind === 'output') bucket.incomplete = true
        continue
      }
      sum += n
      counts.set(kind, n)
    }
    const total = usage.totalTokens ?? sum
    totalTokens += valid(total) ? total : sum
    if (valid(total) && total > sum && usage.cacheReadTokens == null && usage.cacheWriteTokens == null
      && counts.has('miss') && counts.has('output')) {
      counts.set('miss', total - usage.outputTokens)
    } else if (total !== sum || !valid(total) || total === 0) {
      bucket.incomplete = true
      continue
    }
    for (const [kind, n] of counts) bucket.counts.set(kind, (bucket.counts.get(kind) ?? 0) + n)
  }

  const groups = []
  const currencies = new Map()
  for (const { group, rate, counts, incomplete } of buckets.values()) {
    groups.push(group)
    let priced = false
    const factor = fixed(group.multiplier)
    let subtotal = 0n
    let missing = incomplete
    for (const [kind, , field] of fields) {
      const tokens = counts.get(kind)
      if (tokens == null || (kind === 'write' && !tokens)) continue
      const base = fixed(rate[field])
      const row = { kind, tokens, unitPrice: null, amount: null }
      group.rows.push(row)
      if (base == null || factor == null) {
        missing ||= tokens > 0
        continue
      }
      const unit = base * factor
      const amount = unit * BigInt(tokens)
      row.unitPrice = format(unit, 64)
      row.amount = format(amount)
      subtotal += amount
      priced ||= tokens > 0
    }
    if (!missing) {
      group.totalCost = format(subtotal)
      const hit = fixed(rate.cacheHitInputPerMillion)
      const miss = fixed(rate.cacheMissInputPerMillion)
      if (!group.cacheUnavailable && hit != null && miss != null && miss >= hit && factor != null) {
        group.cacheSavings = format((miss - hit) * factor * BigInt(counts.get('hit')))
      }
      priced = true
    }
    if (group.source === 'unknown') continue
    const sum = currencies.get(group.currency) ?? { known: 0n, priced: false, missing: false }
    sum.known += subtotal
    sum.priced ||= priced
    sum.missing ||= missing
    currencies.set(group.currency, sum)
  }
  const currencyTotals = Array.from(currencies, ([currency, sum]) => {
    const knownCost = sum.priced ? format(sum.known) : null
    return { currency, knownCost, totalCost: sum.missing ? null : knownCost }
  })
  const single = currencyTotals.length === 1 ? currencyTotals[0] : null
  const currency = single?.currency ?? null
  const knownCost = single?.knownCost ?? null
  const partial = !currency || groups.some(g => g.totalCost == null)
  return { groups, totalCost: partial ? null : knownCost, partial, knownCost, currency, currencyTotals, totalTokens }
}
