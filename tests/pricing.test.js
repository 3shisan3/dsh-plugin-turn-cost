import test from 'node:test'
import assert from 'node:assert/strict'
import { estimateTurn as estimate } from '../src/usage-cost.js'

const usage = { inputTokens: 4166, outputTokens: 310, reasoningTokens: 110, cacheReadTokens: 512 }
const at = (time, day = 11) => Date.parse(`2026-09-${day}T${time}+08:00`)
const call = { provider: 'deepseek-official', model: 'deepseek-flash', startedAt: at('09:00'), usage }
const peak = '0.01083248'
const off = '0.00541624'
const rate = { provider: 'proxy', modelId: 'x', currency: 'USD', cacheHitInputPerMillion: '0.04',
  cacheMissInputPerMillion: '2', outputPerMillion: '8', endpointId: 'a' }
const proxy = { ...call, provider: 'proxy', model: 'x', endpointId: 'a' }

test('disjoint DSH usage and peak boundaries', () => {
  assert.equal(estimate([call]).totalTokens, 4988)
  for (const [time, expected] of [['09:00', peak], ['12:00', off], ['14:00', peak], ['18:00', off]]) {
    assert.equal(estimate([{ ...call, startedAt: at(time) }]).totalCost, expected)
  }
  assert.equal(estimate([{ ...call, startedAt: at('09:00', 12) }]).totalCost, off)
})

test('policy overrides and reference activation', () => {
  for (const deepseek of [{ holidays: ['2026-09-11'] }, { timeZone: 'UTC' }, { peakWindows: [['10:00', '11:00']] }]) {
    assert.equal(estimate([call], { timePolicies: { deepseek } }).totalCost, off)
  }
  const startedAt = at('12:00', 10)
  assert.equal(estimate([{ ...call, startedAt }]).totalCost, off)
  assert.equal(estimate([{ ...call, startedAt: startedAt - 1 }]).totalCost, null)
})

test('unknown calls never become free', () => {
  for (const patch of [{ usage: undefined }, { provider: 'proxy' }, { model: 'deepseek-flash-v2' }, { startedAt: undefined }]) {
    const result = estimate([call, { ...call, ...patch }])
    assert.equal(result.totalCost, null)
    assert.equal(result.knownCost, peak)
    assert.equal(result.partial, true)
  }
})

test('cache degradation and explicit writes', () => {
  const simple = estimate([{ ...call, usage: { inputTokens: 1, outputTokens: 0 } }])
  assert.equal(simple.groups[0].cacheUnavailable, true)
  assert.equal(simple.totalCost, '0.000002')
  const write = { ...proxy, usage: { ...usage, cacheWriteTokens: 1 } }
  const unknown = estimate([write], { models: [rate] })
  assert.equal(unknown.knownCost, peak)
  assert.equal(unknown.totalCost, null)
  assert.equal(estimate([write], { models: [{ ...rate, cacheWritePerMillion: '3' }] }).totalCost, '0.01083548')
})

test('model switch, endpoint restriction and currencies', () => {
  const models = [rate]
  assert.equal(estimate([{ ...proxy, endpointId: 'b' }], { models }).totalCost, null)
  const mixed = estimate([call, proxy, call], { models })
  assert.equal(mixed.currency, null)
  assert.equal(mixed.knownCost, null)
  assert.deepEqual(mixed.groups.map(g => g.totalCost), ['0.02166496', peak])
  assert.equal(estimate([call, proxy], { models: [{ ...rate, currency: 'CNY' }] }).totalCost, '0.02166496')
})

test('unclassified prompt difference uses miss pricing', () => {
  const result = estimate([{ ...call, usage: { inputTokens: 4166, outputTokens: 310, totalTokens: 4988 } }])
  assert.equal(result.totalCost, '0.011836')
  assert.equal(result.groups[0].cacheUnavailable, true)
})

test('invalid reports and relay endpoints never imply a price', () => {
  for (const bad of [null, {}, { inputTokens: 0, outputTokens: 0 }, { ...usage, totalTokens: 2 }, { ...usage, totalTokens: 5000 }]) {
    assert.equal(estimate([{ ...call, usage: bad }]).knownCost, null)
  }
  const relay = { ...call, endpointId: 'relay' }
  assert.equal(estimate([relay]).totalCost, null)
  const free = { ...rate, provider: call.provider, modelId: call.model, endpointId: 'relay',
    cacheHitInputPerMillion: '0', cacheMissInputPerMillion: '0', outputPerMillion: '0' }
  assert.equal(estimate([relay], { models: [free] }).totalCost, '0')
})
