import test from 'node:test'
import assert from 'node:assert/strict'
import { billing } from '../src/platform.js'
import { createProjection } from '../src/projection.js'
const data = { provider: 'codebuddy', status: 'known', credits: 1.25, settled: true }
test('reject invalid credits and interrupted zero', () => {
  assert.equal(billing(data).credits, '1.25')
  assert.equal(billing({ ...data, provider: 'other' }), undefined)
  for (const patch of [{ currency: 'USD' }, { credits: -1 }, { credits: Infinity }, { credits: '0' }, { settled: false, credits: 0 }]) {
    assert.equal(billing({ ...data, ...patch }).creditStatus, 'unknown')
  }
})
test('native summary includes completed turns only after replay', () => {
  const p = createProjection(calls => ({ count: calls.length }))
  let state = p.init()
  for (const turn of [1, 2, 3]) {
    state = p.apply(state, { type: 'assistant/message', data: { turn, step: 1 } })
    if (turn < 3) state = p.apply(state, { type: 'turn/end', data: { turn } })
  }
  assert.equal(p.wire.view(JSON.parse(JSON.stringify(state))).summary.count, 2)
})
test('turn platform identity must match the actual route', () => {
  const p = createProjection(() => ({}))
  const pending = p.apply(p.init(), { type: 'assistant/message', data: { turn: 1, step: 1,
    usage: { actualRoute: { provider: 'codebuddy', model: 'm' } } } })
  const row = provider => p.wire.view(p.apply(pending, { type: 'turn/end',
    data: { turn: 1, platformBilling: { ...data, provider } } })).turns[1]
  assert.equal(row('codebuddy_intl').platformBilling, undefined)
  assert.equal(row('codebuddy').platformBilling.credits, '1.25')
})
test('child report is isolated, replayable and never free', () => {
  const p = createProjection(() => ({}))
  const source = { kind: 'subagent-settled', senderSessionId: 'child', platformBilling:
    { ...data, credits: 0, status: 'partial', settled: false } }
  const event = { type: 'user/message', data: { source, content: 'private' } }
  const state = JSON.parse(JSON.stringify(p.apply(p.init(), event)))
  assert.equal(p.apply(state, event), state)
  assert.deepEqual(p.wire.view(state), { turns: {}, children: { child: { platformBilling:
    { provider: 'codebuddy', credits: '0', creditStatus: 'partial', settled: false } } } })
  assert.ok(!JSON.stringify(state).includes('private'))
})
