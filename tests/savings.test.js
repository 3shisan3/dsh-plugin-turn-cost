import test from 'node:test'
import assert from 'node:assert/strict'
import { estimateTurn } from '../src/usage-cost.js'

const call = { provider: 'deepseek-official', model: 'deepseek-flash',
  startedAt: Date.parse('2026-12-26T10:00:00+08:00'),
  usage: { cacheReadTokens: 3, inputTokens: 1, outputTokens: 0 } }

test('discount applies to both sides of the cache difference', () => {
  const [group] = estimateTurn([call, call]).groups
  assert.equal(group.callCount, 2)
  assert.equal(group.cacheSavings, '0.00000588')
})

test('unknown price or incomplete split suppresses savings', () => {
  assert.equal(estimateTurn([{ ...call, model: '?' }]).groups[0].cacheSavings, undefined)
  for (const usage of [{ inputTokens: 1, outputTokens: 0 }, { ...call.usage, totalTokens: 99 }]) {
    const [group] = estimateTurn([call, { ...call, usage }]).groups
    assert.equal(group.callCount, 2)
    assert.equal(group.cacheSavings, undefined)
  }
})

test('currency totals never combine CNY and USD', () => {
  const usd = { ...call, provider: 'custom', model: 'm' }
  const models = [{ provider: 'custom', modelId: 'm', currency: 'USD',
    cacheHitInputPerMillion: '0.1', cacheMissInputPerMillion: '1', outputPerMillion: '3' }]
  const result = estimateTurn([call, usd, { ...usd, endpointId: 'other' }], { models })
  assert.equal(result.totalCost, null)
  assert.equal(result.knownCost, null)
  assert.deepEqual(result.currencyTotals, [
    { currency: 'CNY', totalCost: '0.00000106', knownCost: '0.00000106' },
    { currency: 'USD', totalCost: '0.0000026', knownCost: '0.0000026' },
  ])
})
