import test from 'node:test'
import assert from 'node:assert/strict'
import { createProjection } from '../src/projection.js'
import { estimateTurn } from '../src/usage-cost.js'

// DeepSeek reference usage: 512 hit + 4166 miss + 310 output = 4988 tokens.
// Weekday 2026-12-30 10:00 (Asia/Shanghai) is peak; 22:00 is off-peak half price.
const peakTime = Date.parse('2026-12-30T10:00:00+08:00')
const offPeakTime = Date.parse('2026-12-30T22:00:00+08:00')
const usage = { cacheReadTokens: 512, inputTokens: 4166, outputTokens: 310, totalTokens: 4988 }
const peakCost = '0.01083248'
const offPeakCost = '0.00541624'

const usdPricing = {
  models: [{
    provider: 'acme', modelId: 'usd-model', currency: 'USD',
    cacheHitInputPerMillion: '1', cacheMissInputPerMillion: '2', outputPerMillion: '8',
  }],
}

function events(turn, { provider = 'deepseek-official', model = 'deepseek-flash', time = peakTime, reported = usage } = {}) {
  return [
    { type: 'step/start', time, data: { turn, step: 1 } },
    { type: 'assistant/message', time, data: {
      turn, step: 1, message: { source: { provider, model } }, ...(reported === null ? {} : { usage: reported }),
    } },
    { type: 'turn/end', time, data: { turn } },
  ]
}

function replay(list, config = {}) {
  const projection = createProjection(estimateTurn, config)
  const state = list.reduce(projection.apply, projection.init())
  // Mirror replay through JSON so the view is built from persisted history only.
  return { projection, state, view: projection.wire.view(JSON.parse(JSON.stringify(state))) }
}

test('summary aggregates all ended turns with distinct peak and off-peak amounts', () => {
  const list = [
    ...events(1, { time: peakTime }),
    ...events(2, { time: offPeakTime }),
    // An unfinished turn must not leak into the session summary.
    ...events(3, { time: peakTime }).slice(0, 2),
  ]
  const { view } = replay(list)
  assert.equal(view.latest, 2)
  assert.equal(view.turns[1].totalCost, peakCost)
  assert.equal(view.turns[2].totalCost, offPeakCost)
  assert.equal(view.turns[3], undefined)
  assert.equal(view.summary.partial, false)
  assert.equal(view.summary.currency, 'CNY')
  assert.equal(view.summary.totalCost, '0.01624872')
  assert.equal(view.summary.knownCost, '0.01624872')
  assert.equal(view.summary.totalTokens, 9976)
  assert.deepEqual(view.summary.currencyTotals, [
    { currency: 'CNY', knownCost: '0.01624872', totalCost: '0.01624872' },
  ])
  assert.deepEqual(view.summary.groups.map(g => [g.period, g.callCount, g.totalCost]), [
    ['peak', 1, peakCost],
    ['offPeak', 1, offPeakCost],
  ])
})

test('summary keeps known subtotal and marks partial for unknown models or missing usage', () => {
  // Unknown model price in turn 2, known model with missing report in turn 3.
  const list = [
    ...events(1),
    ...events(2, { model: 'unpriced-model' }),
    ...events(3, { reported: null }),
  ]
  const { view } = replay(list)
  assert.equal(view.summary.partial, true)
  assert.equal(view.summary.totalCost, null)
  assert.equal(view.summary.knownCost, peakCost)
  assert.notEqual(view.summary.knownCost, '0')
  assert.equal(view.summary.currency, 'CNY')
  assert.equal(view.summary.totalTokens, 4988 + 4988)
  const unpriced = view.summary.groups.find(g => g.model === 'unpriced-model')
  assert.ok(unpriced)
  assert.equal(unpriced.totalCost, null)
  assert.equal(unpriced.rows.reduce((sum, row) => sum + (row.tokens ?? 0), 0), 4988)
  assert.ok(unpriced.rows.every(row => row.unitPrice === null && row.amount === null))
})

test('summary keeps CNY and USD totals separate and never adds them together', () => {
  const list = [
    ...events(1, { time: peakTime }),
    ...events(2, { provider: 'acme', model: 'usd-model' }),
  ]
  const { view } = replay(list, usdPricing)
  assert.equal(view.summary.currency, null)
  assert.equal(view.summary.totalCost, null)
  assert.equal(view.summary.knownCost, null)
  assert.equal(view.summary.partial, true)
  assert.equal(view.summary.totalTokens, 9976)
  assert.deepEqual(view.summary.currencyTotals, [
    { currency: 'CNY', knownCost: peakCost, totalCost: peakCost },
    { currency: 'USD', knownCost: '0.011324', totalCost: '0.011324' },
  ])
  assert.deepEqual(view.summary.groups.map(g => [g.currency, g.totalCost]), [
    ['CNY', peakCost],
    ['USD', '0.011324'],
  ])
})

test('empty ended turns add nothing, never become free, and keep summary totals intact', () => {
  const list = [
    ...events(1, { time: peakTime }),
    // Turn 2 starts and ends without any assistant call.
    { type: 'step/start', time: peakTime, data: { turn: 2, step: 1 } },
    { type: 'turn/end', time: peakTime, data: { turn: 2 } },
    ...events(3, { time: offPeakTime }),
  ]
  const { view } = replay(list)
  assert.equal(view.summary.partial, false)
  assert.equal(view.summary.totalCost, '0.01624872')
  assert.equal(view.summary.currency, 'CNY')
  assert.equal(view.summary.totalTokens, 9976)
  assert.equal(view.summary.groups.length, 2)
  assert.ok(view.summary.groups.every(g => g.callCount === 1 && g.totalCost !== null))
  // The empty turn has no cost row and contributes no fake zero.
  assert.equal(view.turns[1].totalCost, peakCost)
  assert.equal(view.turns[3].totalCost, offPeakCost)
})

test('summary is scoped to the current session and never stacks sub-agent usage', () => {
  const childEvents = [
    ...events(1, { time: peakTime }),
    ...events(2, { time: offPeakTime }),
  ]
  const child = replay(childEvents)

  const settled = (id, credits) => ({
    type: 'user/message',
    time: peakTime,
    data: {
      source: {
        kind: 'subagent-settled',
        senderSessionId: id,
        platformBilling: { provider: 'codebuddy', status: 'partial', credits, settled: false },
      },
    },
  })
  const parentList = [
    ...events(1, { time: peakTime }),
    settled('child-a', 2),
    settled('child-b', 0),
    ...events(2, { time: offPeakTime }),
  ]
  const parent = replay(parentList)

  // Parent summary counts only its own two turns, not either child session.
  assert.equal(parent.view.summary.totalCost, '0.01624872')
  assert.equal(parent.view.summary.totalTokens, 9976)
  assert.equal(parent.view.summary.groups.length, 2)
  assert.equal(parent.view.summary.platformBilling, undefined)
  assert.equal(child.view.summary.totalCost, '0.01624872')
  assert.equal(child.view.summary.totalTokens, 9976)

  // Sub-agent settlements are exposed only as isolated credit reports.
  assert.deepEqual(Object.keys(parent.view.children).sort(), ['child-a', 'child-b'])
  for (const id of ['child-a', 'child-b']) {
    const report = parent.view.children[id]
    assert.deepEqual(Object.keys(report), ['platformBilling'])
    assert.equal(report.platformBilling.provider, 'codebuddy')
    assert.equal(report.groups, undefined)
    assert.equal(report.totalCost, undefined)
  }
  assert.equal(parent.view.children['child-a'].platformBilling.credits, '2')
  assert.equal(parent.view.children['child-b'].platformBilling.credits, '0')
})
