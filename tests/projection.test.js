import test from 'node:test'
import assert from 'node:assert/strict'
import { createProjection } from '../src/projection.js'
const def = createProjection(calls => ({ calls }))
const event = (type, data = {}, time = 10) => ({ type, time, data: { turn: 1, step: 1, ...data } })
const stream = [1, 2].map(inputTokens => ({ type: 'chunk', chunk: { type: 'usage', usage: { inputTokens } } }))
const message = { source: { provider: 'p', model: 'm' }, text: 'private' }
test('replace within attempt, separate retry and never infer attempt route', () => {
  const state = [event('step/start'), event('assistant/attempt', { stream }),
    event('llm/retry-started', {}, 30), event('assistant/attempt', { stream }),
    event('assistant/message', { message, stream, usage: { inputTokens: 4 } }), event('turn/end')].reduce(def.apply, def.init())
  assert.deepEqual(state.turns[1].map(c => [c.startedAt, c.model, c.usage.inputTokens]), [[10, undefined, 2], [30, 'm', 4]])
  assert.ok(!JSON.stringify(state).includes('private'))
})
test('actual route, prompt sample and cached view', () => {
  const actualRoute = { provider: 'x', model: 'y', startedAt: 22, contextWindow: 800 }
  const usage = { actualRoute, outputTokens: 5, inputTokens: 2, cacheReadTokens: 3, cacheWriteTokens: 4 }
  const pending = def.apply(def.init(), event('assistant/message', { message, usage }))
  assert.deepEqual(def.wire.view(pending), { turns: {} })
  const state = def.apply(pending, event('turn/end'))
  const view = def.wire.view(state)
  assert.equal(view.turns[1].contextTokens, 14)
  assert.equal(view.turns[1].contextEstimated, true)
  assert.equal(view.turns[1].contextWindow, 800)
  assert.equal(view.turns[1].calls[0].model, 'y')
  assert.equal(view.turns[1].calls[0].startedAt, 22)
  assert.equal(def.wire.view(def.apply(state, event('step/start'))), view)
  const next = def.apply(state, event('assistant/message', { turn: 2, message }))
  assert.equal(def.wire.view(next), view)
  const done = def.apply(next, event('turn/end', { turn: 2 }))
  assert.equal(done.turns[2][0].usage, undefined)
  assert.equal(def.wire.view(done).turns[1], view.turns[1])
})
test('route change drops stale window and private metadata', () => {
  const usage = { inputTokens: 2, raw: 'private', actualRoute: { provider: 'x', model: 'y' } }
  const state = [event('request/context', { contextWindow: 800 }), event('assistant/message', { usage, message }), event('turn/end')].reduce(def.apply, def.init())
  assert.equal(def.wire.view(state).turns[1].contextWindow, undefined)
  assert.ok(!JSON.stringify(state).includes('private'))
})
